"""EuroAI: a native web interface for local Ollama models."""

from __future__ import annotations

import io
import json
import os
from urllib.parse import urlparse

import requests
from flask import Flask, Response, jsonify, render_template, request, stream_with_context
from pypdf import PdfReader

app = Flask(__name__)

DEFAULT_OLLAMA_URL = os.environ.get("OLLAMA_URL", "http://127.0.0.1:11434")
DEFAULT_MODEL = os.environ.get("OLLAMA_MODEL", "llama3.2:1b")
MAX_FILE_SIZE = 10 * 1024 * 1024
MAX_DOCUMENT_CONTEXT = 40_000
SUPPORTED_TYPES = {"pdf", "txt", "md", "csv", "json", "py"}
SYSTEM_PROMPT = (
    "You are Euro, the helpful AI inside EuroAI. Give clear, accurate, practical answers. "
    "Use Markdown when it improves readability. When a document is attached, only claim what "
    "the document supports."
)


def ollama_base(value: object = None) -> str:
    """Accept a configurable Ollama server URL while rejecting malformed values."""
    base = str(value or DEFAULT_OLLAMA_URL).strip().rstrip("/")
    parsed = urlparse(base)
    if parsed.scheme not in {"http", "https"} or not parsed.netloc:
        raise ValueError("Enter a full Ollama address, for example http://localhost:11434.")
    return base


def friendly_error(error: Exception, base: str, model: str = "") -> str:
    """Turn low-level requests/Ollama failures into messages a user can act on."""
    if isinstance(error, requests.HTTPError) and error.response is not None:
        detail = ""
        try:
            detail = str(error.response.json().get("error", "")).strip()
        except ValueError:
            detail = error.response.text.strip()[:300]
        if error.response.status_code == 404 and model:
            return (f"Model \u201c{model}\u201d is not installed in Ollama. "
                    f"Run \u201collama pull {model}\u201d, or pick an installed model in Settings.")
        return f"Ollama returned an error ({error.response.status_code}): {detail or 'no details'}"
    if isinstance(error, (requests.ConnectionError, requests.Timeout)):
        return f"Could not reach Ollama at {base}. Make sure Ollama is running (start it with \u201collama serve\u201d)."
    return f"Ollama request failed: {error}"


def read_document(upload) -> dict[str, str]:
    filename = upload.filename or "document"
    extension = filename.rsplit(".", 1)[-1].lower() if "." in filename else ""
    if extension not in SUPPORTED_TYPES:
        raise ValueError(f"{filename}: unsupported file type.")

    data = upload.read(MAX_FILE_SIZE + 1)
    if len(data) > MAX_FILE_SIZE:
        raise ValueError(f"{filename}: files must be 10 MB or smaller.")

    if extension == "pdf":
        reader = PdfReader(io.BytesIO(data))
        text = "\n".join((page.extract_text() or "") for page in reader.pages)
        pages = len(reader.pages)
    else:
        text = data.decode("utf-8", errors="replace")
        pages = 0
    return {"name": filename, "text": text.strip() or "(No readable text found.)", "pages": pages}


def normalise_messages(raw_messages: object) -> list[dict[str, str]]:
    if not isinstance(raw_messages, list):
        raise ValueError("Messages must be a list.")
    messages = []
    for item in raw_messages[-40:]:
        if not isinstance(item, dict):
            continue
        role = item.get("role")
        content = item.get("content")
        if role in {"system", "user", "assistant"} and isinstance(content, str) and content.strip():
            messages.append({"role": role, "content": content[:MAX_DOCUMENT_CONTEXT]})
    if not messages:
        raise ValueError("Write a message before sending it.")
    return messages


@app.get("/")
def index():
    return render_template("index.html", default_model=DEFAULT_MODEL)


@app.get("/api/status")
def status():
    """Small status payload used by the browser UI on load and periodically."""
    try:
        response = requests.get(f"{ollama_base()}/api/tags", timeout=4)
        response.raise_for_status()
        models = [model["name"] for model in response.json().get("models", [])]
        return jsonify({"online": True, "models": models, "default_model": DEFAULT_MODEL, "host": DEFAULT_OLLAMA_URL})
    except requests.RequestException:
        return jsonify({"online": False, "models": [], "default_model": DEFAULT_MODEL, "host": DEFAULT_OLLAMA_URL})


@app.post("/api/models")
def models():
    try:
        base = ollama_base((request.get_json(silent=True) or {}).get("ollama_url"))
        response = requests.get(f"{base}/api/tags", timeout=5)
        response.raise_for_status()
        return jsonify({"models": [model["name"] for model in response.json().get("models", [])]})
    except ValueError as error:
        return jsonify({"error": str(error)}), 400
    except requests.RequestException as error:
        return jsonify({"error": friendly_error(error, base)}), 503


@app.post("/api/documents")
def documents():
    uploads = request.files.getlist("files")
    if not uploads:
        return jsonify({"error": "Choose at least one document."}), 400
    try:
        documents_read = [read_document(upload) for upload in uploads if upload.filename]
        if not documents_read:
            raise ValueError("Choose at least one document.")
        context = "\n\n".join(
            f"--- {document['name']} ---\n{document['text']}" for document in documents_read
        )[:MAX_DOCUMENT_CONTEXT]
        return jsonify({"files": [document["name"] for document in documents_read], "context": context})
    except (ValueError, OSError) as error:
        return jsonify({"error": str(error)}), 400


@app.post("/api/extract")
def extract():
    """Extract a single attachment for the supplied frontend's PDF and chat flows."""
    upload = request.files.get("file")
    if upload is None or not upload.filename:
        return jsonify({"error": "Choose a file to read."}), 400
    try:
        document = read_document(upload)
        return jsonify({
            "name": document["name"],
            "text": document["text"],
            "chars": len(document["text"]),
            "pages": document["pages"],
        })
    except Exception as error:
        return jsonify({"error": f"Could not read the file: {error}"}), 400


@app.post("/api/chat")
def chat():
    payload = request.get_json(silent=True) or {}
    try:
        base = ollama_base(payload.get("ollama_url"))
        model = str(payload.get("model") or DEFAULT_MODEL).strip()
        if not model or len(model) > 160:
            raise ValueError("Choose a valid Ollama model.")
        messages = normalise_messages(payload.get("messages"))
        temperature = float(payload.get("temperature", 0.7))
        if not 0 <= temperature <= 2:
            raise ValueError("Temperature must be between 0 and 2.")
    except ValueError as error:
        return jsonify({"error": str(error)}), 400

    def generate():
        upstream = None
        try:
            system = SYSTEM_PROMPT
            if messages and messages[0]["role"] == "system":
                system = messages[0]["content"]
                chat_messages = messages[1:]
            else:
                chat_messages = messages
            upstream = requests.post(
                f"{base}/api/chat",
                json={
                    "model": model,
                    "messages": [{"role": "system", "content": system}, *chat_messages],
                    "options": {"temperature": temperature},
                    "stream": True,
                },
                stream=True,
                timeout=(8, 300),
            )
            upstream.raise_for_status()
            for line in upstream.iter_lines(decode_unicode=True):
                if not line:
                    continue
                try:
                    event = json.loads(line)
                except ValueError:
                    continue  # ignore a malformed fragment instead of killing the stream
                if event.get("error"):
                    yield json.dumps({"error": str(event["error"])}) + "\n"
                    return
                token = (event.get("message") or {}).get("content")
                if token:
                    yield json.dumps({"t": token}) + "\n"
                if event.get("done"):
                    break
        except requests.RequestException as error:
            yield json.dumps({"error": friendly_error(error, base, model)}) + "\n"
        finally:
            if upstream is not None:
                upstream.close()

    return Response(stream_with_context(generate()), content_type="application/x-ndjson")


if __name__ == "__main__":
    app.run(host="127.0.0.1", port=5000, debug=False)

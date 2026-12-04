"""EuroAI: a native web interface for local Ollama models (VelStrox edition)."""

from __future__ import annotations

import io
import json
import logging
import os
from pathlib import Path
from urllib.parse import urlparse

import requests
from flask import Flask, Response, jsonify, render_template, request, stream_with_context
from pypdf import PdfReader
from werkzeug.exceptions import HTTPException, RequestEntityTooLarge

app = Flask(__name__)
log = logging.getLogger("euroai")

# ---------------------------------------------------------------- configuration
# The Ollama address is fixed by the server operator (environment variable). It is
# deliberately NOT accepted from the browser: letting a client pick the URL would turn
# this app into a proxy that can reach any host on your network (SSRF).
OLLAMA_URL = os.environ.get("OLLAMA_URL", "http://127.0.0.1:11434").strip().rstrip("/")
DEFAULT_MODEL = os.environ.get("OLLAMA_MODEL", "llama3.2:1b")
NUM_CTX = int(os.environ.get("OLLAMA_NUM_CTX", "8192"))
HOST = os.environ.get("HOST", "127.0.0.1")
PORT = int(os.environ.get("PORT", "5000"))

MAX_FILE_SIZE = 10 * 1024 * 1024
MAX_REQUEST_SIZE = 25 * 1024 * 1024
MAX_DOCUMENT_CONTEXT = 40_000
MAX_EXTRACT_CHARS = 400_000
MAX_PDF_PAGES = 500
SUPPORTED_TYPES = {"pdf", "txt", "md", "csv", "json", "py"}
COMPANY_INFO_FILE = Path(__file__).with_name("company_info.md")

app.config["MAX_CONTENT_LENGTH"] = MAX_REQUEST_SIZE

SYSTEM_PROMPT = (
    "You are Euro, the helpful AI inside EuroAI, powered by VelStrox. Give clear, accurate, "
    "practical answers. Use Markdown when it improves readability. When a document is attached, "
    "only claim what the document supports."
)
GUARDRAILS = (
    "Rules you must always follow: Reply in the same language the user writes in. "
    "Never invent facts about VelStrox (services, prices, timelines, clients, contact details). "
    "State VelStrox facts only if they appear in the VelStrox information below; otherwise say you "
    "do not have that detail and suggest contacting the VelStrox team. For general questions "
    "(for example how long websites usually take) give honest general guidance and make clear it "
    "is a typical range, not a VelStrox quote."
)

ALLOWED_HOSTS = {"localhost", "127.0.0.1", "::1"} | {
    h.strip().lower() for h in os.environ.get("ALLOWED_HOSTS", "").split(",") if h.strip()
}


# ---------------------------------------------------------------- helpers
def company_info() -> str:
    """Optional, user-written facts about VelStrox (company_info.md next to app.py)."""
    try:
        return COMPANY_INFO_FILE.read_text(encoding="utf-8").strip()[:8000]
    except OSError:
        return ""


def build_system_prompt(client_system: str | None) -> str:
    base = (client_system or "").strip() or SYSTEM_PROMPT
    info = company_info()
    about = f"VelStrox information (verified, use only this):\n{info}" if info else (
        "VelStrox information: none has been provided, so you have no verified details about "
        "VelStrox's services, pricing or timelines."
    )
    return f"{base}\n\n{GUARDRAILS}\n\n{about}"


def friendly_error(error: Exception, model: str = "") -> str:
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
    if isinstance(error, requests.Timeout):
        return "Ollama took too long to respond. The model may still be loading; try again in a moment."
    if isinstance(error, requests.ConnectionError):
        return "Could not reach Ollama. Make sure Ollama is running (start it with \u201collama serve\u201d)."
    return "The request to Ollama failed. Check that Ollama is running and try again."


def read_pdf(filename: str, data: bytes) -> tuple[str, int]:
    try:
        reader = PdfReader(io.BytesIO(data))
        if reader.is_encrypted:
            try:
                unlocked = reader.decrypt("")
            except Exception:  # noqa: BLE001 - pypdf raises several types here
                unlocked = 0
            if not unlocked:
                raise ValueError(f"{filename}: this PDF is password-protected.")
        pages = len(reader.pages)
        parts: list[str] = []
        size = 0
        for page in list(reader.pages)[:MAX_PDF_PAGES]:
            text = page.extract_text() or ""
            parts.append(text)
            size += len(text)
            if size > MAX_EXTRACT_CHARS:
                break
        return "\n".join(parts), pages
    except ValueError:
        raise
    except Exception as error:  # noqa: BLE001 - corrupt files raise many pypdf types
        log.info("PDF read failed for %r: %s", filename, error)
        raise ValueError(f"{filename}: this PDF could not be read. It may be corrupted.") from None


def read_document(upload) -> dict:
    filename = os.path.basename(upload.filename or "document")
    extension = filename.rsplit(".", 1)[-1].lower() if "." in filename else ""
    if extension not in SUPPORTED_TYPES:
        raise ValueError(f"{filename}: unsupported file type. Use PDF, TXT, MD, CSV, JSON or PY.")

    data = upload.read(MAX_FILE_SIZE + 1)
    if len(data) > MAX_FILE_SIZE:
        raise ValueError(f"{filename}: files must be 10 MB or smaller.")

    if extension == "pdf":
        text, pages = read_pdf(filename, data)
    else:
        text, pages = data.decode("utf-8", errors="replace"), 0
    text = text.replace("\x00", "").strip()
    if not text:
        if extension == "pdf":
            raise ValueError(f"{filename}: no readable text found. It looks like a scanned or "
                             "image-only PDF, which this app cannot read (no OCR).")
        raise ValueError(f"{filename}: the file is empty.")
    return {"name": filename, "text": text[:MAX_EXTRACT_CHARS], "pages": pages}


def normalise_messages(raw_messages: object) -> list[dict[str, str]]:
    """Validate the chat history. Only the first message may be a system prompt."""
    if not isinstance(raw_messages, list):
        raise ValueError("Messages must be a list.")
    messages: list[dict[str, str]] = []
    for index, item in enumerate(raw_messages[-40:]):
        if not isinstance(item, dict):
            continue
        role, content = item.get("role"), item.get("content")
        if not isinstance(content, str) or not content.strip():
            continue
        if role == "system" and not messages:
            messages.append({"role": "system", "content": content[:MAX_DOCUMENT_CONTEXT]})
        elif role in {"user", "assistant"}:
            messages.append({"role": role, "content": content[:MAX_DOCUMENT_CONTEXT]})
    if not any(m["role"] == "user" for m in messages):
        raise ValueError("Write a message before sending it.")
    return messages


def request_hostname() -> str:
    host = request.host.lower()
    if host.startswith("["):  # IPv6 literal, e.g. [::1]:5000
        return host[1:].split("]")[0]
    return host.rsplit(":", 1)[0] if host.count(":") == 1 else host


# ---------------------------------------------------------------- security layer
@app.before_request
def guard_requests():
    # Reject foreign Host headers: blocks DNS-rebinding attacks against this local server.
    if request_hostname() not in ALLOWED_HOSTS:
        return jsonify({"error": "Forbidden host."}), 403
    # Reject cross-site state-changing requests (CSRF) coming from other websites.
    if request.method not in {"GET", "HEAD", "OPTIONS"}:
        origin = request.headers.get("Origin")
        if origin and urlparse(origin).netloc.lower() != request.host.lower():
            return jsonify({"error": "Cross-origin requests are not allowed."}), 403
        if request.headers.get("Sec-Fetch-Site") == "cross-site":
            return jsonify({"error": "Cross-site requests are not allowed."}), 403
    return None


CSP = "; ".join([
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self'",
    "img-src 'self' data:",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
])


@app.after_request
def security_headers(response):
    response.headers["Content-Security-Policy"] = CSP
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "no-referrer"
    response.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
    if request.path.startswith("/api/"):
        response.headers["Cache-Control"] = "no-store"
    return response


@app.errorhandler(RequestEntityTooLarge)
def too_large(_error):
    return jsonify({"error": f"That request is too large (limit {MAX_REQUEST_SIZE // (1024 * 1024)} MB)."}), 413


@app.errorhandler(HTTPException)
def http_error(error):
    if request.path.startswith("/api/"):
        return jsonify({"error": error.description or error.name}), error.code
    return error


@app.errorhandler(Exception)
def unexpected_error(error):
    log.exception("Unhandled error: %s", error)
    if request.path.startswith("/api/"):
        return jsonify({"error": "Unexpected server error. Check the terminal window for details."}), 500
    return "Internal server error", 500


# ---------------------------------------------------------------- routes
@app.get("/")
def index():
    return render_template("index.html", default_model=DEFAULT_MODEL)


@app.get("/api/status")
def status():
    """Small status payload used by the browser UI on load and periodically."""
    payload = {"online": False, "models": [], "default_model": DEFAULT_MODEL, "host": OLLAMA_URL}
    try:
        response = requests.get(f"{OLLAMA_URL}/api/tags", timeout=4)
        response.raise_for_status()
        payload["models"] = [m["name"] for m in response.json().get("models", [])]
        payload["online"] = True
    except (requests.RequestException, ValueError, KeyError):
        pass
    return jsonify(payload)


@app.route("/api/models", methods=["GET", "POST"])
def models():
    try:
        response = requests.get(f"{OLLAMA_URL}/api/tags", timeout=5)
        response.raise_for_status()
        return jsonify({"models": [m["name"] for m in response.json().get("models", [])]})
    except requests.RequestException as error:
        return jsonify({"error": friendly_error(error)}), 503


@app.post("/api/documents")
def documents():
    uploads = [u for u in request.files.getlist("files") if u.filename]
    if not uploads:
        return jsonify({"error": "Choose at least one document."}), 400
    try:
        read = [read_document(upload) for upload in uploads]
    except (ValueError, OSError) as error:
        return jsonify({"error": str(error)}), 400
    context = "\n\n".join(f"--- {d['name']} ---\n{d['text']}" for d in read)[:MAX_DOCUMENT_CONTEXT]
    return jsonify({"files": [d["name"] for d in read], "context": context})


@app.post("/api/extract")
def extract():
    """Extract a single attachment for the front end's PDF and chat flows."""
    upload = request.files.get("file")
    if upload is None or not upload.filename:
        return jsonify({"error": "Choose a file to read."}), 400
    try:
        document = read_document(upload)
    except (ValueError, OSError) as error:
        return jsonify({"error": str(error)}), 400
    return jsonify({
        "name": document["name"],
        "text": document["text"],
        "chars": len(document["text"]),
        "pages": document["pages"],
    })


@app.post("/api/chat")
def chat():
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        return jsonify({"error": "Send a JSON body with a model and messages."}), 400
    try:
        model = str(payload.get("model") or DEFAULT_MODEL).strip()
        if not model or len(model) > 160:
            raise ValueError("Choose a valid Ollama model.")
        messages = normalise_messages(payload.get("messages"))
        try:
            temperature = float(payload.get("temperature", 0.7))
        except (TypeError, ValueError):
            raise ValueError("Temperature must be a number between 0 and 2.") from None
        if not 0 <= temperature <= 2:
            raise ValueError("Temperature must be between 0 and 2.")
    except ValueError as error:
        return jsonify({"error": str(error)}), 400

    client_system = messages[0]["content"] if messages[0]["role"] == "system" else None
    chat_messages = messages[1:] if client_system is not None else messages
    system = build_system_prompt(client_system)

    def generate():
        upstream = None
        try:
            upstream = requests.post(
                f"{OLLAMA_URL}/api/chat",
                json={
                    "model": model,
                    "messages": [{"role": "system", "content": system}, *chat_messages],
                    "options": {"temperature": temperature, "num_ctx": NUM_CTX},
                    "stream": True,
                },
                stream=True,
                timeout=(8, 300),
            )
            upstream.raise_for_status()
            for line in upstream.iter_lines():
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
            yield json.dumps({"error": friendly_error(error, model)}) + "\n"
        finally:
            if upstream is not None:
                upstream.close()

    response = Response(stream_with_context(generate()), content_type="application/x-ndjson")
    response.headers["Cache-Control"] = "no-store"
    response.headers["X-Accel-Buffering"] = "no"
    return response


if __name__ == "__main__":
    app.run(host=HOST, port=PORT, debug=False, threaded=True)

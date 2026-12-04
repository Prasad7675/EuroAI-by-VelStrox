"""Protocol-faithful mock of the Ollama HTTP API (tags + streaming chat) used by the test suites.

Special trigger words in the last user message let the tests exercise edge cases:
SLOW, XSSTEST, CTRLCHARS, MIDERR, EMPTY, UNICODE, ECHOSYS.
"""
import json
import os
import time

from flask import Flask, Response, jsonify, request

app = Flask(__name__)
MODELS = ["llama3.2:1b", "qwen2.5:0.5b"]
LAST: dict = {}


def reply_for(messages):
    sysmsg = messages[0]["content"] if messages and messages[0]["role"] == "system" else ""
    last = [m for m in messages if m["role"] == "user"][-1]["content"]
    if "SLOW" in last:
        return ["slow ", "reply ", "tokens ", "keep ", "coming ", "forever "] * 10
    if "XSSTEST" in last:
        return ['<img src=x onerror="window.__xss=1"> ', "[click](javascript:window.__xss=2) ",
                "[ok](https://example.com) ", "```html\n<script>window.__xss=3</script>\n```"]
    if "CTRLCHARS" in last:
        return ["before \x02999\x02 and \x010\x01 after"]
    if "MIDERR" in last:
        return ["partial answer "]
    if "EMPTY" in last:
        return []
    if "MARKDOWN" in last:
        return ["# Heading one\n\nSome **bold** and *italic* text with `inline code` and a [link](https://example.com).\n\n",
                "## Heading two\n\n- first item\n- second item with a much longer line of text that should wrap nicely across the available width\n- third\n\n",
                "1. one\n2. two\n\n> a quoted line\n\n```python\ndef hello(name):\n    return 'hi ' + name + ' this is a long line of code to test horizontal scrolling inside the block'\n```\n\n",
                "Averyveryveryveryveryveryveryveryveryveryveryveryveryveryveryveryverylongunbrokenwordtotestwrapping_and_overflow_behaviour_in_bubbles_1234567890\n\n---\n\nDone."]
    if "UNICODE" in last:
        return ["नमस्ते ", "🙂 ", "héllo ", "世界"]
    if "ECHOSYS" in last:
        return ["SYSTEM=" + sysmsg[:3000]]
    return ["You ", "said: ", last[:200]]


@app.get("/api/tags")
def tags():
    return jsonify({"models": [{"name": m, "model": m} for m in MODELS]})


@app.post("/api/chat")
def chat():
    body = request.get_json()
    LAST.clear()
    LAST.update(body)
    if body["model"] not in MODELS:
        return jsonify({"error": f"model '{body['model']}' not found"}), 404
    tokens = reply_for(body["messages"])
    last = [m for m in body["messages"] if m["role"] == "user"][-1]["content"]

    def gen():
        for token in tokens:
            yield json.dumps({"model": body["model"], "message": {"role": "assistant", "content": token},
                              "done": False}) + "\n"
            time.sleep(0.15 if "SLOW" in last else 0.005)
        if "MIDERR" in last:
            yield json.dumps({"error": "model runner crashed"}) + "\n"
            return
        yield json.dumps({"model": body["model"], "message": {"role": "assistant", "content": ""},
                          "done": True, "done_reason": "stop"}) + "\n"

    return Response(gen(), content_type="application/x-ndjson")


@app.get("/_last")
def last():
    return jsonify(LAST)


if __name__ == "__main__":
    app.run(port=int(os.environ.get("MOCK_PORT", "11435")), threaded=True)

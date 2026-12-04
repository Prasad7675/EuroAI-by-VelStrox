"""Behaviour when Ollama is NOT running (app pointed at a dead port). Env: APP_URL."""
import os, re, sys, requests
from playwright.sync_api import sync_playwright

B = os.environ.get("APP_URL", "http://127.0.0.1:5056")
res = []
def check(name, ok, detail=""):
    res.append((name, ok)); print(("PASS " if ok else "FAIL ") + name + (f"  [{detail}]" if (detail and not ok) else ""), flush=True)

st = requests.get(B + "/api/status").json()
check("API status: offline reported, not a crash", st["online"] is False and st["models"] == [])
r = requests.post(B + "/api/chat", json={"model": "llama3.2:1b", "messages": [{"role": "user", "content": "hi"}]}, stream=True)
body = r.text
check("API chat: friendly 'could not reach Ollama' message", "Could not reach Ollama" in body and "ollama serve" in body, body[:150])
check("API chat: no internal URL/exception text leaked", "127.0.0.1" not in body and "Traceback" not in body and "HTTPConnectionPool" not in body, body[:150])
check("API models: 503 with message", requests.get(B + "/api/models").status_code == 503)
with sync_playwright() as p:
    br = p.chromium.launch(); ctx = br.new_context(); ctx.route(re.compile(r"https://fonts\..*"), lambda r: r.abort())
    pg = ctx.new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto(B); pg.wait_for_timeout(1000)
    check("UI: status chip says Ollama offline", "offline" in pg.inner_text("#statusText"))
    check("UI: red status dot", "off" in (pg.locator("#dot").get_attribute("class") or ""))
    pg.fill("#input", "hello?"); pg.press("#input", "Enter"); pg.wait_for_timeout(1500)
    txt = pg.locator(".msg.ai .md").last.inner_text()
    check("UI: user sees a clear error message in the chat", "Could not reach Ollama" in txt, txt)
    check("UI: error bubble styled as error + composer usable again", pg.locator(".msg.ai.err-msg").count() == 1 and not pg.evaluate("document.querySelector('#composer').classList.contains('streaming')"))
    pg.goto(B + "#settings"); pg.wait_for_timeout(500)
    check("UI: settings page offers manual model input + offline hint", pg.locator("input#sModel").count() == 1 and "not reachable" in pg.inner_text("#statusLine"))
    check("UI: no JS errors while offline", not errs, str(errs))
    br.close()
print(f"\nOffline suite: {sum(o for _, o in res)}/{len(res)} passed")
sys.exit(0 if all(o for _, o in res) else 1)

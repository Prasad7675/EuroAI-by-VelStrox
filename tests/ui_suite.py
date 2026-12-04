"""Real-browser (Chromium) end-to-end tests of the chat UI. Env: APP_URL, MOCK_URL, FIXTURES, SHOTS."""
import json, os, re, sys
import requests
from playwright.sync_api import sync_playwright

B = os.environ.get("APP_URL", "http://127.0.0.1:5055")
M = os.environ.get("MOCK_URL", "http://127.0.0.1:11435")
FIX = os.environ.get("FIXTURES", os.path.join(os.path.dirname(__file__), "fixtures"))
SHOTS = os.environ.get("SHOTS", "")
res = []
fx = lambda n: os.path.join(FIX, n)


def check(name, ok, detail=""):
    res.append((name, ok)); print(("PASS " if ok else "FAIL ") + name + (f"  [{detail}]" if (detail and not ok) else ""), flush=True)


def shot(page, name):
    if SHOTS: page.screenshot(path=os.path.join(SHOTS, name))


with sync_playwright() as p:
    br = p.chromium.launch()
    ctx = br.new_context(viewport={"width": 1280, "height": 800}, color_scheme="dark")
    ctx.route(re.compile(r"https://fonts\.(googleapis|gstatic)\.com/.*"), lambda r: r.abort())   # offline-safe
    pg = ctx.new_page()
    errors, csp, reqs = [], [], []
    pg.on('request', lambda r: reqs.append(r.url))
    pg.on("pageerror", lambda e: errors.append(str(e)))
    def on_console(m):
        if m.type == "error" and "fonts" not in m.text and "ERR_FAILED" not in m.text and "status of 400" not in m.text:  # 400s = deliberate bad-file tests
            (csp if "Content Security Policy" in m.text else errors).append(m.text)
    pg.on("console", on_console)
    pg.goto(B); pg.wait_for_timeout(800)
    check("page loads with no JS errors", not errors, str(errors))
    check("strict CSP: no violations while loading", not csp, str(csp))
    check("status chip shows Ollama online + model", "offline" not in pg.inner_text("#statusText") and "llama3.2" in pg.inner_text("#statusText"), pg.inner_text("#statusText"))
    hero = pg.evaluate("(()=>{const e=document.querySelector('.hero-title');const s=getComputedStyle(e);return {f:s.fontFamily,px:parseFloat(s.fontSize),w:s.fontWeight}})()")
    check("hero 'Ask EuroAI.' uses Google Sans", hero["f"].startswith('"Google Sans"') or hero["f"].startswith("Google Sans"), hero["f"])
    check("Google Sans font file actually loaded", pg.evaluate("document.fonts.check('400 20px \"Google Sans\"') && [...document.fonts].some(f=>f.family.includes('Google Sans')&&f.status==='loaded')"))
    check("hero is smaller (<= 56px) and regular weight", hero["px"] <= 56.5 and hero["w"] == "400", str(hero))
    check("monospace labels use self-hosted JetBrains Mono", pg.evaluate("[...document.fonts].some(f=>f.family.includes('JetBrains')&&f.status==='loaded')"))
    foreign = [u for u in reqs if not u.startswith(B) and not u.startswith("data:")]
    check("no requests leave the machine (fonts are self-hosted)", not foreign, str(foreign))
    check("status chip has its own background (readable over koi)", pg.evaluate("getComputedStyle(document.querySelector('.status')).backgroundColor") not in ("rgba(0, 0, 0, 0)", "transparent"))
    check("dark theme applied before paint", pg.evaluate("document.documentElement.dataset.theme") == "dark")

    def until(expr, timeout=25000):
        # poll via evaluate(): Playwright's wait_for_function uses eval(), which the app's strict CSP (correctly) blocks
        for _ in range(timeout // 100):
            if pg.evaluate(f"!!({expr})"): return
            pg.wait_for_timeout(100)
        raise TimeoutError(expr)
    def idle(): until("!document.querySelector('#composer').classList.contains('streaming')"); pg.wait_for_timeout(150)
    def ask(text): pg.fill("#input", text); pg.press("#input", "Enter"); until("document.querySelectorAll('.msg.ai').length>0"); pg.wait_for_timeout(100); idle()
    last_ai = lambda: pg.locator(".msg.ai .md").last.inner_text()
    mock_last = lambda: requests.get(M + "/_last").json()

    # --- basic chat
    pg.click(".pill >> nth=0"); until("document.querySelectorAll('.msg.ai').length>=1", 15000); pg.wait_for_timeout(100); idle()
    check("suggestion pill asks the question and gets an answer", "What does VelStrox offer?" in last_ai(), last_ai())
    ask("second question")
    check("follow-up works", "second question" in last_ai())
    check("history sent to model includes earlier turns", sum(m["role"] == "user" for m in mock_last()["messages"]) == 2)
    check("4 messages rendered", pg.locator(".msg").count() == 4)
    shot(pg, "chat.png")
    pg.locator("[data-act=up]").last.click()
    check("thumbs-up toggles", "on" in (pg.locator("[data-act=up]").last.get_attribute("class") or ""))
    pg.locator("[data-act=copy]").last.click()
    check("copy button gives feedback", "on" in (pg.locator("[data-act=copy]").last.get_attribute("class") or ""))
    ask("MARKDOWN please")
    check("markdown renders heading/list/code/quote", pg.locator(".msg.ai .md h1").count() >= 1 and pg.locator(".msg.ai .md li").count() >= 5 and pg.locator(".msg.ai .md pre").count() == 1 and pg.locator(".msg.ai .md blockquote").count() == 1)
    ov = pg.evaluate("(()=>{const b=[...document.querySelectorAll('.msg.ai .ai-body')].pop();return [b.scrollWidth,b.clientWidth]})()")
    check("long unbroken word wraps inside the message column", ov[0] <= ov[1] + 1, str(ov))
    check("code block scrolls inside itself (page does not)", pg.evaluate("document.documentElement.scrollWidth <= innerWidth"))
    ask("UNICODE"); check("Hindi / emoji / CJK render", "नमस्ते" in last_ai() and "世界" in last_ai())

    # --- security of rendering
    ask("XSSTEST"); pg.wait_for_timeout(300)
    check("XSS: model-supplied HTML/JS never executes", pg.evaluate("window.__xss") is None, str(pg.evaluate("window.__xss")))
    check("XSS: no <img>/<script> injected in message DOM", pg.locator(".msg.ai .md img, .msg.ai .md script").count() == 0)
    check("XSS: javascript: links not clickable", pg.locator(".msg.ai .md a[href^='javascript']").count() == 0)
    check("https links still work", pg.locator(".msg.ai").last.locator(".md a[href^='https://example.com']").count() == 1)
    check("XSS: no CSP violations", not csp, str(csp))
    pg.fill("#input", "<img src=x onerror=\"window.__xss=9\"> <script>window.__xss=8</script>"); pg.press("#input", "Enter"); idle()
    check("XSS: user-typed HTML shown as text, not run", pg.evaluate("window.__xss") is None and pg.locator(".msg.user img").count() == 0)

    # --- robustness
    errors.clear(); ask("CTRLCHARS")
    check("stray control chars in model output render cleanly", not errors and "undefined" not in last_ai() and "after" in last_ai(), f"{errors} {last_ai()!r}")
    ask("MIDERR"); check("mid-stream error keeps partial text + shows notice", "partial answer" in last_ai() and "interrupted" in last_ai(), last_ai())
    ask("EMPTY"); check("empty reply shown as an error", "empty response" in last_ai() and pg.locator(".msg.ai.err-msg").count() >= 1, last_ai())
    ask("next after empty")
    check("empty/error replies are NOT fed back to the model", not any("empty response" in m["content"] for m in mock_last()["messages"]))

    # --- stop button
    pg.fill("#input", "SLOW please"); pg.press("#input", "Enter"); pg.wait_for_timeout(700)
    check("composer enters streaming state", pg.evaluate("document.querySelector('#composer').classList.contains('streaming')"))
    pg.click("#sendBtn"); pg.wait_for_timeout(500)
    check("stop button halts generation", pg.evaluate("!document.querySelector('#composer').classList.contains('streaming')"))
    part = last_ai(); pg.wait_for_timeout(800)
    check("no more text appears after stop", last_ai() == part)
    ask("after stop works"); check("chat works after stop", "after stop works" in last_ai())

    # --- new chat during streaming
    errors.clear(); pg.fill("#input", "SLOW again"); pg.press("#input", "Enter"); pg.wait_for_timeout(500)
    pg.click("#newChat"); pg.wait_for_timeout(700)
    check("New chat while streaming: no JS errors", not errors, str(errors))
    check("New chat while streaming: fresh empty chat", pg.locator(".msg").count() == 0)
    ask("fresh chat works"); check("fresh chat answers", "fresh chat works" in last_ai())
    check("fresh chat did not inherit old history", sum(m["role"] == "user" for m in mock_last()["messages"]) == 1)

    # --- attachments
    pg.set_input_files("#fileInput", fx("notes.txt")); pg.wait_for_timeout(500)
    check("attachment chip shown", pg.locator(".afile").count() == 1)
    ask("what is the launch date?")
    check("attached file content reaches the model", any("launch date is 5 March" in m["content"] for m in mock_last()["messages"]))
    pg.set_input_files("#fileInput", fx("fake.png")); pg.wait_for_timeout(500)
    check("dropped/unsupported file type rejected (no chip)", pg.locator(".afile").count() == 0 and "unsupported" in pg.inner_text("#toast"), pg.inner_text("#toast"))
    pg.set_input_files("#fileInput", fx("empty.txt")); pg.wait_for_timeout(500)
    check("empty file rejected (no chip)", pg.locator(".afile").count() == 0 and "empty" in pg.inner_text("#toast"), pg.inner_text("#toast"))
    pg.set_input_files("#fileInput", fx("long.txt")); pg.wait_for_timeout(600)
    ask("what is the secret code?")
    sent = json.dumps(mock_last()["messages"])
    check("long file: relevant part (end of file) reaches the model", "SECRET-CODE-7421" in sent)
    check("long file: prompt stays bounded", len(sent) < 16000, str(len(sent)))

    # --- history page
    pg.goto(B + "#history"); pg.wait_for_timeout(500)
    check("history lists chats", pg.locator("#hList .item").count() >= 2, str(pg.locator("#hList .item").count()))
    pg.fill("#hSearch", "zzzzzz"); pg.wait_for_timeout(200)
    check("history search: no match", pg.locator("#hList .item").count() == 0)
    pg.fill("#hSearch", "second question"); pg.wait_for_timeout(200)
    check("history search finds the right chat", pg.locator("#hList .item").count() == 1)
    pg.click("#hList .item"); pg.wait_for_timeout(500)
    check("opening a chat restores its messages", pg.locator(".msg").count() >= 10, str(pg.locator(".msg").count()))
    pg.reload(); pg.wait_for_timeout(600); pg.goto(B + "#history"); pg.wait_for_timeout(400)
    n = pg.locator("#hList .item").count(); check("history survives page reload", n >= 2)
    pg.locator("#hList .del").first.click(); pg.wait_for_timeout(700)
    check("delete chat works", pg.locator("#hList .item").count() == n - 1)

    # --- settings
    pg.goto(B + "#settings"); pg.wait_for_timeout(500); shot(pg, "settings.png")
    opts = pg.locator("#sModel option").all_inner_texts()
    check("settings: installed models listed", "llama3.2:1b" in opts and "qwen2.5:0.5b" in opts, str(opts))
    pg.select_option("#sModel", "qwen2.5:0.5b"); pg.fill("#sSys", "You are PIRATE bot."); pg.wait_for_timeout(900)
    pg.fill("#sTemp", "0.2") if False else pg.evaluate("(()=>{const r=document.querySelector('#sTemp');r.value=0.2;r.dispatchEvent(new Event('input',{bubbles:true}))})()")
    pg.wait_for_timeout(700)
    pg.goto(B + "#chat"); pg.click("#newChat"); pg.wait_for_timeout(300); ask("ECHOSYS")
    check("settings: system prompt used", "PIRATE" in last_ai(), last_ai()[:100])
    check("settings: chosen model used", mock_last()["model"] == "qwen2.5:0.5b", mock_last()["model"])
    check("settings: temperature used", abs(mock_last()["options"]["temperature"] - 0.2) < 1e-6, str(mock_last()["options"]))
    pg.goto(B + "#settings"); pg.wait_for_timeout(300)
    pg.select_option("#sModel", "llama3.2:1b"); pg.wait_for_timeout(800)

    # --- PDF assistant
    pg.goto(B + "#pdf"); pg.wait_for_timeout(400)
    pg.set_input_files("#pdfInput", fx("scanned.pdf")); pg.wait_for_timeout(1200)
    check("PDF page: scanned PDF gives a helpful message", "no readable text" in pg.inner_text("#toast"), pg.inner_text("#toast"))
    pg.set_input_files("#pdfInput", fx("encrypted.pdf")); pg.wait_for_timeout(1200)
    check("PDF page: password-protected PDF gives a helpful message", "password" in pg.inner_text("#toast"), pg.inner_text("#toast"))
    pg.set_input_files("#pdfInput", fx("sample.pdf")); pg.wait_for_timeout(1500)
    check("PDF upload opens a chat with the PDF bar", pg.locator("#pdfbar:not([hidden])").count() == 1 and "sample.pdf" in pg.inner_text("#pdfbar"))
    check("PDF chat shows PDF-specific suggestions", "Summarize this document" in pg.inner_text("#pills"))
    ask("How long does delivery take?")
    sysm = mock_last()["messages"][0]["content"]
    check("PDF text injected into the model context", "Delivery takes 14 days" in sysm and "using only the excerpts" in sysm)
    shot(pg, "pdf.png")
    pg.click("#pdfRemove"); pg.wait_for_timeout(300)
    check("PDF can be removed from chat", pg.locator("#pdfbar:not([hidden])").count() == 0)

    # --- theme toggle
    pg.click("#themeBtn"); pg.wait_for_timeout(900)
    check("theme toggle works", pg.evaluate("document.documentElement.dataset.theme") == "light")
    pg.reload(); pg.wait_for_timeout(500)
    check("theme persists across reload", pg.evaluate("document.documentElement.dataset.theme") == "light")
    check("no JS errors / CSP violations during whole session", not errors and not csp, str(errors + csp))

    # --- mobile
    m = br.new_context(viewport={"width": 390, "height": 800}, is_mobile=True, has_touch=True)
    m.route(re.compile(r"https://fonts\..*"), lambda r: r.abort())
    mp = m.new_page(); mp.goto(B); mp.wait_for_timeout(700)
    mp.fill("#input", "mobile test"); mp.press("#input", "Enter"); mp.wait_for_timeout(1000)
    check("mobile: chat works", "mobile test" in mp.locator(".msg.ai .md").last.inner_text())
    check("mobile: no horizontal overflow", not mp.evaluate("document.documentElement.scrollWidth > innerWidth"))
    mp.fill("#input", "MARKDOWN please"); mp.press("#input", "Enter"); mp.wait_for_timeout(1800)
    mov = mp.evaluate("(()=>{const b=[...document.querySelectorAll('.msg.ai .ai-body')].pop();return [b.scrollWidth,b.clientWidth,document.documentElement.scrollWidth,innerWidth]})()")
    check("mobile: long word/code do not break layout", mov[0] <= mov[1] + 1 and mov[2] <= mov[3], str(mov))
    mp.evaluate("location.hash='#history'"); mp.wait_for_timeout(800)
    check("mobile: page titles are <= 40px", mp.evaluate("parseFloat(getComputedStyle(document.querySelector('#view-history .page-title')).fontSize)") <= 40.5)
    check("mobile: composer visible in viewport", mp.evaluate("(()=>{const r=document.querySelector('#composer').getBoundingClientRect();return r.bottom<=innerHeight+1&&r.top>=0})()"))
    shot(mp, "mobile.png")
    br.close()
print(f"\nUI suite: {sum(o for _, o in res)}/{len(res)} passed")
sys.exit(0 if all(o for _, o in res) else 1)

import os, re, sys, json
from playwright.sync_api import sync_playwright
B = os.environ["APP_URL"]; OUT = os.environ.get("OUT", "/tmp/s"); FIX = os.environ["FIXTURES"]
def run(tag):
    with sync_playwright() as p:
        br = p.chromium.launch()
        for theme in ("dark", "light"):
            for name, vp, mobile in (("desk", (1440, 900), False), ("tab", (900, 800), False), ("mob", (390, 780), True), ("short", (1280, 560), False)):
                ctx = br.new_context(viewport={"width": vp[0], "height": vp[1]}, color_scheme=theme, is_mobile=mobile, has_touch=mobile)
                ctx.route(re.compile(r"https://fonts\..*"), lambda r: r.abort())
                pg = ctx.new_page(); pg.goto(B); pg.wait_for_timeout(1800)
                pg.screenshot(path=f"{OUT}/{tag}-{theme}-{name}-hero.png")
                if name in ("desk", "mob"):
                    pg.fill("#input", "MARKDOWN please"); pg.press("#input", "Enter"); pg.wait_for_timeout(2500)
                    pg.screenshot(path=f"{OUT}/{tag}-{theme}-{name}-chat.png")
                    for page in ("history", "pdf", "settings"):
                        pg.goto(B + "#" + page); pg.wait_for_timeout(1500)
                        pg.screenshot(path=f"{OUT}/{tag}-{theme}-{name}-{page}.png")
                ctx.close()
        br.close()
run(sys.argv[1] if len(sys.argv) > 1 else "before")

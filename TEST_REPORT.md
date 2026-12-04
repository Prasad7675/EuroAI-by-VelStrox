# VelStrox ChatBot: test & fix report

Scope: Flask backend, chat/PDF/history/settings front end, Windows launcher, security.
Method: protocol-faithful mock of Ollama (streaming NDJSON, 404 for missing model, mid-stream errors) +
Chromium browser automation. **Not covered:** answer quality of a real model (see "Limits" below).

## Result
| Suite | Before (original) | After |
| --- | --- | --- |
| Equivalent first battery (26 API/security checks) | 16 passed, 10 failed | all pass |
| Full suite: API + security | n/a | 51 / 51 |
| Full suite: real-browser UI (desktop, mobile, dark/light) | 31 / 31 baseline checks | 68 / 68 |
| Ollama offline behaviour | n/a | 10 / 10 |

## What already worked
Streaming replies, Stop button, follow-ups with history, model list, Settings (model / temperature / system prompt),
chat history (search, open, delete, reload persistence), PDF Assistant basics, attachments, Hindi/emoji/CJK text,
HTML/JS injection in model output (escaped correctly), mobile layout.

## Problems found and fixed
Security
1. **SSRF**: the browser could send `ollama_url`, making the server call any URL. Removed; URL is server-side only.
2. **No Host/Origin validation**: exposed to DNS-rebinding and cross-site POSTs. Now rejected (403).
3. **No security headers**: added strict CSP, nosniff, X-Frame-Options, Referrer-Policy, Permissions-Policy, no-store on API.
   (The inline theme script moved to `static/theme.js` to allow `script-src 'self'`.)
4. **No request size limit**: 25 MB cap, JSON 413.
5. **Injected `system` messages** mid-conversation were forwarded to the model; only the first is honoured now.
6. Internal exception text no longer returned to the browser; unknown API routes return JSON, not HTML/tracebacks.

Chatbot behaviour
7. **Invented company facts**: the suggested questions ("What does VelStrox offer?") had no source of truth, so a
   small model would make things up. The bot is now told never to invent VelStrox details and reads real ones from
   `company_info.md` (template: `company_info.example.md`). **You need to fill this file in.**
8. **Context window**: Ollama's small default could silently drop the system prompt on long chats/documents.
   Now requests `num_ctx` 8192 (`OLLAMA_NUM_CTX`).
9. Replies in the user's language (e.g. Hindi) rule added.
10. **Long attachments were silently cut at 8,000 chars**; now the parts relevant to the question are sent.
11. **Wrong file types** dragged onto the page (e.g. a PNG) were read as text; now rejected. Empty files rejected.
12. **PDF edge cases**: corrupt PDF gave HTTP 500 on `/api/documents`; scanned (image-only) and password-protected
    PDFs gave a useless result. All now return a clear message.
13. `temperature: null` crashed with HTTP 500; request with only a system message was sent to the model. Both fixed.
14. Stray control characters in model output rendered the word "undefined"; empty model replies were stored as if
    real and fed back to the model on the next turn. Fixed.

Launcher
15. `run.bat`: the wait-for-Ollama loop used a label inside a parenthesised block (unreliable in batch). Restructured.
    **Not executed here (Linux sandbox); please run it once on Windows.**

## Limits (be aware)
- I could not run a real Ollama model in my sandbox, so I did not judge how good llama3.2:1b's answers are. A 1B model
  is small: expect weak reasoning and occasional errors. For better answers: `ollama pull llama3.2:3b` (or `qwen2.5:3b`),
  then choose it in Settings.
- Scanned PDFs have no OCR; the app now says so instead of failing silently.
- Chats live in the browser's local storage (not encrypted); anyone using the same Windows profile/browser can see them.
- Flask's built-in server is fine for a single local user, not for public hosting.

## Re-run the tests
`python tests/run_all.py` (see README → Testing).

## Front-end design update
- "Ask EuroAI." and every other text now use **Google Sans** (open-source, SIL OFL), bundled locally with JetBrains Mono for
  code/labels. Hero reduced from up to 100px (weight 200) to max 56px (weight 400); page titles max 40px. One shared type scale
  (`--fs-*` tokens) replaces the scattered 10.5/11/12/13/14.5/15.5px sizes.
- Fonts were previously loaded from Google's servers; now self-hosted (works offline, no requests leave the machine).
- Glitches fixed: long unbroken words/URLs overflowing the message column; chat text showing through the mobile header/nav;
  koi fish smearing into blurry blobs behind the composer and suggestion pills (surfaces made opaque); status chip unreadable
  when a fish swam behind it; fish distracting behind message text (dimmed further while reading); unstyled native dropdown
  arrow and dark option list in light theme (Settings); inconsistent title weights/sizes between hero and pages.

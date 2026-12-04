# EuroAI Chatbot

A private AI chatbot that runs entirely on your own computer. EuroAI pairs a clean web interface with a small Flask backend and local [Ollama](https://ollama.com) models. There is no cloud service and no API key, and your conversations never leave your machine.

## Features

- **Streaming replies** that appear word by word
- **Model selector** that lists the models installed in Ollama
- **Document Q&A** for PDF, TXT, MD, CSV, JSON and Python files, by attachment or drag and drop
- **PDF Assistant** page for asking questions about an uploaded PDF
- **Chat history** with search, saved in your browser
- **Settings** for model, temperature and system prompt
- **Pixel-koi interface**: animated mosaic koi swim behind the UI and make room while you type
- **Light and dark themes** (circular reveal switch), responsive on desktop and mobile, reduced-motion friendly
- **Clear error messages** when Ollama is offline or a model is missing

## Tech stack

Python, Flask, Requests, pypdf, Ollama, and plain HTML/CSS/JavaScript (no frontend framework).

## Quick start (Windows)

1. Install [Python 3.10+](https://www.python.org) and [Ollama](https://ollama.com).
2. Clone the repository:

   ```powershell
   git clone https://github.com/YOUR-USERNAME/EuroAI-Chatbot.git
   cd EuroAI-Chatbot
   ```

3. Run the launcher:

   ```powershell
   .\run.bat
   ```

The launcher starts Ollama, downloads the default model on first run, installs dependencies, and opens http://127.0.0.1:5000.

## Manual setup

```powershell
ollama pull llama3.2:1b
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
python app.py
```

## Configuration

Set these as environment variables before starting `app.py` (all optional):

| Variable | Default | Purpose |
| --- | --- | --- |
| `OLLAMA_URL` | `http://127.0.0.1:11434` | Address of the Ollama server (server-side only, never taken from the browser) |
| `OLLAMA_MODEL` | `llama3.2:1b` | Default model |
| `OLLAMA_NUM_CTX` | `8192` | Context window requested from Ollama (bigger = remembers more, uses more RAM) |
| `PORT` | `5000` | Port for the web UI |
| `HOST` | `127.0.0.1` | Bind address. Keep the default unless you know you need more |
| `ALLOWED_HOSTS` | *(empty)* | Extra host names allowed in the `Host` header, comma-separated (only needed if you expose the app) |

## Teaching the chatbot about VelStrox

A small local model knows nothing about your company, so by default it is told **not to invent**
VelStrox details and to point people to your team instead. To make it answer questions such as
"What does VelStrox offer?" correctly:

1. Copy `company_info.example.md` to `company_info.md`.
2. Fill in your real services, timelines, pricing and contact details.
3. Save. It is re-read on every message, so there is nothing to restart.

## Security notes

- The server listens on `127.0.0.1` only and rejects requests whose `Host` or `Origin` is not local
  (protects against DNS-rebinding and cross-site requests from other web pages).
- The browser can no longer choose which URL the server contacts (no SSRF); `OLLAMA_URL` is fixed server-side.
- Strict Content-Security-Policy, `nosniff`, `X-Frame-Options: DENY` and `Referrer-Policy: no-referrer` on every response.
- Uploads: allow-listed types, 10 MB per file, 25 MB per request; PDFs are parsed with page and text caps.
- Model output is HTML-escaped before Markdown rendering; only `http(s)` and `mailto` links are clickable.
- Fonts (Google Sans, JetBrains Mono; SIL Open Font License) are bundled in `static/fonts/`, so the page makes no requests to Google or anyone else and works fully offline.
- Everything stays on your machine. Chats are stored only in your browser's local storage.

## Testing

```powershell
python -m pip install -r tests/requirements-test.txt
python -m playwright install chromium
python tests/run_all.py
```

`run_all.py` starts a mock Ollama and the app on private ports (your real Ollama and port 5000 are not touched)
and runs ~130 checks: API behaviour, security, a real-browser walk through every page, and the "Ollama is offline" case.
The mock verifies the app's behaviour; it does not measure the quality of a real model's answers.

## Troubleshooting

- **Red status dot:** start Ollama with `ollama serve` or open the Ollama app.
- **"Model is not installed":** run `ollama pull <model>` or choose another model in Settings.
- **Port 5000 in use:** close the other app or change the port at the bottom of `app.py`.

## Project structure

```
app.py              Flask backend and Ollama API proxy
templates/index.html   Page shell
static/fonts/          Bundled Google Sans + JetBrains Mono (OFL)
static/theme.js        Sets the theme before first paint (no inline scripts, for the CSP)
static/style.css       Design tokens, layout, light/dark themes
static/koi.js          Pixel-mosaic koi animation (canvas)
static/app.js          Chat, streaming, history, PDF and settings logic
static/favicon.svg     Icon
run.bat             One-command launcher for Windows
company_info.example.md  Template for the facts the chatbot may state about VelStrox
tests/              Automated test suites (python tests/run_all.py)
requirements.txt    Python dependencies
```

## Customising the koi

All of the animation lives in `static/koi.js`. Common tweaks:

- **Number of fish / kinds:** the `ORDER` list near the top (`sanke`, `kohaku`, `ogon`, `shiro`).
- **Colours:** the `THEMES` table (one palette for dark, one for light).
- **Pixel size:** `cell = clamp(Math.round(W / 140), 7, 11)` in `resize()`; larger numbers = chunkier pixels.
- **Swim speed:** `this.base` in the `Koi` constructor.
- Any element with `data-koi-avoid` is treated as an obstacle the fish swim around.

## Author

Built by VelStrox.

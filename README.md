# EuroAI Chatbot

A private AI chatbot that runs entirely on your own computer. EuroAI pairs a clean web interface with a small Flask backend and local [Ollama](https://ollama.com) models. There is no cloud service and no API key, and your conversations never leave your machine.

## Features

- **Streaming replies** that appear word by word
- **Model selector** that lists the models installed in Ollama
- **Document Q&A** for PDF, TXT, MD, CSV, JSON and Python files, by attachment or drag and drop
- **PDF Assistant** page for asking questions about an uploaded PDF
- **Chat history** with search, saved in your browser
- **Settings** for model, temperature and system prompt
- **Light and dark themes**, responsive on desktop and mobile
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

| Variable | Default | Purpose |
| --- | --- | --- |
| `OLLAMA_URL` | `http://127.0.0.1:11434` | Address of the Ollama server |
| `OLLAMA_MODEL` | `llama3.2:1b` | Default model |

## Troubleshooting

- **Red status dot:** start Ollama with `ollama serve` or open the Ollama app.
- **"Model is not installed":** run `ollama pull <model>` or choose another model in Settings.
- **Port 5000 in use:** close the other app or change the port at the bottom of `app.py`.

## Project structure

```
app.py              Flask backend and Ollama API proxy
templates/          Web interface
static/             Static assets
run.bat             One-command launcher for Windows
requirements.txt    Python dependencies
```

## Author

Built by VelStrox.

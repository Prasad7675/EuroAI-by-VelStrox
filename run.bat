@echo off
setlocal EnableDelayedExpansion
cd /d "%~dp0"
title EuroAI Chatbot

set "MODEL=llama3.2:1b"
if defined OLLAMA_MODEL set "MODEL=%OLLAMA_MODEL%"

echo ==== EuroAI launcher ====

where ollama >nul 2>&1
if errorlevel 1 (
  echo [X] Ollama is not installed. Install it from https://ollama.com then run this again.
  pause
  exit /b 1
)
where python >nul 2>&1
if errorlevel 1 (
  echo [X] Python is not installed. Install it from https://www.python.org then run this again.
  pause
  exit /b 1
)

echo [1/4] Checking Ollama...
curl -s -m 2 http://127.0.0.1:11434/api/tags >nul 2>&1
if errorlevel 1 (
  echo      Starting Ollama...
  start "" /min ollama serve
  set /a tries=0
  :waitollama
  timeout /t 1 /nobreak >nul
  curl -s -m 2 http://127.0.0.1:11434/api/tags >nul 2>&1
  if not errorlevel 1 goto ollamaready
  set /a tries+=1
  if !tries! lss 30 goto waitollama
  echo [X] Ollama did not start. Open the Ollama app manually and run this again.
  pause
  exit /b 1
)
:ollamaready
echo      Ollama is running.

echo [2/4] Checking model %MODEL%...
ollama list | findstr /C:"%MODEL%" >nul 2>&1
if errorlevel 1 (
  echo      Downloading %MODEL% - first time only, please wait...
  ollama pull %MODEL%
  if errorlevel 1 (
    echo [X] Model download failed. Check your internet connection.
    pause
    exit /b 1
  )
)
echo      Model ready.

echo [3/4] Preparing Python environment...
if not exist ".venv\Scripts\python.exe" (
  python -m venv .venv
  if errorlevel 1 (
    echo [X] Could not create the virtual environment.
    pause
    exit /b 1
  )
)
".venv\Scripts\python.exe" -m pip install -q -r requirements.txt
if errorlevel 1 (
  echo [X] Package install failed. Check your internet connection.
  pause
  exit /b 1
)

echo [4/4] Starting EuroAI at http://127.0.0.1:5000
echo      Keep this window open. Press Ctrl+C to stop.
start "" cmd /c "timeout /t 3 /nobreak >nul & start http://127.0.0.1:5000"
set "OLLAMA_MODEL=%MODEL%"
".venv\Scripts\python.exe" app.py
pause

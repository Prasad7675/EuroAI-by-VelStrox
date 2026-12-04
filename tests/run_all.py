"""Run every test suite: python tests/run_all.py   (needs: pip install -r tests/requirements-test.txt)

Starts a mock Ollama + the app on private ports, so your real Ollama and port 5000 are untouched.
"""
import os, subprocess, sys, tempfile, time
import requests

HERE = os.path.dirname(os.path.abspath(__file__))
APP_DIR = os.path.dirname(HERE)
PY = sys.executable
APP_PORT, OFF_PORT, MOCK_PORT = 5055, 5056, 11435
env = {**os.environ, "APP_URL": f"http://127.0.0.1:{APP_PORT}", "MOCK_URL": f"http://127.0.0.1:{MOCK_PORT}",
       "APP_DIR": APP_DIR, "FIXTURES": os.path.join(HERE, "fixtures"), "SHOTS": os.environ.get("SHOTS", "")}
procs = []


def start(args, extra_env, wait_url):
    p = subprocess.Popen([PY, *args], cwd=APP_DIR, env={**env, **extra_env}, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    procs.append(p)
    for _ in range(60):
        try: requests.get(wait_url, timeout=1); return
        except requests.RequestException: time.sleep(0.25)
    raise SystemExit(f"could not start {args}")


def run(script, extra=None):
    print(f"\n=== {script} ===", flush=True)
    return subprocess.call([PY, os.path.join(HERE, script)], env={**env, **(extra or {})})


try:
    subprocess.check_call([PY, os.path.join(HERE, "make_fixtures.py")])
    start(["tests/mock_ollama.py"], {"MOCK_PORT": str(MOCK_PORT)}, f"http://127.0.0.1:{MOCK_PORT}/api/tags")
    start(["app.py"], {"PORT": str(APP_PORT), "OLLAMA_URL": f"http://127.0.0.1:{MOCK_PORT}"}, f"http://127.0.0.1:{APP_PORT}/api/status")
    start(["app.py"], {"PORT": str(OFF_PORT), "OLLAMA_URL": "http://127.0.0.1:9"}, f"http://127.0.0.1:{OFF_PORT}/api/status")
    codes = [run("api_suite.py")]
    try:
        import playwright  # noqa: F401
        codes.append(run("ui_suite.py"))
        codes.append(run("offline_suite.py", {"APP_URL": f"http://127.0.0.1:{OFF_PORT}"}))
    except ImportError:
        print("\n(playwright not installed: skipped browser suites. pip install playwright && playwright install chromium)")
finally:
    for p in procs: p.terminate()
print("\nALL SUITES PASSED" if not any(codes) else "\nSOME CHECKS FAILED")
sys.exit(1 if any(codes) else 0)

"""Launch Oryn in the user's local Windows session on an available loopback port."""
import json
from pathlib import Path
import sys
from threading import Thread
from urllib.request import ProxyHandler, build_opener
import webbrowser

from werkzeug.serving import make_server

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from server import app


def open_when_ready(url):
    try:
        client = build_opener(ProxyHandler({}))
        with client.open(url + "healthz", timeout=8) as response:
            ready = json.load(response).get("status") == "ok"
        if ready and webbrowser.open(url):
            return
    except (OSError, ValueError) as exc:
        print(f"Local check failed: {exc}", flush=True)
    print(f"Open this address in your browser: {url}", flush=True)


if __name__ == "__main__":
    with make_server("127.0.0.1", 0, app, threaded=True) as server:
        address = f"http://127.0.0.1:{server.server_port}/"
        print(f"Oryn: {address}\nKeep this window open. Press Ctrl+C to stop.", flush=True)
        Thread(target=open_when_ready, args=(address,), daemon=True).start()
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass

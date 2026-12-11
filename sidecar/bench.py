"""Measure the helper: start-up time to the first /health and the overhead /send
adds per request. Runs the helper against a local stub upstream by default
(no network, no keyring, scratch CULTFORGE_HOME), or against production with --prod.

    python sidecar/bench.py sidecar/client.py            # source (needs requirements.txt)
    python sidecar/bench.py src-tauri/resources/client.exe
    python sidecar/bench.py sidecar/client.py --prod     # real manifest + GET api.cultforge.com/
"""
from __future__ import annotations

import argparse
import http.client
import json
import os
import socket
import statistics
import subprocess
import sys
import tempfile
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse

SECRET = "bench-secret"
MANIFEST = {"&": {}, "api": {"/v1/echo": {"uri": "/v1/echo", "methods": {"get": {"id": "echo", "parameters": [{"name": "q", "in": "query"}]}}}}}


class Stub(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def do_GET(self):  # noqa: N802
        body = json.dumps(MANIFEST if self.path.startswith("/manifest.json") else {"ok": True}).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *_):
        pass


def free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def timed_gets(conn: http.client.HTTPConnection, path: str, n: int, headers: dict | None = None) -> list[float]:
    out = []
    for _ in range(n):
        t = time.perf_counter()
        conn.request("GET", path, headers=headers or {})
        r = conn.getresponse()
        r.read()
        if r.status != 200:
            raise SystemExit(f"GET {path} -> {r.status}")
        out.append((time.perf_counter() - t) * 1000)
    return out


def summary(ms: list[float]) -> str:
    ms = sorted(ms)
    return f"median {statistics.median(ms):.2f} ms, p95 {ms[int(len(ms) * 0.95) - 1]:.2f} ms"


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("helper")
    ap.add_argument("--prod", action="store_true")
    ap.add_argument("-n", type=int, default=200)
    ap.add_argument("--starts", type=int, default=3)
    a = ap.parse_args()

    env = dict(os.environ, CULTFORGE_LOOPBACK_SECRET=SECRET, CULTFORGE_HOME=tempfile.mkdtemp(prefix="cf-bench-"),
               PYTHON_KEYRING_BACKEND="keyring.backends.null.Keyring")
    if a.prod:
        upstream, send_path, direct_path = "https://api.cultforge.com", "/send/api/root", "/"
    else:
        srv = ThreadingHTTPServer(("127.0.0.1", 0), Stub)
        srv.handle_error = lambda *_: None  # the helper drops keep-alive sockets on exit
        threading.Thread(target=srv.serve_forever, daemon=True).start()
        upstream = f"http://127.0.0.1:{srv.server_address[1]}"
        for k in ("API", "AUTH", "GUILDS", "INVITE"):
            env[f"CULTFORGE_{k}_BASE"] = upstream
        env["CULTFORGE_MANIFEST_URL"] = f"{upstream}/manifest.json"
        send_path, direct_path = "/send/api/echo?q=1", "/v1/echo?q=1"

    cmd = [a.helper] if a.helper.endswith(".exe") or not a.helper.endswith(".py") else [sys.executable, a.helper]
    starts = []
    for i in range(a.starts):
        port = free_port()
        t0 = time.perf_counter()
        proc = subprocess.Popen([*cmd, str(port)], env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        try:
            while True:
                try:
                    c = http.client.HTTPConnection("127.0.0.1", port, timeout=2)
                    c.request("GET", f"/health?cf_loopback={SECRET}")
                    r = c.getresponse()
                    r.read()
                    if r.status == 200:
                        break
                except OSError:
                    pass
                if proc.poll() is not None:
                    raise SystemExit(f"helper exited with {proc.returncode}")
                if time.perf_counter() - t0 > 60:
                    raise SystemExit("helper never answered /health")
                time.sleep(0.01)
            starts.append((time.perf_counter() - t0) * 1000)
            if i == a.starts - 1:
                local = http.client.HTTPConnection("127.0.0.1", port, timeout=30)
                hdr = {"X-CultForge-Loopback-Secret": SECRET}
                timed_gets(local, f"/ping?cf_loopback={SECRET}", 20)
                ping = timed_gets(local, f"/ping?cf_loopback={SECRET}", a.n)
                sep = "&" if "?" in send_path else "?"
                timed_gets(local, f"{send_path}{sep}cf_loopback={SECRET}", 10, hdr)
                via = timed_gets(local, f"{send_path}{sep}cf_loopback={SECRET}", a.n, hdr)
                u = urlparse(upstream)
                Conn = http.client.HTTPSConnection if u.scheme == "https" else http.client.HTTPConnection
                d = Conn(u.hostname, u.port, timeout=30)
                timed_gets(d, direct_path, 10)
                direct = timed_gets(d, direct_path, a.n)
                print(f"/ping           {summary(ping)}")
                print(f"/send (helper)  {summary(via)}")
                print(f"direct upstream {summary(direct)}")
                print(f"/send overhead  {statistics.median(via) - statistics.median(direct):.2f} ms (median)")
        finally:
            subprocess.run(["taskkill", "/T", "/F", "/PID", str(proc.pid)], capture_output=True) if os.name == "nt" else proc.kill()
            proc.wait()
    print(f"start -> /health {', '.join(f'{s:.0f}' for s in starts)} ms (median {statistics.median(starts):.0f})")


if __name__ == "__main__":
    main()

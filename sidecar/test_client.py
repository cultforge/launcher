"""Self-check for the helper's loopback-secret gate (one ASGI middleware since 3.0.0).

    python sidecar/test_client.py
"""
import os
import sys

os.environ["CULTFORGE_LOOPBACK_SECRET"] = "s3cret"
os.environ.setdefault("PYTHON_KEYRING_BACKEND", "keyring.backends.null.Keyring")
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from fastapi.testclient import TestClient  # noqa: E402

import client  # noqa: E402

c = TestClient(client.app)  # no `with`: lifespan (remote manifest) isn't needed here

assert c.get("/ping").status_code == 403, "no secret must be refused"
assert c.get("/ping?cf_loopback=nope").status_code == 403, "wrong secret must be refused"
assert c.get("/ping", headers={"X-CultForge-Loopback-Secret": "nope"}).status_code == 403
r = c.get("/ping?cf_loopback=s3cret")
assert r.status_code == 200 and r.json() == {"status": "ok"}, r.text
assert c.get("/ping", headers={"X-CultForge-Loopback-Secret": "s3cret"}).status_code == 200
assert c.get("/ping?cf_loopback=s3cret").headers.get("content-type", "").startswith("application/json")
# Denials carry the same body as before.
assert c.get("/ping").json() == {"error": "forbidden", "message": "Invalid loopback secret"}
# CORS preflights pass without the secret (the browser can't add it).
pre = c.options("/ping", headers={"Origin": "http://tauri.localhost", "Access-Control-Request-Method": "GET"})
assert pre.status_code == 200 and pre.headers.get("access-control-allow-origin") == "http://tauri.localhost", pre.headers
# The OAuth callback is exempt (the browser lands there without the secret).
assert c.get("/auth/callback").status_code != 403
# Unknown routes still 404 behind the gate, and only behind it.
assert c.get("/nope").status_code == 403
assert c.get("/nope?cf_loopback=s3cret").status_code == 404
# The loopback secret never reaches a log line (uvicorn logs the WebSocket path with its query).
import logging  # noqa: E402
client.install_ws_logging()
rec = logging.LogRecord("uvicorn.error", logging.INFO, __file__, 0, '%s - "WebSocket %s" [accepted]', ("127.0.0.1:1", "/ws?cf_loopback=s3cret"), None)
for f in logging.getLogger("uvicorn.error").filters:
    f.filter(rec)
assert "s3cret" not in rec.getMessage() and "cf_loopback=<redacted>" in rec.getMessage(), rec.getMessage()
print("ok: loopback gate + log redaction")

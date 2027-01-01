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

# The agent relay (launcher cfagent scheme): request fields forwarded, timeout clamped, status and body passed through.
import httpx  # noqa: E402


class FakeSdk:
    def __init__(self, status, body):
        self.reply = (status, body)
        self.calls = []

    async def _request(self, method, url, **kw):
        self.calls.append((method, url, kw))
        return httpx.Response(self.reply[0], json=self.reply[1])


S = {"X-CultForge-Loopback-Secret": "s3cret"}
relay = {"agent_id": "anode_A/b", "method": "POST", "path": "/v1/servers/s1/console", "query": "a=b", "body": {"line": "say hi"}, "body_b64": None, "accept": "json", "timeout_ms": 99999}
reply = {"status": 200, "headers": {"content-type": "application/json"}, "body": {"ok": True}, "body_b64": None, "relay": {"agent_ms": 4, "level": "operator"}}
client.app.state.sdk = fake = FakeSdk(200, reply)
r = c.post("/send/api/relay_agent_request", json=relay, headers=S)
assert r.status_code == 200 and r.json() == reply, r.text
method, url, kw = fake.calls[0]
assert method == "POST" and url.endswith("/v1/agents/anode_A%2Fb/relay"), url
assert kw["json"] == {"method": "POST", "path": "/v1/servers/s1/console", "query": "a=b", "body": {"line": "say hi"}, "body_b64": None, "accept": "json", "timeout_ms": 30000}, kw["json"]
for status in (401, 403, 404, 409, 413, 429, 502, 503, 504):
    client.app.state.sdk = FakeSdk(status, {"error": "e%d" % status, "message": "m"})
    r = c.post("/send/api/relay_agent_request", json=relay, headers=S)
    assert r.status_code == status and r.json() == {"error": "e%d" % status, "message": "m"}, (status, r.text)
assert c.post("/send/api/relay_agent_request", json={"method": "GET"}, headers=S).status_code == 400
assert client.status_for_path("/send/api/relay_agent_request", "POST") is None, "panel polling must not flood the status log"
# Writes always send a JSON body, even an empty one (POST /v1/agents/pairing for a personal node is {}).
import asyncio  # noqa: E402
from ctfgsdk.client import Client  # noqa: E402

sdk = object.__new__(Client)
sdk._Client__skel = {"api": {"pair": "/v1/agents/pairing", "nodes": "/v1/agents"}}
sdk.schema = {"api": {"/v1/agents/pairing": {"methods": {"post": {"id": "pair", "parameters": []}}},
                      "/v1/agents": {"methods": {"get": {"id": "nodes", "parameters": [{"name": "limit", "in": "query"}]}}}}}
seen = []


async def _req(method, url, **kw):
    seen.append((method, kw))
    return httpx.Response(200, json={"status": True})


sdk._request = _req
asyncio.run(sdk.dispatch("api", "pair"))
asyncio.run(sdk.dispatch("api", "nodes", limit=5))
assert seen[0] == ("POST", {"params": None, "json": {}}), seen[0]
assert seen[1] == ("GET", {"params": {"limit": 5}, "json": None}), seen[1]

# Start-up: /ping answers while the remote manifest is still loading; other routes wait for it.
import time  # noqa: E402


class SlowSdk:
    pass


async def _slow_create(*a, **kw):
    await asyncio.sleep(1.5)
    return SlowSdk()


real_create = client.cliX.Client.create
client.cliX.Client.create = _slow_create
try:
    t0 = time.monotonic()
    with TestClient(client.app) as booted:
        assert booted.get("/ping", headers=S).status_code == 200
        assert time.monotonic() - t0 < 1.0, "the helper must answer /ping before the SDK loads"
        h = booted.get("/health", headers=S).json()
        assert h["remote"] is True and time.monotonic() - t0 >= 1.4, h
finally:
    client.cliX.Client.create = real_create
# Uploads: a guild file goes on as multipart; a platform file needs a live step-up; junk archives stop here.
sent = []


class FakeHttp:
    async def post(self, url, **kw):
        sent.append((url, kw))
        return httpx.Response(200, json={"status": True, "data": {"id": "f1"}})


real_headers = client._api_auth_headers
client._api_auth_headers = lambda **kw: {"Authorization": "Bearer x", "Content-Type": "application/json"}
had_http = getattr(client.app.state, "http", None)
client.app.state.http = FakeHttp()
try:
    web = TestClient(client.app)
    q = {"guild_id": "g/1", "kind": "mods", "name": "Tweaks", "file_name": "..\\a.jar", "extra": "no"}
    assert web.post("/storage/upload", params=q, content=b"PK12", headers=S).status_code == 200
    url, kw = sent[0]
    assert url.endswith("/v1/guilds/g%2F1/storage"), url
    assert kw["data"] == {"kind": "mods", "name": "Tweaks"} and kw["files"]["file"][:2] == ("a.jar", b"PK12"), kw
    assert "Content-Type" not in kw["headers"]
    assert web.post("/storage/upload", params=q, content=b"nope", headers=S).status_code == 400
    assert web.post("/storage/upload", params={"kind": "mods", "file_name": "a.jar"}, content=b"PK", headers=S).status_code == 403
    assert len(sent) == 1
finally:
    client._api_auth_headers = real_headers
    client.app.state.http = had_http
print("ok: uploads + loopback gate + log redaction + agent relay + empty write bodies + fast start")

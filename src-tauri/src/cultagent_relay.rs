//! Remote CultAgent panels (relay spec 2026-12-14). The controller page frames a paired node's own
//! panel from the `cfagent` scheme (Windows: `http://cfagent.localhost/...`, elsewhere
//! `cfagent://localhost/...`). Every request the panel makes becomes
//! `POST /v1/agents/{id}/relay` through the helper (client.py `/send/api/relay_agent_request`),
//! signed in as the user; the reply goes back with its status and content type.
//!
//! The panel uses absolute paths (`/v1/...`, `/static/spa/...`, router basename `/panel`), so the
//! agent can't sit in the URL path. The scheme serves exactly one agent: the one the controller page
//! pinned with `cultagent_relay_open` (a node from the user's own node list). The entry URL carries
//! `cf_agent=<id>`, which must match the pin. Every response is no-store with a strict CSP, so a
//! panel can only talk to its own origin, i.e. its own agent's relay.

use base64::Engine;
use once_cell::sync::Lazy;
use serde::Serialize;
use serde_json::{json, Value};
use std::collections::HashMap;
use std::sync::Mutex;
use std::time::Duration;
use tauri::http::{header, Request, Response};
use tokio::sync::Semaphore;

pub const SCHEME: &str = "cfagent";
/// Helper command id (special-cased in client.py, so it works before the remote manifest has it).
const RELAY_COMMAND: &str = "relay_agent_request";
const MAX_BODY: usize = 1 << 20;
const MAX_PATH: usize = 1024;
const MAX_QUERY: usize = 4096;
const MAX_INFLIGHT: usize = 6;
const TIMEOUT_MS: u64 = 15_000;
const CACHE_ENTRY_MAX: usize = 4 << 20;
const CACHE_TOTAL_MAX: usize = 32 << 20;
const OWN_ORIGINS: [&str; 3] = ["http://cfagent.localhost", "https://cfagent.localhost", "cfagent://localhost"];

/// For every page served here: own origin only, no workers, no nested frames, framed only by the launcher.
macro_rules! csp {
    ($dev_ancestors:literal) => {
        concat!(
            "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; \
img-src 'self' data: blob: https:; font-src 'self' data:; connect-src 'self'; media-src 'self' data: blob:; \
worker-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'self'; form-action 'self'; \
frame-ancestors http://tauri.localhost https://tauri.localhost tauri://localhost",
            $dev_ancestors
        )
    };
}
#[cfg(not(debug_assertions))]
const CSP: &str = csp!("");
/// Dev builds (`npm run desktop`) load the launcher from Vite's dev server.
#[cfg(debug_assertions)]
const CSP: &str = csp!(" http://127.0.0.1:8892 http://localhost:8892");

static ACTIVE: Lazy<Mutex<Option<String>>> = Lazy::new(|| Mutex::new(None));
static SLOTS: Lazy<Semaphore> = Lazy::new(|| Semaphore::new(MAX_INFLIGHT));
static HTTP: Lazy<reqwest::Client> = Lazy::new(|| {
    reqwest::Client::builder()
        .no_proxy()
        .timeout(Duration::from_secs(45))
        .build()
        .unwrap_or_default()
});

#[derive(Clone)]
struct Cached {
    content_type: String,
    etag: Option<String>,
    body: Vec<u8>,
}

#[derive(Default)]
struct Cache {
    files: HashMap<(String, String), Cached>,
    bytes: usize,
}

/// Static panel files by agent + path (+ the ETag the agent sent). Vite names them by hash.
static CACHE: Lazy<Mutex<Cache>> = Lazy::new(|| Mutex::new(Cache::default()));

/// Node ids are `anode_<token_urlsafe>`; nothing else may reach the relay URL.
pub fn valid_agent_id(id: &str) -> bool {
    (4..=64).contains(&id.len()) && id.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-')
}

/// Paths the relay accepts: the panel's API, its pages and its static files. No traversal, no
/// encoded separators, no host or scheme.
pub fn valid_path(path: &str) -> bool {
    if path.len() > MAX_PATH || !path.starts_with('/') || path.contains("//") || path.contains('\\') {
        return false;
    }
    if path.bytes().any(|b| b < 0x20 || b == 0x7f) {
        return false;
    }
    let lower = path.to_ascii_lowercase();
    if ["%2e", "%2f", "%5c", "%00"].iter().any(|p| lower.contains(p)) {
        return false;
    }
    if path.split('/').any(|seg| seg == ".." || seg == ".") {
        return false;
    }
    path.starts_with("/v1/")
        || path == "/panel"
        || path.starts_with("/panel/")
        || path.starts_with("/static/spa/")
        || path.starts_with("/static/img/") // the panel logo + favicon
        || path.starts_with("/assets/")
}

fn is_static(path: &str) -> bool {
    path.starts_with("/static/") || path.starts_with("/assets/")
}

/// A refusal made here or by the relay, shown as an in-frame page or JSON.
#[derive(Debug, PartialEq)]
pub struct Refusal {
    pub status: u16,
    pub code: String,
    pub message: String,
}

fn refuse(status: u16, code: &str, message: &str) -> Refusal {
    Refusal { status, code: code.into(), message: message.into() }
}

/// Split off `cf_agent` (the launcher's check value) from the query the agent gets.
pub fn split_query(query: &str) -> (Option<String>, String) {
    let mut agent = None;
    let rest: Vec<&str> = query
        .split('&')
        .filter(|p| {
            if let Some(v) = p.strip_prefix("cf_agent=") {
                agent = Some(v.to_string());
                false
            } else {
                !p.is_empty()
            }
        })
        .collect();
    (agent, rest.join("&"))
}

/// Webview request -> relay request JSON (spec hop 2, without `agent_id`).
pub fn map_request(method: &str, path: &str, query: &str, content_type: Option<&str>, body: &[u8]) -> Result<Value, Refusal> {
    let method = method.to_ascii_uppercase();
    if !["GET", "POST", "PUT", "PATCH", "DELETE"].contains(&method.as_str()) {
        return Err(refuse(405, "method", "That request method isn't relayed."));
    }
    if !valid_path(path) {
        return Err(refuse(404, "bad_path", "The controller asked for a path the relay doesn't serve."));
    }
    if query.len() > MAX_QUERY {
        return Err(refuse(414, "too_large", "That request's query is too long for the relay."));
    }
    if body.len() > MAX_BODY {
        return Err(refuse(413, "too_large", "Requests through the relay are limited to 1 MiB."));
    }
    let (json_body, b64) = if body.is_empty() {
        (Value::Null, Value::Null)
    } else if content_type.is_some_and(|c| c.to_ascii_lowercase().contains("json")) {
        match serde_json::from_slice::<Value>(body) {
            Ok(v) => (v, Value::Null),
            Err(_) => (Value::Null, json!(base64::engine::general_purpose::STANDARD.encode(body))),
        }
    } else {
        (Value::Null, json!(base64::engine::general_purpose::STANDARD.encode(body)))
    };
    Ok(json!({
        "method": method,
        "path": path,
        "query": query,
        "body": json_body,
        "body_b64": b64,
        "accept": if path.starts_with("/v1/") { "json" } else { "bytes" },
        "timeout_ms": TIMEOUT_MS,
    }))
}

/// The agent's reply, ready to hand to the webview.
#[derive(Debug)]
pub struct AgentReply {
    pub status: u16,
    pub content_type: String,
    pub etag: Option<String>,
    pub cache_control: Option<String>,
    pub body: Vec<u8>,
    pub level: Option<String>,
}

fn header_of(headers: &Value, name: &str) -> Option<String> {
    headers
        .as_object()?
        .iter()
        .find(|(k, _)| k.eq_ignore_ascii_case(name))
        .and_then(|(_, v)| v.as_str())
        .map(str::to_owned)
}

/// Helper reply (status + JSON) -> agent reply, or the relay's own error (spec hop 2 errors).
pub fn map_response(helper_status: u16, v: &Value) -> Result<AgentReply, Refusal> {
    let agent_status = v.get("status").and_then(Value::as_u64).filter(|s| (100..=599).contains(s));
    if helper_status != 200 || agent_status.is_none() {
        let text = |k: &str| v.get(k).and_then(Value::as_str).map(str::to_owned);
        let status = if helper_status == 200 { 502 } else { helper_status };
        let code = text("error").unwrap_or_else(|| "relay_error".into());
        let message = text("message").or_else(|| text("detail")).unwrap_or_default();
        return Err(Refusal { status, code, message });
    }
    let headers = v.get("headers").cloned().unwrap_or(Value::Null);
    let (body, json_body) = match (v.get("body_b64").and_then(Value::as_str), v.get("body")) {
        (Some(b64), _) => match base64::engine::general_purpose::STANDARD.decode(b64) {
            Ok(b) => (b, false),
            Err(_) => return Err(refuse(502, "bad_reply", "The node's reply couldn't be decoded.")),
        },
        (None, Some(b)) if !b.is_null() => (serde_json::to_vec(b).unwrap_or_default(), true),
        _ => (Vec::new(), false),
    };
    let fallback = if json_body { "application/json" } else { "application/octet-stream" };
    Ok(AgentReply {
        status: agent_status.unwrap_or(502) as u16,
        content_type: header_of(&headers, "content-type").unwrap_or_else(|| fallback.into()),
        etag: header_of(&headers, "etag"),
        cache_control: header_of(&headers, "cache-control"),
        body,
        level: v.pointer("/relay/level").and_then(Value::as_str).map(str::to_owned),
    })
}

/// Title and advice for a refusal, shared by the in-frame page and the launcher's own states.
pub fn explain(r: &Refusal) -> (&'static str, String) {
    let (title, advice) = match (r.status, r.code.as_str()) {
        (_, "not_open") => ("Open this controller from the launcher", "Go to Servers → Nodes and choose Open controller on the node."),
        (_, "stale") => ("This controller belongs to another node", "Reload the controller from the launcher."),
        (_, "helper") => ("The CultForge helper isn't responding", "Restart the launcher, then try again."),
        (_, "remote_unavailable") => ("CultForge's servers can't be reached", "Check your connection, then reload."),
        (_, "old_agent") => ("This node's CultAgent is too old", "Update cf-agent on that PC to use the full controller remotely. Quick actions on the Nodes page still work."),
        (401, _) => ("You're signed out", "Sign in to CultForge again, then reload."),
        (403, _) => ("No access to this node", "Your account can't control this node. Ask its owner or your guild for access."),
        (404, "bad_path") => ("Not available remotely", "The controller asked for something the relay doesn't serve."),
        // An API without the relay route answers a bare 404 (no relay error code).
        (404, "relay_error") => ("Remote controller not available yet", "CultForge's servers don't relay to nodes yet. Quick actions on the Nodes page still work."),
        (404, _) => ("Unknown node", "CultForge doesn't know this node any more. It may have been removed or paired again."),
        (409, _) => ("Remote control is off on this node", "Turn it on in the node's Advanced settings (the CultAgent panel on that PC), then reload."),
        (413, _) | (414, _) => ("Too large for the relay", "Requests are limited to 1 MiB and replies to 8 MiB. Large files download in parts."),
        (429, _) => ("Too many requests", "This node is getting a lot of requests right now. Wait a moment, then reload."),
        (502, _) => ("The node answered badly", "Its reply couldn't be relayed. Updating cf-agent on that PC usually fixes this."),
        (503, _) => ("The node is offline", "It isn't connected to CultForge right now. The controller works again once it's back."),
        (504, _) => ("The node didn't answer in time", "It may be busy, on a slow connection, or running a CultAgent older than the remote controller (update cf-agent there). Reload to try again."),
        _ => ("The controller couldn't load this", "Reload to try again."),
    };
    let detail = if r.message.is_empty() || matches!(r.code.as_str(), "not_open" | "stale" | "helper") { String::new() } else { format!(" ({})", r.message) };
    (title, format!("{advice}{detail}"))
}

fn esc(s: &str) -> String {
    s.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;").replace('"', "&quot;")
}

fn build(status: u16, content_type: &str, etag: Option<&str>, body: Vec<u8>) -> Response<Vec<u8>> {
    let mut b = Response::builder()
        .status(status)
        .header(header::CONTENT_TYPE, content_type)
        .header("Content-Security-Policy", CSP)
        .header("X-Content-Type-Options", "nosniff")
        .header("Referrer-Policy", "no-referrer")
        .header("Cross-Origin-Resource-Policy", "same-origin")
        // The webview must not cache across agents (one origin for all); the per-agent cache is ours.
        .header(header::CACHE_CONTROL, "no-store");
    if let Some(e) = etag {
        b = b.header(header::ETAG, e);
    }
    b.body(body).unwrap_or_else(|_| {
        let mut r = Response::new(b"bad reply header".to_vec());
        *r.status_mut() = tauri::http::StatusCode::BAD_GATEWAY;
        r
    })
}

fn refusal_response(r: &Refusal, html: bool) -> Response<Vec<u8>> {
    let (title, message) = explain(r);
    if !html {
        let body = json!({ "error": r.code, "message": format!("{title}. {message}") });
        return build(r.status, "application/json", None, body.to_string().into_bytes());
    }
    let page = format!(
        "<!doctype html><html><head><meta charset=\"utf-8\"><title>{t}</title><style>\
html,body{{margin:0;height:100%;background:#000;color:#e8e8e8;font:14px/1.5 system-ui,sans-serif}}\
main{{max-width:520px;margin:0 auto;padding:72px 24px}}h1{{font-size:17px;margin:0 0 8px}}\
p{{color:#a0a0a0;margin:0 0 14px}}code{{color:#707070;font-size:12px}}</style></head>\
<body><main><h1>{t}</h1><p>{m}</p><code>{s} · {c}</code></main></body></html>",
        t = esc(title),
        m = esc(&message),
        s = r.status,
        c = esc(&r.code)
    );
    build(r.status, "text/html; charset=utf-8", None, page.into_bytes())
}

/// One relay call through the helper.
async fn relay(agent: &str, mut req: Value) -> Result<AgentReply, Refusal> {
    let port = *crate::PORT.lock().unwrap();
    let secret = crate::LOOPBACK_SECRET.lock().unwrap().clone();
    req["agent_id"] = json!(agent);
    let res = HTTP
        .post(format!("http://127.0.0.1:{port}/send/api/{RELAY_COMMAND}"))
        .header("X-CultForge-Loopback-Secret", secret)
        .json(&req)
        .send()
        .await
        .map_err(|_| refuse(502, "helper", ""))?;
    let status = res.status().as_u16();
    let v: Value = res.json().await.unwrap_or(Value::Null);
    map_response(status, &v)
}

fn wants_html<B>(req: &Request<B>) -> bool {
    let h = |n: &str| req.headers().get(n).and_then(|v| v.to_str().ok()).unwrap_or("").to_ascii_lowercase();
    matches!(h("sec-fetch-dest").as_str(), "document" | "iframe") || h("accept").contains("text/html")
}

async fn serve(req: Request<Vec<u8>>) -> Response<Vec<u8>> {
    let html = wants_html(&req);
    let deny = |r: Refusal| refusal_response(&r, html);
    // Only the panel's own origin may call it (fetches and form posts carry Origin).
    if let Some(origin) = req.headers().get(header::ORIGIN).and_then(|v| v.to_str().ok()) {
        if !OWN_ORIGINS.contains(&origin) {
            return deny(refuse(403, "cross_origin", "Only the controller itself may call this."));
        }
    }
    if req.headers().contains_key("service-worker") {
        return deny(refuse(403, "worker", "Service workers aren't allowed in the controller."));
    }
    let Some(agent) = ACTIVE.lock().unwrap().clone() else {
        return deny(refuse(403, "not_open", ""));
    };
    let (check, query) = split_query(req.uri().query().unwrap_or(""));
    if check.is_some_and(|c| c != agent) {
        return deny(refuse(409, "stale", ""));
    }
    let path = req.uri().path().to_string();
    let method = req.method().as_str().to_string();
    let ct = req.headers().get(header::CONTENT_TYPE).and_then(|v| v.to_str().ok()).map(str::to_owned);
    let mapped = match map_request(&method, &path, &query, ct.as_deref(), req.body()) {
        Ok(v) => v,
        Err(r) => return deny(r),
    };
    let key = (agent.clone(), format!("{path}?{query}"));
    let cacheable = method == "GET" && is_static(&path);
    if cacheable {
        if let Some(c) = CACHE.lock().unwrap().files.get(&key).cloned() {
            return build(200, &c.content_type, c.etag.as_deref(), c.body);
        }
    }
    let Ok(_slot) = tokio::time::timeout(Duration::from_secs(20), SLOTS.acquire()).await else {
        return deny(refuse(429, "busy", "Too many controller requests at once."));
    };
    match relay(&agent, mapped).await {
        Ok(r) => {
            let no_store = r.cache_control.as_deref().is_some_and(|c| c.contains("no-store"));
            if cacheable && r.status == 200 && !no_store && r.body.len() <= CACHE_ENTRY_MAX {
                let mut cache = CACHE.lock().unwrap();
                if cache.bytes + r.body.len() > CACHE_TOTAL_MAX {
                    *cache = Cache::default();
                }
                cache.bytes += r.body.len();
                cache.files.insert(key, Cached { content_type: r.content_type.clone(), etag: r.etag.clone(), body: r.body.clone() });
            }
            build(r.status, &r.content_type, r.etag.as_deref(), r.body)
        }
        Err(r) => deny(r),
    }
}

/// Scheme entry point (registered in lib.rs). Only the main window's webview is served.
pub fn handle(label: &str, req: Request<Vec<u8>>, responder: tauri::UriSchemeResponder) {
    if label != "main" {
        responder.respond(refusal_response(&refuse(403, "not_open", ""), true));
        return;
    }
    tauri::async_runtime::spawn(async move { responder.respond(serve(req).await) });
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RelayOpen {
    ok: bool,
    status: u16,
    error: Option<String>,
    title: Option<String>,
    message: Option<String>,
    level: Option<String>,
}

/// Pin the agent the controller page shows (a node from the user's list), then check it:
/// `GET /v1/remote/policy` gives the actor level, or the reason the panel can't open.
/// `fresh` (Reload) drops its cached panel files first.
#[tauri::command]
pub async fn cultagent_relay_open(agent_id: String, fresh: bool) -> Result<RelayOpen, String> {
    if !valid_agent_id(&agent_id) {
        return Err("Not a node id".into());
    }
    *ACTIVE.lock().unwrap() = Some(agent_id.clone());
    if fresh {
        let mut cache = CACHE.lock().unwrap();
        cache.files.retain(|(a, _), _| a != &agent_id);
        cache.bytes = cache.files.values().map(|c| c.body.len()).sum();
    }
    let req = map_request("GET", "/v1/remote/policy", "", None, &[]).map_err(|r| r.message)?;
    let outcome = match relay(&agent_id, req).await {
        Ok(r) if r.status == 200 => {
            let body: Value = serde_json::from_slice(&r.body).unwrap_or(Value::Null);
            let level = r.level.or_else(|| body.get("level").and_then(Value::as_str).map(str::to_owned));
            return Ok(RelayOpen { ok: true, status: 200, error: None, title: None, message: None, level });
        }
        // The relay works but the agent has no policy route: a version before the remote panel.
        Ok(r) if r.status == 404 || r.status == 405 => refuse(r.status, "old_agent", ""),
        Ok(r) => refuse(r.status, "agent_error", ""),
        Err(r) => r,
    };
    let (title, message) = explain(&outcome);
    Ok(RelayOpen { ok: false, status: outcome.status, error: Some(outcome.code), title: Some(title.into()), message: Some(message), level: None })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn agent_ids() {
        assert!(valid_agent_id("anode_Ab3-x_9QzLmNoPqRsTuVw"));
        for bad in ["", "abc", "anode/x", "anode..x", "a node", "anode%2f", "anode_é", &"a".repeat(65)] {
            assert!(!valid_agent_id(bad), "{bad}");
        }
    }

    #[test]
    fn paths() {
        for ok in ["/v1/status", "/v1/servers/s1/console", "/panel", "/panel/dashboard", "/static/spa/assets/index-abc.js", "/static/img/logo-disc.png", "/assets/x.css"] {
            assert!(valid_path(ok), "{ok}");
        }
        for bad in [
            "", "v1/status", "/", "/health", "/ws/servers/x/console", "/v1", "/panelx", "/static/other.js",
            "/v1/../health", "/v1/./x", "/v1/%2e%2e/health", "/v1/a%2Fb", "/v1/a%5cb", "/v1//x", "/v1\\x",
            "//evil.example/v1/x", "/v1/x\n", "/v1/%00",
        ] {
            assert!(!valid_path(bad), "{bad:?}");
        }
        assert!(!valid_path(&format!("/v1/{}", "a".repeat(MAX_PATH))));
    }

    #[test]
    fn query_check_value_is_split_off() {
        assert_eq!(split_query("embed=1&cf_agent=anode_x&theme=dark"), (Some("anode_x".into()), "embed=1&theme=dark".into()));
        assert_eq!(split_query("limit=5"), (None, "limit=5".into()));
        assert_eq!(split_query(""), (None, String::new()));
    }

    #[test]
    fn maps_requests() {
        let v = map_request("post", "/v1/servers/s1/console", "a=b", Some("application/json"), br#"{"line":"say hi"}"#).unwrap();
        assert_eq!(v["method"], "POST");
        assert_eq!(v["path"], "/v1/servers/s1/console");
        assert_eq!(v["query"], "a=b");
        assert_eq!(v["body"]["line"], "say hi");
        assert!(v["body_b64"].is_null());
        assert_eq!(v["accept"], "json");
        assert_eq!(v["timeout_ms"], TIMEOUT_MS);

        let v = map_request("GET", "/static/spa/assets/a.js", "", None, &[]).unwrap();
        assert_eq!(v["accept"], "bytes");
        assert!(v["body"].is_null() && v["body_b64"].is_null());

        let v = map_request("PUT", "/v1/servers/s1/files/content", "", Some("application/octet-stream"), b"\x00\x01").unwrap();
        assert_eq!(v["body_b64"], "AAE=");

        assert_eq!(map_request("HEAD", "/v1/status", "", None, &[]).unwrap_err().status, 405);
        assert_eq!(map_request("GET", "/v1/../health", "", None, &[]).unwrap_err().code, "bad_path");
        assert_eq!(map_request("POST", "/v1/x", "", None, &vec![0; MAX_BODY + 1]).unwrap_err().status, 413);
        assert_eq!(map_request("GET", "/v1/x", &"q".repeat(MAX_QUERY + 1), None, &[]).unwrap_err().status, 414);
    }

    #[test]
    fn old_api_404_is_not_unknown_node() {
        let old_api = map_response(404, &json!({ "detail": "Not Found" })).unwrap_err();
        assert_eq!((old_api.status, old_api.code.as_str()), (404, "relay_error"));
        assert_eq!(explain(&old_api).0, "Remote controller not available yet");
        let gone = map_response(404, &json!({ "error": "unknown_agent", "message": "x" })).unwrap_err();
        assert_eq!(explain(&gone).0, "Unknown node");
    }

    #[test]
    fn maps_responses() {
        let ok = json!({ "status": 201, "headers": { "Content-Type": "application/json", "ETag": "\"e1\"" }, "body": { "ok": true }, "body_b64": null, "relay": { "agent_ms": 3, "level": "operator" } });
        let r = map_response(200, &ok).unwrap();
        assert_eq!((r.status, r.content_type.as_str(), r.etag.as_deref(), r.level.as_deref()), (201, "application/json", Some("\"e1\""), Some("operator")));
        assert_eq!(r.body, br#"{"ok":true}"#);

        let bytes = map_response(200, &json!({ "status": 200, "headers": { "content-type": "text/javascript" }, "body_b64": "aGk=" })).unwrap();
        assert_eq!((bytes.body.as_slice(), bytes.content_type.as_str()), (&b"hi"[..], "text/javascript"));

        // Agent route errors pass through as the agent's status.
        assert_eq!(map_response(200, &json!({ "status": 404, "body": { "error": "not found" } })).unwrap().status, 404);

        // Relay errors keep the relay status and code.
        for s in [401u16, 403, 404, 409, 413, 429, 502, 503, 504] {
            let e = map_response(s, &json!({ "error": "x", "message": "m" })).unwrap_err();
            assert_eq!((e.status, e.code.as_str(), e.message.as_str()), (s, "x", "m"));
        }
        assert_eq!(map_response(503, &json!({ "detail": "offline" })).unwrap_err().message, "offline");
        // A 200 without an agent status, or broken base64, is a bad reply.
        assert_eq!(map_response(200, &json!({ "ok": true })).unwrap_err().status, 502);
        assert_eq!(map_response(200, &json!({ "status": 200, "body_b64": "!!" })).unwrap_err().code, "bad_reply");
    }

    /// The real handler against a stub helper that answers with the spec's relay JSON.
    #[tokio::test]
    async fn serves_through_a_stub_relay() {
        use std::sync::Arc;
        use tokio::io::{AsyncReadExt, AsyncWriteExt};

        let seen: Arc<Mutex<Vec<(String, Value)>>> = Arc::default();
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let port = listener.local_addr().unwrap().port();
        let log = seen.clone();
        tokio::spawn(async move {
            loop {
                let Ok((mut sock, _)) = listener.accept().await else { return };
                let mut buf = Vec::new();
                let mut chunk = [0u8; 8192];
                let (head, body) = loop {
                    let n = sock.read(&mut chunk).await.unwrap();
                    buf.extend_from_slice(&chunk[..n]);
                    if let Some(i) = buf.windows(4).position(|w| w == b"\r\n\r\n") {
                        let head = String::from_utf8_lossy(&buf[..i]).to_string();
                        let len: usize = head.lines().find_map(|l| l.to_ascii_lowercase().strip_prefix("content-length:").map(|v| v.trim().parse().unwrap())).unwrap_or(0);
                        while buf.len() < i + 4 + len {
                            let n = sock.read(&mut chunk).await.unwrap();
                            buf.extend_from_slice(&chunk[..n]);
                        }
                        break (head, buf[i + 4..i + 4 + len].to_vec());
                    }
                };
                let req: Value = serde_json::from_slice(&body).unwrap();
                log.lock().unwrap().push((head, req.clone()));
                let (status, reply) = match req["path"].as_str().unwrap() {
                    "/v1/remote/policy" => (200, json!({ "status": 200, "headers": { "content-type": "application/json" }, "body": { "level": "operator", "routes": [] }, "relay": { "agent_ms": 2, "level": "operator" } })),
                    "/v1/off" => (409, json!({ "error": "remote_off", "message": "Remote control is turned off" })),
                    "/static/spa/assets/a.js" => (200, json!({ "status": 200, "headers": { "content-type": "text/javascript", "etag": "\"a1\"" }, "body_b64": "Y29uc29sZS5sb2coMSk=" })),
                    _ => (200, json!({ "status": 200, "headers": {}, "body": { "query": req["query"] } })),
                };
                let text = reply.to_string();
                let out = format!("HTTP/1.1 {status} X\r\ncontent-type: application/json\r\ncontent-length: {}\r\nconnection: close\r\n\r\n{text}", text.len());
                let _ = sock.write_all(out.as_bytes()).await;
            }
        });
        *crate::PORT.lock().unwrap() = port;
        *crate::LOOPBACK_SECRET.lock().unwrap() = "sekrit".into();
        let get = |uri: &str| Request::builder().uri(uri).body(Vec::new()).unwrap();
        let hits = |path: &str| seen.lock().unwrap().iter().filter(|(_, r)| r["path"] == path).count();

        // Nothing pinned yet: refused without a relay call.
        assert_eq!(serve(get("cfagent://localhost/v1/status")).await.status(), 403);
        assert!(cultagent_relay_open("bad/id".into(), false).await.is_err());

        let open = cultagent_relay_open("anode_test1".into(), false).await.unwrap();
        assert!(open.ok && open.level.as_deref() == Some("operator"));
        let (head, req) = seen.lock().unwrap()[0].clone();
        assert!(head.starts_with("POST /send/api/relay_agent_request ") && head.to_ascii_lowercase().contains("x-cultforge-loopback-secret: sekrit"), "{head}");
        assert_eq!((req["agent_id"].as_str(), req["method"].as_str(), req["accept"].as_str()), (Some("anode_test1"), Some("GET"), Some("json")));

        // The check value is stripped; the rest of the query reaches the agent.
        let r = serve(get("http://cfagent.localhost/v1/status?cf_agent=anode_test1&limit=5")).await;
        assert_eq!(r.status(), 200);
        assert_eq!(serde_json::from_slice::<Value>(r.body()).unwrap()["query"], "limit=5");
        assert_eq!(r.headers()["cache-control"], "no-store");
        assert!(r.headers()["content-security-policy"].to_str().unwrap().contains("connect-src 'self'"));

        // Static files: relayed once, then served from the per-agent cache with their ETag.
        for _ in 0..2 {
            let r = serve(get("cfagent://localhost/static/spa/assets/a.js")).await;
            assert_eq!((r.status().as_u16(), r.body().as_slice()), (200, &b"console.log(1)"[..]));
            assert_eq!(r.headers()["etag"], "\"a1\"");
        }
        assert_eq!(hits("/static/spa/assets/a.js"), 1);
        // Reload (fresh) drops the cache.
        cultagent_relay_open("anode_test1".into(), true).await.unwrap();
        serve(get("cfagent://localhost/static/spa/assets/a.js")).await;
        assert_eq!(hits("/static/spa/assets/a.js"), 2);

        // Relay errors: a page for the frame, JSON for the panel's fetches.
        let page = Request::builder().uri("cfagent://localhost/v1/off").header("sec-fetch-dest", "iframe").body(Vec::new()).unwrap();
        let r = serve(page).await;
        assert_eq!(r.status(), 409);
        assert!(String::from_utf8_lossy(r.body()).contains("Remote control is off on this node"));
        let r = serve(get("cfagent://localhost/v1/off")).await;
        assert_eq!(serde_json::from_slice::<Value>(r.body()).unwrap()["error"], "remote_off");

        // Refused here, never relayed.
        let before = seen.lock().unwrap().len();
        assert_eq!(serve(get("cfagent://localhost/panel/dashboard?cf_agent=anode_other")).await.status(), 409);
        assert_eq!(serve(get("cfagent://localhost/health")).await.status(), 404);
        assert_eq!(serve(get("cfagent://localhost/v1/%2e%2e/health")).await.status(), 404);
        let foreign = Request::builder().method("POST").uri("cfagent://localhost/v1/command").header("origin", "http://tauri.localhost").body(b"{}".to_vec()).unwrap();
        assert_eq!(serve(foreign).await.status(), 403);
        let own = Request::builder().method("POST").uri("cfagent://localhost/v1/command").header("origin", "http://cfagent.localhost").header("content-type", "application/json").body(br#"{"a":1}"#.to_vec()).unwrap();
        assert_eq!(serve(own).await.status(), 200);
        let big = Request::builder().method("POST").uri("cfagent://localhost/v1/command").body(vec![b'x'; MAX_BODY + 1]).unwrap();
        assert_eq!(serve(big).await.status(), 413);
        assert_eq!(seen.lock().unwrap().len(), before + 1, "only the same-origin POST was relayed");
        assert_eq!(seen.lock().unwrap().last().unwrap().1["body"]["a"], 1);
    }

    #[test]
    fn explains_relay_errors() {
        assert!(explain(&refuse(409, "remote_off", "")).0.contains("Remote control is off"));
        assert!(explain(&refuse(409, "remote_off", "")).1.contains("Advanced settings"));
        assert_eq!(explain(&refuse(503, "offline", "")).0, "The node is offline");
        let page = refusal_response(&refuse(403, "forbidden", "<script>"), true);
        let text = String::from_utf8(page.body().clone()).unwrap();
        assert!(text.contains("&lt;script&gt;") && !text.contains("<script>"));
        assert_eq!(page.status(), 403);
        assert!(page.headers().get("content-security-policy").is_some());
    }
}

//! This PC's CultAgent (`cf-agent`): read its config for the panel port and
//! check the loopback panel. Done here, not in the webview, because the panel's
//! LocalOriginGuard refuses requests carrying a foreign `Origin` header.

use serde::Serialize;
use std::path::PathBuf;
use std::time::Duration;

/// `LocalSection.bind_port` in cultagent/settings.py.
const DEFAULT_PORT: u16 = 8720;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LocalAgentProbe {
    installed: bool,
    running: bool,
    port: u16,
    version: Option<String>,
    config_path: Option<String>,
    error: Option<String>,
}

fn env_dir(key: &str) -> Option<PathBuf> {
    std::env::var_os(key).filter(|v| !v.is_empty()).map(PathBuf::from)
}

/// platformdirs `user_config_dir("CultAgent", "CultForge")` and `user_data_dir(...)`.
fn agent_dirs() -> Vec<PathBuf> {
    let mut out = Vec::new();
    #[cfg(windows)]
    if let Some(d) = env_dir("LOCALAPPDATA") {
        out.push(d.join("CultForge").join("CultAgent"));
    }
    #[cfg(target_os = "macos")]
    if let Some(h) = env_dir("HOME") {
        out.push(h.join("Library").join("Application Support").join("CultAgent"));
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    if let Some(h) = env_dir("HOME") {
        out.push(env_dir("XDG_CONFIG_HOME").unwrap_or_else(|| h.join(".config")).join("CultAgent"));
        out.push(env_dir("XDG_DATA_HOME").unwrap_or_else(|| h.join(".local").join("share")).join("CultAgent"));
    }
    out
}

fn config_candidates() -> Vec<PathBuf> {
    let mut out: Vec<PathBuf> = env_dir("CULTAGENT_CONFIG").into_iter().collect();
    out.extend(agent_dirs().into_iter().map(|d| d.join("config.yaml")));
    out
}

/// `local.bind_port` from config.yaml.
/// shortcut: a line scan, not a YAML parser (block style only); add serde_yaml if flow maps ever show up.
fn bind_port(yaml: &str) -> Option<u16> {
    let mut in_local = false;
    for line in yaml.lines() {
        let l = line.split('#').next().unwrap_or("");
        if l.trim().is_empty() {
            continue;
        }
        if !l.starts_with([' ', '\t']) {
            in_local = l.trim_end() == "local:";
            continue;
        }
        if in_local {
            if let Some(v) = l.trim().strip_prefix("bind_port:") {
                return v.trim().trim_matches(['"', '\'']).parse().ok();
            }
        }
    }
    None
}

#[tauri::command]
pub async fn cultagent_local_probe() -> LocalAgentProbe {
    let config = config_candidates()
        .into_iter()
        .find_map(|p| std::fs::read_to_string(&p).ok().map(|t| (p, t)));
    let port = config.as_ref().and_then(|(_, t)| bind_port(t)).unwrap_or(DEFAULT_PORT);
    let installed = config.is_some() || agent_dirs().iter().any(|d| d.join("identity.json").is_file());
    let mut out = LocalAgentProbe {
        installed,
        running: false,
        port,
        version: None,
        config_path: config.map(|(p, _)| p.display().to_string()),
        error: None,
    };
    let client = match reqwest::Client::builder()
        .timeout(Duration::from_millis(1500))
        .no_proxy()
        .build()
    {
        Ok(c) => c,
        Err(e) => {
            out.error = Some(e.to_string());
            return out;
        }
    };
    let base = format!("http://127.0.0.1:{port}");
    let health = match client.get(format!("{base}/health")).send().await {
        Ok(r) if r.status().is_success() => r.json::<serde_json::Value>().await.unwrap_or_default(),
        Ok(r) => {
            out.error = Some(format!("Port {port} answered {} instead of CultAgent", r.status()));
            return out;
        }
        Err(_) => return out, // nothing listening: not running
    };
    if health.get("service").and_then(|v| v.as_str()) != Some("cultagent-local") {
        out.error = Some(format!("Another program is using port {port}"));
        return out;
    }
    out.running = true;
    out.installed = true;
    if let Ok(r) = client.get(format!("{base}/v1/status")).send().await {
        if let Ok(v) = r.json::<serde_json::Value>().await {
            out.version = v.get("version").and_then(|x| x.as_str()).map(str::to_owned);
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::bind_port;

    #[test]
    fn reads_local_bind_port() {
        let yaml = "agent:\n  data_dir: ''\nplayit:\n  bind_port: 1\nlocal:\n  bind_host: 127.0.0.1\n  bind_port: 8791 # panel\nservers:\n  root_dir: ''\n";
        assert_eq!(bind_port(yaml), Some(8791));
        assert_eq!(bind_port("local:\n  auto_start_servers: true\n"), None);
        assert_eq!(bind_port("local:\n  bind_port: \"9000\"\n"), Some(9000));
    }
}

//! Native OS toast notifications (Windows).
//!
//! Toasts were silent or missing: they were sent as `CultForge.Launcher`, an app id Windows
//! doesn't know (the installer's Start menu shortcut and the process use `com.cultforge.app`),
//! and a toast's own sound can only be a Windows system sound. Now the toast uses the app's real
//! id (registered under HKCU when no shortcut did it) and stays silent: the launcher plays its own
//! chime for every notification, so there's exactly one sound.

/// The AUMID the process sets (windows_game.rs) and the installer puts on the shortcut.
pub const APP_ID: &str = "com.cultforge.app";

use serde::Deserialize;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OsToastArgs {
    pub title: String,
    pub body: String,
    /// Stable id used as the Windows toast tag (dedupe / replace).
    pub tag: String,
}

#[cfg_attr(not(target_os = "windows"), allow(dead_code))]
fn escape_xml(s: &str) -> String {
    s.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
        .replace('\'', "&apos;")
}

#[cfg_attr(not(target_os = "windows"), allow(dead_code))]
/// Toast content (title and body already XML-escaped). Silent: the launcher plays its own chime.
fn toast_xml(title: &str, body: &str) -> String {
    format!(
        "<toast>\n  <visual>\n    <binding template=\"ToastGeneric\">\n      <text>{title}</text>\n      <text>{body}</text>\n    </binding>\n  </visual>\n  <audio silent=\"true\"/>\n</toast>"
    )
}

/// Show a Windows toast. No-op on non-Windows. Click handling is done in-app via
/// notification drawer / deep links; the toast is informational.
#[tauri::command(async)]
pub fn show_os_notification(args: OsToastArgs) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        let title = escape_xml(args.title.trim());
        let body = escape_xml(args.body.trim());
        let tag = escape_xml(
            args.tag
                .chars()
                .filter(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_')
                .take(64)
                .collect::<String>()
                .as_str(),
        );
        if title.is_empty() {
            return Ok(());
        }
        // Single-quoted here-string: PowerShell must not expand `$(...)` from a message body.
        // escape_xml turns ' into &apos;, so the text can't close it early.
        let xml = toast_xml(&title, &body);
        // WinRT toast via PowerShell — no extra Rust crate required.
        let script = format!(
            r#"
$ErrorActionPreference = 'Stop'
$key = 'HKCU:\Software\Classes\AppUserModelId\{app_id}'
if (-not (Test-Path $key)) {{ New-Item -Path $key -Force | Out-Null; Set-ItemProperty -Path $key -Name DisplayName -Value 'CultForge' }}
[Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] | Out-Null
[Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime] | Out-Null
$xml = @'
{xml}
'@
$doc = New-Object Windows.Data.Xml.Dom.XmlDocument
$doc.LoadXml($xml)
$toast = [Windows.UI.Notifications.ToastNotification]::new($doc)
$toast.Tag = '{tag}'
$toast.Group = 'CultForge'
$notifier = [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier('{app_id}')
$notifier.Show($toast)
"#,
            xml = xml,
            tag = tag,
            app_id = APP_ID
        );
        let mut cmd = std::process::Command::new("powershell");
        cmd.args(["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", &script])
            .stdout(std::process::Stdio::null())
            .stderr(std::process::Stdio::null());
        crate::win_proc::apply_no_window(&mut cmd);
        let status = cmd
            .status()
            .map_err(|e| format!("Toast spawn failed: {e}"))?;
        if !status.success() {
            return Err("Windows toast failed".into());
        }
        Ok(())
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = args;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn toast_is_silent_and_escaped() {
        let xml = toast_xml(&escape_xml("Iron & Steam 1.2"), &escape_xml("<b>hi</b>"));
        assert!(xml.contains("<audio silent=\"true\"/>"));
        assert!(xml.contains("Iron &amp; Steam 1.2"));
        assert!(!xml.contains("<b>"));
        assert!(!toast_xml(&escape_xml("x'@"), "").contains("'@"), "can't end the here-string");
        assert_eq!(APP_ID, "com.cultforge.app");
    }
}

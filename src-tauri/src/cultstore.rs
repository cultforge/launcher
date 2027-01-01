//! CultStore files shared with the WorldMint mod, inside each build's folder:
//! `cultstore/redeem/<id>.txt` (written by the mod, claimed here) and
//! `cultstore/purchases/<id>.txt` (written here, collected in game).

use serde::Serialize;
use std::fs;
use std::io::Read;
use std::path::{Path, PathBuf};

use crate::instances::{default_instances_root, sanitize_build_id};

/// The mod writes one line of at most 4096 characters.
const MAX_MESSAGE: u64 = 4096;

#[derive(Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Voucher {
    pub build_id: String,
    pub id: String,
    pub voucher: String,
}

fn safe_id(id: &str) -> Result<&str, String> {
    let ok = !id.is_empty() && id.len() <= 80 && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_');
    ok.then_some(id).ok_or_else(|| "Invalid CultStore id".into())
}

fn is_message(text: &str) -> bool {
    text.len() as u64 <= MAX_MESSAGE && text.starts_with("WM1.") && text.split('.').count() == 3 && text.bytes().all(|b| b.is_ascii_graphic())
}

fn folder(root: &Path, build_id: &str, kind: &str) -> Result<PathBuf, String> {
    Ok(root.join(sanitize_build_id(build_id)?).join("cultstore").join(kind))
}

fn vouchers_in(root: &Path) -> Vec<Voucher> {
    let mut out = Vec::new();
    for build in fs::read_dir(root).into_iter().flatten().flatten() {
        let build_id = build.file_name().to_string_lossy().to_string();
        for entry in fs::read_dir(build.path().join("cultstore").join("redeem")).into_iter().flatten().flatten() {
            let name = entry.file_name().to_string_lossy().to_string();
            let Some(id) = name.strip_suffix(".txt").filter(|id| safe_id(id).is_ok()) else { continue };
            let mut text = String::new();
            let read = fs::File::open(entry.path()).and_then(|f| f.take(MAX_MESSAGE + 2).read_to_string(&mut text));
            if read.is_ok() && is_message(text.trim()) {
                out.push(Voucher { build_id: build_id.clone(), id: id.into(), voucher: text.trim().into() });
            }
        }
    }
    out
}

fn finish_in(root: &Path, build_id: &str, id: &str) -> Result<(), String> {
    let dir = folder(root, build_id, "redeem")?;
    let id = safe_id(id)?;
    fs::rename(dir.join(format!("{id}.txt")), dir.join(format!("{id}.done"))).map_err(|e| format!("Couldn't mark the voucher as claimed: {e}"))
}

fn deliver_in(root: &Path, build_id: &str, id: &str, purchase: &str) -> Result<(), String> {
    let id = safe_id(id)?;
    let purchase = purchase.trim();
    if !is_message(purchase) {
        return Err("The purchase from CultForge isn't valid".into());
    }
    if !root.join(sanitize_build_id(build_id)?).is_dir() {
        return Err("That build isn't on this PC".into());
    }
    let dir = folder(root, build_id, "purchases")?;
    let write = || -> std::io::Result<()> {
        fs::create_dir_all(&dir)?;
        // Another name first: the game must never read half a file.
        let tmp = dir.join(format!("{id}.tmp"));
        fs::write(&tmp, purchase)?;
        fs::rename(&tmp, dir.join(format!("{id}.txt")))
    };
    write().map_err(|e| format!("Couldn't write the purchase: {e}"))
}

/// Mint vouchers waiting to be turned into CultTokens, over every build.
#[tauri::command]
pub async fn cultstore_vouchers() -> Result<Vec<Voucher>, String> {
    crate::blocking(|| Ok(vouchers_in(&default_instances_root()))).await
}

/// The server has recorded this voucher: don't send it again.
#[tauri::command]
pub async fn cultstore_voucher_done(build_id: String, id: String) -> Result<(), String> {
    crate::blocking(move || finish_in(&default_instances_root(), &build_id, &id)).await
}

/// Put a signed purchase where the game picks it up at a bank.
#[tauri::command]
pub async fn cultstore_deliver(build_id: String, id: String, purchase: String) -> Result<(), String> {
    crate::blocking(move || deliver_in(&default_instances_root(), &build_id, &id, &purchase)).await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn vouchers_are_read_once_and_purchases_land_whole() {
        let root = std::env::temp_dir().join(format!("cf-store-{}", uuid::Uuid::new_v4()));
        let redeem = root.join("b1/cultstore/redeem");
        fs::create_dir_all(&redeem).unwrap();
        fs::write(redeem.join("v-1.txt"), "WM1.abc.def\n").unwrap();
        fs::write(redeem.join("junk.txt"), "not a voucher").unwrap();
        fs::write(redeem.join("big.txt"), format!("WM1.{}.x", "a".repeat(5000))).unwrap();

        let found = vouchers_in(&root);
        assert_eq!(found, [Voucher { build_id: "b1".into(), id: "v-1".into(), voucher: "WM1.abc.def".into() }]);
        finish_in(&root, "b1", "v-1").unwrap();
        assert!(vouchers_in(&root).is_empty() && redeem.join("v-1.done").is_file());

        deliver_in(&root, "b1", "o-1", "WM1.p.s").unwrap();
        assert_eq!(fs::read_to_string(root.join("b1/cultstore/purchases/o-1.txt")).unwrap(), "WM1.p.s");
        assert!(deliver_in(&root, "b1", "../x", "WM1.p.s").is_err());
        assert!(deliver_in(&root, "b1", "o-2", "hello").is_err());
        assert!(deliver_in(&root, "missing", "o-3", "WM1.p.s").is_err());
        let _ = fs::remove_dir_all(&root);
    }
}

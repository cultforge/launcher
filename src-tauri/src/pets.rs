//! The player's tame animals, read from their own worlds, and the game's pictures of them.
//! Only the kind, looks and name leave the save; never a position.
use crate::instances::default_instances_root;
use crate::launch::{offline_uuid, valid_player_name};
use crate::world_piece::{chunk_bytes, level_data};
use base64::Engine;
use fastnbt::Value;
use serde::Serialize;
use sha2::{Digest, Sha256};
use std::collections::{HashMap, HashSet};
use std::fs;
use std::io::Read;
use std::path::{Path, PathBuf};

type Map = HashMap<String, Value>;

#[derive(Serialize, Clone, PartialEq, Debug)]
pub struct Pet {
    /// The same for this animal everywhere, and not its id in the game.
    id: String,
    kind: &'static str,
    look: String,
    mark: String,
    collar: i32,
    baby: bool,
    /// Its name tag, or "".
    name: String,
    home: String,
}

// The next four tables and `read` are the same in CultAgent (cultagent/cloud/pets.py).
const CATS: [&str; 11] = ["tabby", "black", "red", "siamese", "british_shorthair", "calico", "persian", "ragdoll", "white", "jellie", "all_black"];
const PARROTS: [&str; 5] = ["red_blue", "blue", "green", "yellow_blue", "grey"];
const HORSES: [&str; 7] = ["white", "creamy", "chestnut", "brown", "black", "gray", "darkbrown"];
const MARKS: [&str; 5] = ["", "white", "whitefield", "whitedots", "blackdots"];
const LLAMAS: [&str; 4] = ["creamy", "white", "brown", "gray"];

fn int(v: Option<&Value>) -> Option<i32> {
    match v? {
        Value::Byte(n) => Some(i32::from(*n)),
        Value::Short(n) => Some(i32::from(*n)),
        Value::Int(n) => Some(*n),
        _ => None,
    }
}

/// A player or animal id, as four numbers (1.16 and newer) or text.
fn uuid(v: Option<&Value>) -> Option<String> {
    match v? {
        Value::IntArray(a) if a.len() == 4 => Some(a.iter().map(|n| format!("{:08x}", *n as u32)).collect()),
        Value::String(s) => Some(s.replace('-', "").to_lowercase()).filter(|s| s.len() == 32),
        _ => None,
    }
}

/// A name tag: JSON text, or the text itself since 1.21.5.
fn tag(v: Option<&Value>) -> String {
    fn json(v: &serde_json::Value) -> String {
        match v {
            serde_json::Value::String(s) => s.clone(),
            serde_json::Value::Array(a) => a.iter().map(json).collect(),
            serde_json::Value::Object(o) => o.get("text").map(json).unwrap_or_default() + &o.get("extra").map(json).unwrap_or_default(),
            _ => String::new(),
        }
    }
    let raw = match v {
        Some(Value::String(s)) => serde_json::from_str(s).map(|j| json(&j)).ok().filter(|n| !n.is_empty()).unwrap_or_else(|| if s.starts_with(['{', '[', '"']) { String::new() } else { s.clone() }),
        Some(Value::Compound(c)) => match c.get("text") { Some(Value::String(s)) => s.clone(), _ => String::new() },
        _ => String::new(),
    };
    let mut plain = String::new();
    let mut chars = raw.chars();
    while let Some(c) = chars.next() {
        if c == '§' { chars.next(); } else if !c.is_control() { plain.push(c); }
    }
    plain.split_whitespace().collect::<Vec<_>>().join(" ").chars().take(32).collect()
}

/// A tame animal and whose it is.
fn read(e: &Map, home: &str) -> Option<(Vec<String>, Pet)> {
    let Value::String(id) = e.get("id")? else { return None };
    let (kind, prefix) = match id.strip_prefix("minecraft:")? {
        "wolf" => ("wolf", "wolf"), "cat" => ("cat", "cat"), "parrot" => ("parrot", "parrot"), "fox" => ("fox", "fox"),
        "horse" => ("horse", "horse"), "donkey" => ("donkey", "horse"), "mule" => ("mule", "horse"), "skeleton_horse" => ("skeleton_horse", "horse"), "zombie_horse" => ("zombie_horse", "horse"),
        "llama" => ("llama", "llama"), "trader_llama" => ("trader_llama", "llama"),
        _ => return None,
    };
    let owners: Vec<String> = match e.get("Trusted") {
        Some(Value::List(t)) if kind == "fox" => t.iter().filter_map(|v| uuid(Some(v))).collect(),
        _ => uuid(e.get("Owner")).or_else(|| uuid(e.get("OwnerUUID"))).into_iter().collect(),
    };
    let own = uuid(e.get("UUID")).or_else(|| match (e.get("UUIDMost"), e.get("UUIDLeast")) { (Some(Value::Long(a)), Some(Value::Long(b))) => Some(format!("{:016x}{:016x}", *a as u64, *b as u64)), _ => None })?;
    if owners.is_empty() {
        return None;
    }
    let word = match e.get("variant") { Some(Value::String(s)) => s.rsplit(':').next().unwrap_or("").chars().filter(|c| c.is_ascii_lowercase() || *c == '_').take(20).collect(), _ => String::new() };
    let n = int(e.get("Variant")).unwrap_or(0);
    let pick = |t: &[&'static str], i: i32| usize::try_from(i).ok().and_then(|i| t.get(i)).copied().unwrap_or(t[0]);
    let mut mark = String::new();
    let skin = match kind {
        "wolf" if word.is_empty() || word == "pale" => "wolf_tame".into(),
        "wolf" => format!("wolf_{word}_tame"),
        "cat" if word.is_empty() => pick(&CATS, int(e.get("CatType")).unwrap_or(0)).into(),
        "cat" => word,
        "parrot" => format!("parrot_{}", pick(&PARROTS, n)),
        "horse" => {
            let m = pick(&MARKS, n >> 8);
            if !m.is_empty() { mark = format!("horse__horse_markings_{m}"); }
            format!("horse_{}", pick(&HORSES, n & 255))
        }
        "skeleton_horse" => "horse_skeleton".into(),
        "zombie_horse" => "horse_zombie".into(),
        "llama" | "trader_llama" => pick(&LLAMAS, n).into(),
        "fox" if matches!(e.get("Type"), Some(Value::String(s)) if s == "snow") => "snow_fox".into(),
        other => other.into(),
    };
    let collar = if matches!(kind, "wolf" | "cat") { int(e.get("CollarColor")).filter(|c| (0..16).contains(c)).unwrap_or(14) } else { -1 };
    let id = Sha256::digest(own.as_bytes()).iter().take(6).map(|b| format!("{b:02x}")).collect();
    Some((owners, Pet { id, kind, look: format!("{prefix}__{skin}"), mark, collar, baby: int(e.get("Age")).unwrap_or(0) < 0, name: tag(e.get("CustomName")), home: home.chars().take(40).collect() }))
}

/// The files that hold a world's animals: `entities` since 1.17, the blocks' own files before that.
fn files(world: &Path) -> Vec<PathBuf> {
    let mut dims = vec![world.to_path_buf(), world.join("DIM-1"), world.join("DIM1")];
    for ns in fs::read_dir(world.join("dimensions")).into_iter().flatten().flatten() {
        dims.extend(fs::read_dir(ns.path()).into_iter().flatten().flatten().map(|d| d.path()));
    }
    dims.iter()
        .filter_map(|d| ["entities", "region"].map(|n| d.join(n)).into_iter().find(|p| p.is_dir()))
        .flat_map(|d| fs::read_dir(d).into_iter().flatten().flatten().map(|f| f.path()))
        .filter(|f| f.extension().is_some_and(|x| x == "mca"))
        .collect()
}

fn world_pets(world: &Path, mut me: HashSet<String>, out: &mut HashMap<String, Pet>) {
    let Some(data) = level_data(world) else { return };
    let home = match data.get("LevelName") { Some(Value::String(s)) => s.clone(), _ => String::new() };
    let mut keep = |e: &Value, me: &HashSet<String>| {
        if let Value::Compound(e) = e {
            if let Some((owners, pet)) = read(e, &home) {
                if owners.iter().any(|o| me.contains(o)) { out.insert(pet.id.clone(), pet); }
            }
        }
    };
    if let Some(Value::Compound(p)) = data.get("Player") {
        me.extend(uuid(p.get("UUID")));
        // on the shoulders, or ridden when the player left
        for k in ["ShoulderEntityLeft", "ShoulderEntityRight"] { if let Some(e) = p.get(k) { keep(e, &me); } }
        if let Some(Value::Compound(r)) = p.get("RootVehicle") { if let Some(e) = r.get("Entity") { keep(e, &me); } }
    }
    for path in files(world) {
        let Ok(mut f) = fs::File::open(&path) else { continue };
        for slot in 0..1024 {
            let Ok(Some(raw)) = chunk_bytes(&mut f, slot) else { continue };
            // most chunks have no tame animal, and looking for the words is much faster than reading it all
            if !["Owner", "Trusted"].iter().any(|w| raw.windows(w.len()).any(|x| x == w.as_bytes())) { continue; }
            let Ok(Value::Compound(mut c)) = fastnbt::from_bytes::<Value>(&raw) else { continue };
            let list = c.remove("Entities").or_else(|| match c.remove("Level") { Some(Value::Compound(mut l)) => l.remove("Entities"), _ => None });
            if let Some(Value::List(l)) = list { l.iter().for_each(|e| keep(e, &me)); }
        }
    }
}

/// Every animal the player tamed in the worlds on this PC.
#[tauri::command(async)]
pub fn read_pets(player: String) -> Result<Vec<Pet>, String> {
    let me: HashSet<String> = valid_player_name(&player).then(|| offline_uuid(&player).replace('-', "")).into_iter().collect();
    let mut out = HashMap::new();
    for build in fs::read_dir(default_instances_root()).into_iter().flatten().flatten() {
        for world in fs::read_dir(build.path().join("saves")).into_iter().flatten().flatten() {
            world_pets(&world.path(), me.clone(), &mut out);
        }
    }
    let mut all: Vec<Pet> = out.into_values().collect();
    all.sort_by(|a, b| (a.name.is_empty(), &a.name, &a.id).cmp(&(b.name.is_empty(), &b.name, &b.id)));
    all.truncate(200);
    Ok(all)
}

/// The game's own pictures of tame animals, from the newest Minecraft installed here. Name -> data URL, like "cat__tabby".
#[tauri::command(async)]
pub fn pet_skins() -> Result<HashMap<String, String>, String> {
    let versions = crate::minecraft_bootstrap::resolve_minecraft_root().join("versions");
    let mut jars: Vec<(u64, PathBuf)> = fs::read_dir(versions).into_iter().flatten().flatten()
        .map(|d| d.path().join(format!("{}.jar", d.file_name().to_string_lossy())))
        .filter_map(|p| Some((fs::metadata(&p).ok()?.len(), p)))
        .collect();
    jars.sort_by(|a, b| b.cmp(a)); // each version is bigger than the one before
    for (_, jar) in jars {
        let Ok(mut zip) = fs::File::open(&jar).map_err(|_| ()).and_then(|f| zip::ZipArchive::new(f).map_err(|_| ())) else { continue };
        let mut out = HashMap::new();
        let names: Vec<String> = zip.file_names().filter(|n| skin_name(n).is_some()).map(String::from).collect();
        for n in names {
            let mut raw = Vec::new();
            if let (Some(key), Ok(f)) = (skin_name(&n), zip.by_name(&n)) {
                if f.take(65536).read_to_end(&mut raw).is_ok() { out.insert(key, format!("data:image/png;base64,{}", base64::engine::general_purpose::STANDARD.encode(&raw))); }
            }
        }
        if !out.is_empty() { return Ok(out); }
    }
    Ok(HashMap::new())
}

fn skin_name(path: &str) -> Option<String> {
    let (dir, file) = path.strip_prefix("assets/minecraft/textures/entity/")?.strip_suffix(".png")?.split_once('/')?;
    let wanted = !file.contains('/') && match dir {
        "wolf" => file.ends_with("_tame") || file == "wolf_collar",
        "cat" | "parrot" | "horse" | "llama" | "fox" => file != "spit" && !file.ends_with("_sleep"),
        _ => false,
    };
    wanted.then(|| format!("{dir}__{file}"))
}

#[cfg(test)]
mod tests {
    use super::*;
    use fastnbt::{nbt, IntArray};
    use std::io::Write;

    #[test]
    fn finds_the_players_animals_in_a_save() {
        let dir = std::env::temp_dir().join(format!("cf-pets-{}", std::process::id()));
        fs::create_dir_all(dir.join("entities")).unwrap();
        let hex = offline_uuid("Nova_42").replace('-', "");
        let me = || IntArray::new((0..4).map(|i| u32::from_str_radix(&hex[i * 8..i * 8 + 8], 16).unwrap() as i32).collect());
        let id = |n: i32| IntArray::new(vec![1, 2, 3, n]);
        let chunk = nbt!({ "DataVersion": 3465, "Entities": [
            { "id": "minecraft:wolf", "UUID": id(1), "Owner": me(), "CollarColor": 3i8, "CustomName": "{\"text\":\"§aBruno\"}", "Age": 0, "variant": "minecraft:ashen" },
            { "id": "minecraft:horse", "UUID": id(2), "Owner": me(), "Variant": 0x202, "Age": (-500) },
            { "id": "minecraft:fox", "UUID": id(3), "Trusted": [me()], "Type": "snow" },
            { "id": "minecraft:cat", "UUID": id(4), "Owner": IntArray::new(vec![9, 9, 9, 9]), "variant": "minecraft:tabby" },
            { "id": "minecraft:wolf", "UUID": id(5) }
        ] });
        let pack = |v: &Value| { let mut z = flate2::write::ZlibEncoder::new(Vec::new(), flate2::Compression::fast()); z.write_all(&fastnbt::to_bytes(v).unwrap()).unwrap(); z.finish().unwrap() };
        let body = pack(&chunk);
        let mut file = vec![0u8; 8192];
        file[2] = 2; file[3] = (body.len() / 4096 + 1) as u8;
        file.extend((body.len() as u32 + 1).to_be_bytes()); file.push(2); file.extend(&body);
        file.resize(file.len().div_ceil(4096) * 4096, 0);
        fs::write(dir.join("entities/r.0.0.mca"), file).unwrap();
        let mut gz = flate2::write::GzEncoder::new(Vec::new(), flate2::Compression::fast());
        gz.write_all(&fastnbt::to_bytes(&nbt!({ "Data": { "LevelName": "Oakridge", "Player": { "ShoulderEntityLeft": { "id": "minecraft:parrot", "UUID": id(6), "Owner": me(), "Variant": 4, "CustomName": "\"Kiwi\"" } } } })).unwrap()).unwrap();
        fs::write(dir.join("level.dat"), gz.finish().unwrap()).unwrap();
        let mut out = HashMap::new();
        world_pets(&dir, HashSet::from([hex]), &mut out);
        fs::remove_dir_all(&dir).unwrap();
        let mut got: Vec<Pet> = out.into_values().collect();
        got.sort_by_key(|p| p.kind);
        let short: Vec<_> = got.iter().map(|p| (p.kind, p.look.as_str(), p.mark.as_str(), p.collar, p.baby, p.name.as_str(), p.home.as_str())).collect();
        assert_eq!(short, [
            ("fox", "fox__snow_fox", "", -1, false, "", "Oakridge"),
            ("horse", "horse__horse_chestnut", "horse__horse_markings_whitefield", -1, true, "", "Oakridge"),
            ("parrot", "parrot__parrot_grey", "", -1, false, "Kiwi", "Oakridge"),
            ("wolf", "wolf__wolf_ashen_tame", "", 3, false, "Bruno", "Oakridge"),
        ]);
        assert!(got.iter().all(|p| p.id.len() == 12));
    }

    /// The pictures come from a real Minecraft, when one is installed.
    #[test]
    fn reads_the_games_pictures() {
        let all = pet_skins().unwrap();
        println!("{} pictures", all.len());
        assert!(all.is_empty() || all.contains_key("cat__tabby") && all.contains_key("wolf__wolf_tame") && all.contains_key("horse__horse_markings_white"));
    }
}

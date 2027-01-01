//! Cuts a piece out of one of the player's own worlds for their public page: block names only.
//! Coordinates, signs, containers and entities never leave the PC, and blocks nobody could see become stone.
use crate::instances::{default_instances_root, sanitize_build_id};
use base64::Engine;
use fastnbt::{LongArray, Value};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::io::{Read, Seek, SeekFrom, Write};
use std::path::{Component, Path, PathBuf};

const BELOW: i32 = 8;
const HEIGHT: i32 = 32;
const MAX_CHUNK: u64 = 16 * 1024 * 1024;

#[derive(Serialize)]
pub struct WorldInfo {
    build_id: String,
    world: String,
    name: String,
    dimension: String,
    /// Where the player left the world, or its spawn.
    at: [i32; 3],
    played_ms: u64,
    seed: String,
    facts: Facts,
}

/// What the save says about the player in it. Shown on their page, never used for scores.
#[derive(Serialize, Default, PartialEq, Debug)]
pub struct Facts {
    level: i32,
    hours: u64,
    mined: u64,
    crafted: u64,
    mobs: u64,
    deaths: u64,
    km: u64,
    top: Vec<TopItem>,
}
#[derive(Serialize, PartialEq, Debug)]
pub struct TopItem {
    item: String,
    count: u64,
}

/// The save's stats file (the longest played one, for a world shared with others).
fn facts(dir: &Path, level: i32) -> Facts {
    let sum = |v: &serde_json::Value, k: &str| v["stats"][k].as_object().into_iter().flatten().filter_map(|(_, n)| n.as_u64()).sum::<u64>();
    let custom = |v: &serde_json::Value, k: &str| v["stats"]["minecraft:custom"][format!("minecraft:{k}")].as_u64().unwrap_or(0);
    let played = |v: &serde_json::Value| custom(v, "play_time").max(custom(v, "play_one_minute"));
    let best = fs::read_dir(dir.join("stats")).into_iter().flatten().flatten().take(64).filter_map(|e| serde_json::from_slice::<serde_json::Value>(&fs::read(e.path()).ok()?).ok()).max_by_key(played);
    let Some(v) = best else { return Facts { level, ..Default::default() } };
    let cm: u64 = v["stats"]["minecraft:custom"].as_object().into_iter().flatten().filter(|(k, _)| k.ends_with("_one_cm")).filter_map(|(_, n)| n.as_u64()).sum();
    let mut top: Vec<TopItem> = v["stats"]["minecraft:mined"].as_object().into_iter().flatten().filter_map(|(k, n)| Some(TopItem { item: k.clone(), count: n.as_u64()? })).collect();
    top.sort_by_key(|t| std::cmp::Reverse(t.count));
    top.truncate(6);
    Facts { level, hours: played(&v) / 72_000, mined: sum(&v, "minecraft:mined"), crafted: sum(&v, "minecraft:crafted"), mobs: custom(&v, "mob_kills"), deaths: custom(&v, "deaths"), km: cm / 100_000, top }
}

#[derive(Serialize)]
pub struct WorldPiece {
    size: [i32; 3],
    at: [i32; 3],
    palette: Vec<String>,
    blocks: String,
}

#[derive(Deserialize)]
struct Chunk {
    #[serde(rename = "DataVersion", default)]
    version: i32,
    #[serde(default)]
    sections: Vec<Section>,
    #[serde(rename = "Level")]
    level: Option<Level>,
}
#[derive(Deserialize)]
struct Level {
    #[serde(rename = "Sections", default)]
    sections: Vec<Section>,
}
#[derive(Deserialize)]
struct Section {
    #[serde(rename = "Y")]
    y: i8,
    block_states: Option<States>,
    #[serde(rename = "Palette")]
    old_palette: Option<Vec<State>>,
    #[serde(rename = "BlockStates")]
    old_data: Option<LongArray>,
}
#[derive(Deserialize)]
struct States {
    #[serde(default)]
    palette: Vec<State>,
    data: Option<LongArray>,
}
#[derive(Deserialize)]
struct State {
    #[serde(rename = "Name")]
    name: String,
    #[serde(rename = "Properties", default)]
    props: HashMap<String, String>,
}

/// "minecraft:oak_stairs~bn": for shapes that need it, the half (b/t) and the side they face.
fn label(s: &State) -> String {
    let n = s.name.as_str();
    let first = |k: &str| s.props.get(k).and_then(|v| v.chars().next());
    let mut tail = String::new();
    if n.ends_with("_slab") {
        match s.props.get("type").map(String::as_str) {
            Some("top") => tail.push('t'),
            Some("double") => {}
            _ => tail.push('b'),
        }
    } else if n.ends_with("_stairs") {
        tail.extend(first("half"));
        tail.extend(first("facing"));
    } else if n.ends_with("trapdoor") {
        if s.props.get("open").is_some_and(|v| v == "true") {
            tail.push('o');
            tail.extend(first("facing"));
        } else {
            tail.extend(first("half"));
        }
    } else if n.ends_with("_door") || n.ends_with("ladder") {
        tail.extend(first("facing"));
    }
    if tail.is_empty() { n.to_string() } else { format!("{n}~{tail}") }
}

/// Blocks that hide everything behind them. A name list, because the game's own shapes aren't in the save.
fn hides(name: &str) -> bool {
    const OPEN: &[&str] = &[
        "air", "water", "lava", "glass", "leaves", "slab", "stairs", "fence", "wall", "door", "pane", "bars", "torch", "lantern", "flower", "sapling", "grass", "fern", "bush", "vine", "carpet", "rail", "button", "plate", "sign", "banner", "ladder", "chain", "bed", "chest", "ice", "rod", "head",
        "skull", "candle", "pot", "snow", "lever", "wire", "repeater", "comparator", "tripwire", "mushroom", "crop", "wheat", "roots", "sprouts", "coral", "kelp", "pickle", "egg", "cobweb", "scaffolding", "anvil", "hopper", "cauldron", "campfire", "amethyst_cluster", "bud", "dripstone", "lichen",
        "petals", "tulip", "orchid", "poppy", "dandelion", "allium", "bluet", "daisy", "lilac", "peony", "rose", "sugar_cane", "bamboo", "cactus", "portal", "fire", "azalea", "dripleaf", "cake", "stem", "barrier", "light", "void", "conduit", "beacon", "lectern", "bell", "grindstone",
        "stonecutter", "enchanting", "brewing", "composter", "spawner", "slime", "honey", "piston", "path", "farmland",
    ];
    let bare = name.split(['~']).next().unwrap_or(name);
    let id = bare.split_once(':').map_or(bare, |x| x.1);
    let full = ["grass_block", "snow_block", "mushroom_block", "mushroom_stem"].contains(&id);
    // another mod's block may have any shape
    bare.starts_with("minecraft:") && (full || !OPEN.iter().any(|o| id.contains(o)))
}

fn world_dir(build_id: &str, world: &str) -> Result<PathBuf, String> {
    let mut parts = Path::new(world).components();
    if !matches!((parts.next(), parts.next()), (Some(Component::Normal(_)), None)) {
        return Err("Not a world folder".into());
    }
    let dir = default_instances_root().join(sanitize_build_id(build_id)?).join("saves").join(world);
    dir.join("level.dat").is_file().then_some(dir).ok_or_else(|| "This world isn't there anymore".into())
}

fn region_dir(world: &Path, dimension: &str) -> Result<PathBuf, String> {
    Ok(match dimension {
        "minecraft:overworld" => world.join("region"),
        "minecraft:the_nether" => world.join("DIM-1/region"),
        "minecraft:the_end" => world.join("DIM1/region"),
        other => {
            let (ns, path) = other.split_once(':').ok_or("Unknown dimension")?;
            let plain = |s: &str| !s.is_empty() && !s.contains("..") && s.chars().all(|c| c.is_ascii_alphanumeric() || "_-./".contains(c)) && !s.starts_with('/');
            if !plain(ns) || ns.contains('/') || !plain(path) {
                return Err("Unknown dimension".into());
            }
            world.join("dimensions").join(ns).join(path).join("region")
        }
    })
}

fn number(v: Option<&Value>) -> Option<i32> {
    match v? {
        Value::Int(n) => Some(*n),
        Value::Double(n) => Some(n.floor() as i32),
        _ => None,
    }
}

/// What `level.dat` says about the world.
pub(crate) fn level_data(dir: &Path) -> Option<HashMap<String, Value>> {
    let mut raw = Vec::new();
    flate2::read::GzDecoder::new(fs::File::open(dir.join("level.dat")).ok()?).take(MAX_CHUNK).read_to_end(&mut raw).ok()?;
    let Value::Compound(mut root) = fastnbt::from_bytes::<Value>(&raw).ok()? else { return None };
    match root.remove("Data")? { Value::Compound(data) => Some(data), _ => None }
}

fn info(build_id: &str, dir: &Path) -> Option<WorldInfo> {
    let data = level_data(dir)?;
    let world = dir.file_name()?.to_str()?.to_string();
    let name = match data.get("LevelName") {
        Some(Value::String(s)) => s.clone(),
        _ => world.clone(),
    };
    let mut dimension = "minecraft:overworld".to_string();
    let mut at = [number(data.get("SpawnX")).unwrap_or(0), number(data.get("SpawnY")).unwrap_or(64), number(data.get("SpawnZ")).unwrap_or(0)];
    let whole = |v: Option<&Value>| match v { Some(Value::Long(n)) => Some(n.to_string()), _ => None };
    let seed = match data.get("WorldGenSettings") {
        Some(Value::Compound(g)) => whole(g.get("seed")),
        _ => None,
    }
    .or_else(|| whole(data.get("RandomSeed")))
    .unwrap_or_default(); // as text: JavaScript rounds numbers this big
    let mut level = 0;
    if let Some(Value::Compound(p)) = data.get("Player") {
        level = number(p.get("XpLevel")).unwrap_or(0).clamp(0, 100_000);
        if let Some(Value::List(pos)) = p.get("Pos") {
            if let (Some(x), Some(y), Some(z)) = (number(pos.first()), number(pos.get(1)), number(pos.get(2))) {
                at = [x, y, z];
                match p.get("Dimension") {
                    Some(Value::String(d)) => dimension = d.clone(),
                    Some(Value::Int(-1)) => dimension = "minecraft:the_nether".into(),
                    Some(Value::Int(1)) => dimension = "minecraft:the_end".into(),
                    _ => {}
                }
            }
        }
    }
    let played_ms = match data.get("LastPlayed") {
        Some(Value::Long(n)) => (*n).max(0) as u64,
        _ => 0,
    };
    Some(WorldInfo { build_id: build_id.into(), world, name, dimension, at, played_ms, seed, facts: facts(dir, level) })
}

fn read_chunk(regions: &Path, cx: i32, cz: i32) -> Result<Option<Chunk>, String> {
    let path = regions.join(format!("r.{}.{}.mca", cx >> 5, cz >> 5));
    let Ok(mut f) = fs::File::open(&path) else { return Ok(None) };
    let Some(raw) = chunk_bytes(&mut f, (cx & 31) + (cz & 31) * 32)? else { return Ok(None) };
    fastnbt::from_bytes(&raw).map(Some).map_err(|e| format!("Read world: {e}"))
}

/// One of a region file's 1024 chunks, unpacked.
pub(crate) fn chunk_bytes(f: &mut fs::File, slot: i32) -> Result<Option<Vec<u8>>, String> {
    let bad = |e: std::io::Error| format!("Read world: {e}");
    let mut head = [0u8; 4];
    f.seek(SeekFrom::Start((slot * 4) as u64)).map_err(bad)?;
    if f.read_exact(&mut head).is_err() {
        return Ok(None); // the game makes empty region files
    }
    let sector = u32::from_be_bytes([0, head[0], head[1], head[2]]);
    if sector == 0 {
        return Ok(None);
    }
    f.seek(SeekFrom::Start(u64::from(sector) * 4096)).map_err(bad)?;
    let mut lead = [0u8; 5];
    f.read_exact(&mut lead).map_err(bad)?;
    let len = u64::from(u32::from_be_bytes([lead[0], lead[1], lead[2], lead[3]])).saturating_sub(1);
    let body = f.take(len.min(MAX_CHUNK));
    let mut raw = Vec::new();
    match lead[4] {
        1 => flate2::read::GzDecoder::new(body).take(MAX_CHUNK).read_to_end(&mut raw),
        2 => flate2::read::ZlibDecoder::new(body).take(MAX_CHUNK).read_to_end(&mut raw),
        3 => { let mut body = body; body.read_to_end(&mut raw) }
        _ => return Err("This world is saved in a way CultForge can't read yet".into()),
    }
    .map_err(bad)?;
    Ok(Some(raw))
}

/// The index of block `i` in a section's packed longs.
fn packed(data: &[i64], bits: usize, i: usize, spans: bool) -> usize {
    let mask = (1u64 << bits) - 1;
    let word = |w: usize| data.get(w).map_or(0, |v| *v as u64);
    if spans {
        let (w, off) = (i * bits / 64, i * bits % 64);
        let mut v = word(w) >> off;
        if off + bits > 64 {
            v |= word(w + 1) << (64 - off);
        }
        (v & mask) as usize
    } else {
        let per = 64 / bits;
        ((word(i / per) >> (i % per * bits)) & mask) as usize
    }
}

fn cut(regions: &Path, [x, y, z]: [i32; 3], radius: i32) -> Result<WorldPiece, String> {
    let radius = radius.clamp(4, 24);
    let side = radius * 2 + 1;
    let (x0, y0, z0) = (x - radius, y - BELOW, z - radius);
    let (w, h) = (side as usize, HEIGHT as usize);
    let at = |x: usize, y: usize, z: usize| (y * w + z) * w + x;
    let mut names = vec!["minecraft:air".to_string()];
    let mut known: HashMap<String, usize> = HashMap::from([("minecraft:air".into(), 0)]);
    let mut cells = vec![0usize; w * w * h];
    let mut found = false;
    for cz in (z0 >> 4)..=((z0 + side - 1) >> 4) {
        for cx in (x0 >> 4)..=((x0 + side - 1) >> 4) {
            let Some(chunk) = read_chunk(regions, cx, cz)? else { continue };
            let spans = chunk.version < 2529;
            let old = chunk.level.map(|l| l.sections).unwrap_or_default();
            for s in chunk.sections.into_iter().chain(old) {
                let bottom = i32::from(s.y) * 16;
                let (palette, data) = match (s.block_states, s.old_palette) {
                    (Some(b), _) => (b.palette, b.data),
                    (None, Some(p)) => (p, s.old_data),
                    _ => continue,
                };
                if palette.is_empty() || bottom + 15 < y0 || bottom >= y0 + HEIGHT {
                    continue;
                }
                found = true;
                let ids: Vec<usize> = palette
                    .iter()
                    .map(|p| {
                        let n = label(p);
                        if n.ends_with(":cave_air") || n.ends_with(":void_air") {
                            return 0;
                        }
                        *known.entry(n.clone()).or_insert_with(|| { names.push(n); names.len() - 1 })
                    })
                    .collect();
                let bits = (usize::BITS - (ids.len() - 1).leading_zeros()).max(4) as usize;
                for i in 0..4096usize {
                    let (wx, wy, wz) = (cx * 16 + (i & 15) as i32 - x0, bottom + (i >> 8) as i32 - y0, cz * 16 + (i >> 4 & 15) as i32 - z0);
                    if wx < 0 || wy < 0 || wz < 0 || wx >= side || wy >= HEIGHT || wz >= side {
                        continue;
                    }
                    let k = data.as_ref().map_or(0, |d| packed(d, bits, i, spans));
                    cells[at(wx as usize, wy as usize, wz as usize)] = *ids.get(k).unwrap_or(&0);
                }
            }
        }
    }
    if !found {
        return Err("There are no blocks at that spot. Worlds from before Minecraft 1.13 can't be read.".into());
    }
    pack(&names, &cells, [w, h, w], [radius as usize, BELOW as usize, radius as usize])
}

/// Blocks as the page takes them: what nobody can see becomes stone, what is left gets a palette.
fn pack(names: &[String], cells: &[usize], [w, h, l]: [usize; 3], [ax, ay, az]: [usize; 3]) -> Result<WorldPiece, String> {
    let at = |x: usize, y: usize, z: usize| (y * l + z) * w + x;
    // what nobody can see: no ores, no hidden rooms, and a much smaller file
    let solid: Vec<bool> = names.iter().map(|n| hides(n)).collect();
    let mut seen = vec![false; cells.len()];
    // air is only "seen" when it connects to the sky or to the player, so closed rooms elsewhere are filled in too
    let mut todo: Vec<(usize, usize, usize)> = Vec::new();
    for z in 0..l {
        for x in 0..w {
            todo.push((x, h - 1, z));
        }
    }
    todo.extend([(ax, ay, az), (ax, (ay + 1).min(h - 1), az)]);
    while let Some((x, y, z)) = todo.pop() {
        let i = at(x, y, z);
        if seen[i] {
            continue;
        }
        seen[i] = true;
        if solid[cells[i]] {
            continue;
        }
        if x > 0 { todo.push((x - 1, y, z)); }
        if y > 0 { todo.push((x, y - 1, z)); }
        if z > 0 { todo.push((x, y, z - 1)); }
        if x + 1 < w { todo.push((x + 1, y, z)); }
        if y + 1 < h { todo.push((x, y + 1, z)); }
        if z + 1 < l { todo.push((x, y, z + 1)); }
    }
    // keep what is left in use, most common first; the page takes 256 kinds
    let mut count = vec![0usize; names.len()];
    for (c, s) in cells.iter().zip(&seen) {
        if *s {
            count[*c] += 1;
        }
    }
    let mut order: Vec<usize> = (1..names.len()).filter(|i| count[*i] > 0).collect();
    order.sort_by_key(|i| std::cmp::Reverse(count[*i]));
    order.truncate(254);
    let mut palette = vec!["minecraft:air".to_string(), "minecraft:stone".to_string()];
    let mut to = vec![1u8; names.len()];
    to[0] = 0;
    for i in order {
        if names[i] != "minecraft:stone" {
            to[i] = palette.len() as u8;
            palette.push(names[i].clone());
        }
    }
    let bytes: Vec<u8> = cells.iter().zip(&seen).map(|(c, s)| if *s { to[*c] } else { 1 }).collect();
    let mut z = flate2::write::ZlibEncoder::new(Vec::new(), flate2::Compression::best());
    z.write_all(&bytes).map_err(|e| e.to_string())?;
    let blocks = base64::engine::general_purpose::STANDARD.encode(z.finish().map_err(|e| e.to_string())?);
    Ok(WorldPiece { size: [w, h, l].map(|n| n as i32), at: [ax, ay, az].map(|n| n as i32), palette, blocks })
}

#[derive(Serialize)]
pub struct Structure {
    name: String,
    piece: WorldPiece,
}

/// A saved structure (.nbt from structure blocks and Create, .schem from WorldEdit) on a lawn, with room to walk around it.
fn structure(raw: &[u8]) -> Result<WorldPiece, String> {
    const M: usize = 5; // lawn around it
    let bad = || "This file isn't a structure CultForge can read".to_string();
    let Value::Compound(mut root) = fastnbt::from_bytes::<Value>(raw).map_err(|_| bad())? else { return Err(bad()) };
    if let Some(Value::Compound(inner)) = root.remove("Schematic") {
        root = inner;
    }
    let side = |v: Option<&Value>| match v { Some(Value::Short(n)) => usize::try_from(*n).ok(), Some(Value::Int(n)) => usize::try_from(*n).ok(), _ => None };
    let mut names = vec!["minecraft:air".to_string(), "minecraft:grass_block".to_string(), "minecraft:dirt".to_string()];
    let mut add = |n: String| if n.ends_with("air") || n.ends_with(":structure_void") { 0 } else { names.push(n); names.len() - 1 };
    let mut put: Vec<([usize; 3], usize)> = Vec::new();
    let (w, h, l) = if let Some(Value::List(size)) = root.get("size") {
        let s: Vec<usize> = size.iter().filter_map(|v| side(Some(v))).collect();
        let [w, h, l] = s[..] else { return Err(bad()) };
        let palette = match (root.remove("palette"), root.remove("palettes")) {
            (Some(p), _) => p,
            (None, Some(Value::List(mut all))) if !all.is_empty() => all.swap_remove(0),
            _ => return Err(bad()),
        };
        let ids: Vec<usize> = fastnbt::from_value::<Vec<State>>(&palette).map_err(|_| bad())?.iter().map(|s| add(label(s))).collect();
        let Some(Value::List(blocks)) = root.get("blocks") else { return Err(bad()) };
        for b in blocks {
            let Value::Compound(b) = b else { continue };
            let (Some(Value::List(pos)), Some(Value::Int(k))) = (b.get("pos"), b.get("state")) else { continue };
            let p: Vec<usize> = pos.iter().filter_map(|v| side(Some(v))).collect();
            if let ([x, y, z], Some(id)) = (&p[..], usize::try_from(*k).ok().and_then(|k| ids.get(k))) {
                put.push(([*x, *y, *z], *id));
            }
        }
        (w, h, l)
    } else {
        let (Some(w), Some(h), Some(l)) = (side(root.get("Width")), side(root.get("Height")), side(root.get("Length"))) else { return Err(bad()) };
        let blocks = match root.remove("Blocks") { Some(Value::Compound(b)) => b, _ => root }; // version 3 keeps them one level down
        let (Some(Value::Compound(palette)), Some(Value::ByteArray(data))) = (blocks.get("Palette"), blocks.get("BlockData").or_else(|| blocks.get("Data"))) else { return Err(bad()) };
        let mut ids: HashMap<usize, usize> = HashMap::new();
        for (text, k) in palette {
            let (name, rest) = text.split_once('[').unwrap_or((text, ""));
            let props = rest.trim_end_matches(']').split(',').filter_map(|p| p.split_once('=')).map(|(a, b)| (a.into(), b.into())).collect();
            ids.insert(side(Some(k)).ok_or_else(bad)?, add(label(&State { name: name.into(), props })));
        }
        let (mut i, mut v, mut shift) = (0usize, 0usize, 0u32);
        for b in data.iter().map(|b| *b as u8) {
            v |= usize::from(b & 127) << shift;
            if b & 128 != 0 {
                shift += 7;
                if shift > 28 { return Err(bad()); }
                continue;
            }
            if w > 0 && l > 0 { put.push(([i % w, i / (w * l), i / w % l], *ids.get(&v).unwrap_or(&0))); }
            (i, v, shift) = (i + 1, 0, 0);
        }
        (w, h, l)
    };
    if w == 0 || h == 0 || l == 0 {
        return Err(bad());
    }
    if w + 2 * M > 64 || l + 2 * M > 64 || h + 4 > 64 {
        return Err(format!("This structure is {w} × {h} × {l} blocks. The largest that fits is {0} × 60 × {0}.", 64 - 2 * M));
    }
    let (fw, fh, fl) = (w + 2 * M, h + 4, l + 2 * M);
    let mut cells = vec![0usize; fw * fh * fl];
    cells[..fw * fl].fill(2);
    cells[fw * fl..2 * fw * fl].fill(1);
    for ([x, y, z], id) in put {
        if x < w && y < h && z < l && id != 0 {
            cells[((y + 2) * fl + z + M) * fw + x + M] = id;
        }
    }
    pack(&names, &cells, [fw, fh, fl], [fw / 2, 2, fl - 3])
}

/// Lets the player choose a structure file; nothing when they close the window.
#[tauri::command]
pub async fn pick_structure() -> Result<Option<Structure>, String> {
    tokio::task::spawn_blocking(|| {
        let Some(path) = rfd::FileDialog::new().set_title("Add a structure").add_filter("Structure", &["nbt", "schem"]).pick_file() else { return Ok(None) };
        let file = fs::read(&path).map_err(|e| format!("Read structure: {e}"))?;
        let mut raw = Vec::new();
        if file.starts_with(&[0x1f, 0x8b]) {
            flate2::read::GzDecoder::new(&file[..]).take(MAX_CHUNK * 4).read_to_end(&mut raw).map_err(|e| format!("Read structure: {e}"))?;
        } else {
            raw = file;
        }
        let name = path.file_stem().and_then(|n| n.to_str()).unwrap_or("Structure").replace(['_', '-'], " ");
        Ok(Some(Structure { name, piece: structure(&raw)? }))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn list_page_worlds() -> Result<Vec<WorldInfo>, String> {
    tokio::task::spawn_blocking(|| {
        let folders = |p: PathBuf| fs::read_dir(p).into_iter().flatten().flatten().map(|e| e.path()).filter(|p| p.is_dir());
        let mut all: Vec<WorldInfo> = folders(default_instances_root())
            .flat_map(|inst| {
                let id = inst.file_name().and_then(|n| n.to_str()).unwrap_or_default().to_string();
                folders(inst.join("saves")).filter_map(|w| info(&id, &w)).collect::<Vec<_>>()
            })
            .collect();
        all.sort_by_key(|w| std::cmp::Reverse(w.played_ms));
        all.truncate(100);
        Ok(all)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn read_world_piece(build_id: String, world: String, dimension: String, at: [i32; 3], radius: i32) -> Result<WorldPiece, String> {
    tokio::task::spawn_blocking(move || {
        if at.iter().any(|v| v.abs() > 30_000_000) {
            return Err("That spot is outside the world".into());
        }
        cut(&region_dir(&world_dir(&build_id, &world)?, &dimension)?, at, radius)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;
    use fastnbt::nbt;

    #[test]
    fn reads_packed_blocks() {
        // 5 bits: 12 a long without spanning, and the 13th crosses into the next long in old worlds
        let mut new = vec![0i64; 2];
        new[1] = 21;
        assert_eq!(packed(&new, 5, 12, false), 21);
        let v = 21u64;
        let old = vec![(v << 60) as i64, (v >> 4) as i64];
        assert_eq!(packed(&old, 5, 12, true), 21);
    }

    #[test]
    fn cuts_a_piece_and_hides_what_is_buried() {
        let dir = std::env::temp_dir().join(format!("cf-piece-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        // one section, y 64..80: a stone floor 4 high, a diamond buried in it, a stair on top
        let mut cells = vec![0u64; 4096];
        let at = |x: usize, y: usize, z: usize| (y * 16 + z) * 16 + x;
        for y in 0..4 { for z in 0..16 { for x in 0..16 { cells[at(x, y, z)] = 1; } } }
        cells[at(8, 1, 8)] = 2;
        cells[at(6, 4, 8)] = 3;
        let mut longs = vec![0i64; 256];
        for (i, c) in cells.iter().enumerate() { longs[i / 16] |= (c << (i % 16 * 4)) as i64; }
        let chunk = nbt!({ "DataVersion": 3465, "sections": [{ "Y": 4i8, "block_states": {
            "palette": [{ "Name": "minecraft:air" }, { "Name": "minecraft:stone" }, { "Name": "minecraft:diamond_ore" }, { "Name": "minecraft:oak_stairs", "Properties": { "half": "bottom", "facing": "north" } }],
            "data": fastnbt::LongArray::new(longs) } }] });
        let mut z = flate2::write::ZlibEncoder::new(Vec::new(), flate2::Compression::fast());
        z.write_all(&fastnbt::to_bytes(&chunk).unwrap()).unwrap();
        let body = z.finish().unwrap();
        let mut file = vec![0u8; 8192];
        file[2] = 2;
        file[3] = 1;
        file.extend(((body.len() + 1) as u32).to_be_bytes());
        file.push(2);
        file.extend(&body);
        fs::write(dir.join("r.0.0.mca"), file).unwrap();

        let p = cut(&dir, [8, 68, 8], 4).unwrap();
        assert_eq!((p.size, p.at), ([9, 32, 9], [4, 8, 4]));
        assert_eq!(p.palette, ["minecraft:air", "minecraft:stone", "minecraft:oak_stairs~bn"]);
        let mut out = Vec::new();
        flate2::read::ZlibDecoder::new(&base64::engine::general_purpose::STANDARD.decode(p.blocks).unwrap()[..]).read_to_end(&mut out).unwrap();
        let cell = |x: usize, y: usize, z: usize| out[(y * 9 + z) * 9 + x];
        assert_eq!(out.len(), 9 * 32 * 9);
        assert_eq!((cell(2, 8, 4), cell(4, 7, 4), cell(4, 5, 4), cell(4, 8, 4)), (2, 1, 1, 0));
        assert!(cut(&dir, [5000, 68, 8], 4).is_err());
        fs::remove_dir_all(&dir).unwrap();
    }

    fn blocks(p: &WorldPiece) -> Vec<u8> {
        let mut out = Vec::new();
        flate2::read::ZlibDecoder::new(&base64::engine::general_purpose::STANDARD.decode(&p.blocks).unwrap()[..]).read_to_end(&mut out).unwrap();
        out
    }

    #[test]
    fn puts_structures_on_a_lawn() {
        let nbt = nbt!({ "DataVersion": 3465, "size": [2, 1, 1], "entities": [], "palette": [{ "Name": "minecraft:oak_planks" }, { "Name": "minecraft:oak_stairs", "Properties": { "half": "top", "facing": "east" } }, { "Name": "minecraft:structure_void" }],
            "blocks": [{ "pos": [0, 0, 0], "state": 0 }, { "pos": [1, 0, 0], "state": 1 }, { "pos": [9, 9, 9], "state": 1 }, { "pos": [-1, 0, 0], "state": 1 }, { "pos": [0, 0, 0], "state": 77 }] });
        let p = structure(&fastnbt::to_bytes(&nbt).unwrap()).unwrap();
        assert_eq!((p.size, p.at), ([12, 5, 11], [6, 2, 8]));
        let out = blocks(&p);
        let name = |x: usize, y: usize, z: usize| p.palette[out[(y * 11 + z) * 12 + x] as usize].as_str();
        assert_eq!((name(5, 2, 5), name(6, 2, 5), name(6, 2, 8), name(0, 1, 0)), ("minecraft:oak_planks", "minecraft:oak_stairs~te", "minecraft:air", "minecraft:grass_block"));

        // WorldEdit: names with their properties, and numbers of one or two bytes
        let schem = nbt!({ "Version": 2, "Width": 2i16, "Height": 1i16, "Length": 2i16, "Palette": { "minecraft:air": 0, "minecraft:oak_slab[type=top,waterlogged=false]": 200, "minecraft:stone": 1 }, "BlockData": fastnbt::ByteArray::new(vec![0, -56, 1, 1, 0]) });
        let p = structure(&fastnbt::to_bytes(&schem).unwrap()).unwrap();
        let out = blocks(&p);
        let name = |x: usize, y: usize, z: usize| p.palette[out[(y * 12 + z) * 12 + x] as usize].as_str();
        assert_eq!((name(5, 2, 5), name(6, 2, 5), name(5, 2, 6), name(6, 2, 6)), ("minecraft:air", "minecraft:oak_slab~t", "minecraft:stone", "minecraft:air"));

        let big = nbt!({ "size": [55, 1, 1], "palette": [{ "Name": "minecraft:stone" }], "blocks": [] });
        assert!(structure(&fastnbt::to_bytes(&big).unwrap()).err().unwrap().contains("55 × 1 × 1"));
        assert!(structure(b"nope").is_err() && structure(&fastnbt::to_bytes(&nbt!({ "x": 1 })).unwrap()).is_err());
    }

    #[test]
    fn reads_the_seed_and_what_was_done() {
        let dir = std::env::temp_dir().join(format!("cf-facts-{}", std::process::id()));
        fs::create_dir_all(dir.join("stats")).unwrap();
        let data = nbt!({ "Data": { "LevelName": "Mine", "LastPlayed": 5i64, "WorldGenSettings": { "seed": -6354528715374607000i64 }, "Player": { "XpLevel": 31, "Pos": [1.5, 64.0, -2.5], "Dimension": "minecraft:overworld" } } });
        let mut z = flate2::write::GzEncoder::new(fs::File::create(dir.join("level.dat")).unwrap(), flate2::Compression::fast());
        z.write_all(&fastnbt::to_bytes(&data).unwrap()).unwrap();
        z.finish().unwrap();
        fs::write(dir.join("stats/a.json"), r#"{"stats":{"minecraft:custom":{"minecraft:play_time":144000,"minecraft:deaths":2,"minecraft:walk_one_cm":250000},"minecraft:mined":{"minecraft:stone":10,"minecraft:diamond_ore":40}}}"#).unwrap();
        fs::write(dir.join("stats/b.json"), r#"{"stats":{"minecraft:custom":{"minecraft:play_time":5}}}"#).unwrap();
        fs::write(dir.join("stats/c.json"), "broken").unwrap();
        let w = info("b", &dir).unwrap();
        assert_eq!((w.seed.as_str(), w.facts.level, w.facts.hours, w.facts.mined, w.facts.deaths, w.facts.km), ("-6354528715374607000", 31, 2, 50, 2, 2));
        assert_eq!(w.facts.top[0], TopItem { item: "minecraft:diamond_ore".into(), count: 40 });
        fs::remove_dir_all(&dir).unwrap();
    }

    /// Tries a real world: CF_WORLD=<world folder> CF_OUT=<json file> cargo test real_world -- --ignored
    #[test]
    #[ignore]
    fn real_world() {
        let dir = PathBuf::from(std::env::var("CF_WORLD").unwrap());
        let w = info("x", &dir).unwrap();
        let t = std::time::Instant::now();
        let p = cut(&region_dir(&dir, &w.dimension).unwrap(), w.at, 24).unwrap();
        println!("seed {} facts {:?}", !w.seed.is_empty(), w.facts);
        println!("{:?} kinds {} text {} bytes", t.elapsed(), p.palette.len(), p.blocks.len());
        fs::write(std::env::var("CF_OUT").unwrap(), serde_json::to_string(&p).unwrap()).unwrap();
    }

    #[test]
    fn stays_inside_the_saves_folder() {
        for bad in ["..", "../x", "a/b", "", "/x"] {
            assert!(world_dir("b", bad).is_err(), "{bad}");
        }
        assert!(region_dir(Path::new("w"), "x:../../y").is_err());
        assert!(region_dir(Path::new("w"), "x:/y").is_err());
        assert!(region_dir(Path::new("w"), "mod:moon/far").is_ok());
        assert!(hides("minecraft:stone") && hides("minecraft:grass_block") && !hides("minecraft:oak_leaves") && !hides("create:shaft"));
    }
}

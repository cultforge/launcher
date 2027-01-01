/* Worlds made of blocks, weather and the shader pass for space.js.
   cultWorld(d): { group, solid(x, y, z), lights, own, tick(t, dt, cam) }; cultLook(gl): { set(values), on, render(scene, cam, t, sun) }. */
(() => {
  const T = window.THREE;
  /* --------------------------------------------------------------- colours and shapes, by block name */
  const DYE = { light_blue: "#3aafd9", light_gray: "#8e8e86", white: "#e9ecec", orange: "#f07613", magenta: "#bd44b3", yellow: "#f8c527", lime: "#70b919", pink: "#ed8dac", gray: "#3e4447", cyan: "#158991", purple: "#792aac", blue: "#35399d", brown: "#724728", green: "#546d1b", red: "#a12722", black: "#1b1b1f" };
  const WOOD = { dark_oak: "#4a3018", pale_oak: "#e3d9d5", spruce: "#755632", birch: "#c4b37b", jungle: "#a0734f", acacia: "#a85a32", mangrove: "#763631", cherry: "#e2b3ac", bamboo: "#c2ad50", crimson: "#6a344b", warped: "#2b6963", oak: "#a2834f" };
  const LEAF = { cherry: "#f0a8cb", spruce: "#3f6b45", birch: "#7f9f4c", jungle: "#47803a", mangrove: "#4f8f2e", azalea: "#6b8a35", dark_oak: "#3f7428", acacia: "#5f8f2c", pale_oak: "#7c857a" };
  const PLAIN = [
    [/grass_block|moss|lily|vine|cactus|melon|bush|kelp|seagrass/, "#56913c"], [/podzol|mycelium|farmland|rooted|^dirt|coarse|mud|path/, "#7b5837"], [/sandstone|^sand|suspicious_sand|end_stone/, "#dcd2a0"], [/red_sand/, "#bb6521"], [/gravel|andesite|^stone|cobble|furnace|smoker|observer|dispenser|dropper|lodestone|stonecutter/, "#7e7e82"],
    [/deepslate|basalt|blackstone|coal_block|anvil|netherite/, "#3b3a40"], [/granite/, "#95674f"], [/diorite|calcite|quartz|iron_block|snow|powder|bone|sea_lantern|beacon/, "#ece9e4"], [/tuff/, "#6c6d66"], [/nether_brick/, "#331a1f"], [/netherrack|nether_wart|red_mushroom/, "#7a2f2f"], [/soul/, "#51402f"], [/brick|terracotta/, "#985d49"], [/prismarine|diamond/, "#63b0a4"], [/purpur|chorus/, "#a77ba7"],
    [/obsidian/, "#1b1428"], [/amethyst/, "#8d67cc"], [/gold|raw_gold|hay|honey|bee|sponge|glowstone|shroomlight|froglight/, "#e3b043"], [/copper/, "#c06b4f"], [/emerald|slime/, "#45c468"], [/lapis/, "#2a56a8"], [/redstone|tnt/, "#b3281b"], [/ice/, "#91b7f5"], [/bookshelf|barrel|chest|crafting|loom|lectern|composter|note_block|jukebox|campfire|fletching|cartography|ladder/, "#8d6a3c"], [/clay/, "#a1a6b3"], [/concrete|wool/, "#cfd5d6"],
  ];
  const keyed = (table, id, otherwise) => { for (const k in table) if (id.startsWith(k + "_") || id.includes("_" + k + "_")) return table[k]; return otherwise; };
  const hash = (s) => { let h = 7; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };
  const colour = (id) => {
    if (/leaves/.test(id)) return keyed(LEAF, id, "#4c8531");
    const dyed = /wool|concrete|terracotta|glass|carpet|bed$|candle|shulker|banner/.test(id) && keyed(DYE, id, "");
    if (dyed) return dyed;
    if (/_(log|wood|stem|hyphae)$/.test(id)) return "#" + new T.Color(keyed(WOOD, id, "#6d5433")).multiplyScalar(id.startsWith("birch") ? 1.1 : 0.62).getHexString();
    if (/glass/.test(id)) return "#cfe6ee";
    for (const [re, c] of PLAIN) if (re.test(id)) return c;
    return keyed(WOOD, id, "") || "#" + new T.Color().setHSL((hash(id) % 360) / 360, 0.16, 0.42).getHexString(); // another mod's block
  };
  const PLANT = /^(short_|tall_)?grass$|fern|sapling|tulip|orchid|poppy|dandelion|allium|bluet|daisy|lilac|peony|rose|cornflower|wheat|carrots|potatoes|beetroots|roots|sprouts|sugar_cane|mushroom$|fungus|dead_bush|cobweb|amethyst_cluster|_bud$|coral(_fan)?$|^fire|soul_fire|berry_bush|dripleaf|seagrass|kelp|stem$/;
  const NOTHING = /(^|_)(air|button|lever|tripwire|tripwire_hook|sign|wire|barrier|light|void|moving_piston|structure_void|vine|lichen|head|skull)$|portal/;
  const GLOW = /lava|glowstone|shroomlight|sea_lantern|froglight|lantern|torch|campfire|^fire|soul_fire|magma|end_rod|beacon|lit_pumpkin|jack_o|candle|crystal/;
  const LAMP = (id) => (/soul/.test(id) ? "#4fd8ff" : /sea_lantern|beacon|end_rod/.test(id) ? "#cfe9ff" : /crystal/.test(id) ? "#d58bff" : "#ffa64d");
  const SIDE = { n: [0, 0, 1, 0.19], s: [0, 0.81, 1, 1], w: [0, 0, 0.19, 1], e: [0.81, 0, 1, 1] }, OPP = { n: "s", s: "n", e: "w", w: "e" };
  const panel = (f) => { const [a, b, c, e] = SIDE[OPP[f]] || SIDE.n; return [[a, 0, b, c, 1, e]]; };
  const shape = (id, tail) => {
    if (NOTHING.test(id)) return null;
    if (/_slab$/.test(id)) return tail === "t" ? [[0, 0.5, 0, 1, 1, 1]] : tail === "b" ? [[0, 0, 0, 1, 0.5, 1]] : "cube";
    if (/_stairs$/.test(id)) { const up = tail[0] === "t", b = { n: [0, 0, 1, 0.5], s: [0, 0.5, 1, 1], w: [0, 0, 0.5, 1], e: [0.5, 0, 1, 1] }[tail[1]] || [0, 0, 1, 0.5]; return [up ? [0, 0.5, 0, 1, 1, 1] : [0, 0, 0, 1, 0.5, 1], [b[0], up ? 0 : 0.5, b[1], b[2], up ? 0.5 : 1, b[3]]]; }
    if (/trapdoor$/.test(id)) return tail[0] === "o" ? panel(tail[1]) : tail === "t" ? [[0, 0.81, 0, 1, 1, 1]] : [[0, 0, 0, 1, 0.19, 1]];
    if (/_door$|ladder$/.test(id)) return panel(tail);
    if (PLANT.test(id)) return "cross";
    if (/carpet$|rail$|plate$|petals$|lily_pad|repeater|comparator/.test(id)) return [[0, 0, 0, 1, 0.06, 1]];
    if (id === "snow") return [[0, 0, 0, 1, 0.13, 1]];
    if (/torch$|candle$|end_rod|lightning_rod|chain$/.test(id)) return [[0.43, 0, 0.43, 0.57, 0.62, 0.57]];
    if (/lantern$/.test(id) && !/sea/.test(id)) return [[0.31, 0, 0.31, 0.69, 0.5, 0.69]];
    if (/campfire$/.test(id)) return [[0.05, 0, 0.05, 0.95, 0.42, 0.95]];
    if (/_wall$/.test(id)) return [[0.25, 0, 0.25, 0.75, 1, 0.75]];
    if (/fence|pane$|bars$|flower_pot|bamboo$/.test(id)) return [[0.375, 0, 0.375, 0.625, 1, 0.625]];
    if (/chest$/.test(id)) return [[0.06, 0, 0.06, 0.94, 0.88, 0.94]];
    if (/_bed$/.test(id)) return [[0, 0.1, 0, 1, 0.56, 1]];
    if (/crystal/.test(id)) return [[0.25, 0.1, 0.25, 0.75, 0.9, 0.75]];
    return "cube";
  };

  /* --------------------------------------------------------------- blocks to triangles */
  let seed = 11;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const FACES = [ // normal, then the two directions along the face
    [[1, 0, 0], [0, 0, -1], [0, 1, 0]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0]], [[0, 1, 0], [1, 0, 0], [0, 0, -1]], [[0, -1, 0], [1, 0, 0], [0, 0, 1]], [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [-1, 0, 0], [0, 1, 0]],
  ], LIGHT = [0.78, 0.78, 1, 0.5, 0.88, 0.88];
  /** What somebody who walks needs to know: full() is inside something firm, floor() the top of what is below. */
  const walls = ([ox, oy, oz], w, h, l, kind) => {
    const full = (x, y, z) => { const a = x - ox, b = y - oy, c = z - oz, i = Math.floor(a), j = Math.floor(b), k = Math.floor(c); return b >= 0 && b < h && kind(i, j, k).firm.some((q) => a - i >= q[0] && a - i <= q[3] && b - j >= q[1] && b - j < q[4] && c - k >= q[2] && c - k <= q[5]); };
    return { full, low: oy, wet: (x, y, z) => kind(Math.floor(x - ox), Math.floor(y - oy), Math.floor(z - oz)).wet, inside: (x, z) => x > ox + 0.35 && z > oz + 0.35 && x < ox + w - 0.35 && z < oz + l - 0.35, floor: (x, y, z) => { for (let q = Math.ceil(y * 4) / 4; q > y - 8; q -= 0.25) if (full(x, q - 0.1, z)) return q; return y - 1; } };
  };
  const build = ({ size: [w, h, l], at, palette, cells, pictures }) => {
    const kinds = palette.map((full) => {
      const [name, tail = ""] = full.split("~"), id = name.slice(name.indexOf(":") + 1), s = shape(id, tail);
      const wet = /^(water|bubble_column)$/.test(id), see = wet || /glass|^ice$/.test(id), leafy = /leaves/.test(id);
      const firm = !s || s === "cross" || wet || /carpet|rail|plate|petals|lily_pad|_door$|ladder$|torch|candle|chain|sugar_cane/.test(id) || (/trapdoor$/.test(id) && tail[0] === "o") ? [] : s === "cube" ? [[0, 0, 0, 1, 1, 1]] : s.filter((b) => b[4] - b[1] > 0.15 || b[4] === 1);
      return { id, s, firm, wet, leafy, hides: s === "cube" && !see && !leafy, layer: wet || see ? 1 : GLOW.test(id) ? 2 : 0, lamp: GLOW.test(id) && !/lava|magma/.test(id) ? LAMP(id) : "" };
    });
    // every kind gets two tiles, its side and its top
    const rows = Math.ceil(palette.length / 8), c = document.createElement("canvas"), g = c.getContext("2d");
    c.width = 256; c.height = rows * 16;
    const map = new T.CanvasTexture(c); map.magFilter = map.minFilter = T.NearestFilter; map.generateMipmaps = false; map.colorSpace = T.SRGBColorSpace;
    const tone = new T.Color(), px = (x, y, hex, k) => { tone.set(hex).convertLinearToSRGB(); g.fillStyle = `rgb(${tone.r * 255 * k} ${tone.g * 255 * k} ${tone.b * 255 * k})`; g.fillRect(x, y, 1, 1); };
    kinds.forEach(({ id, leafy, s }, i) => {
      const main = id === "water" ? "#3a6fd0" : /lava/.test(id) ? "#ff7a1f" : GLOW.test(id) && !/magma|campfire/.test(id) ? LAMP(id) : /magma/.test(id) ? "#a8401c" : s === "cross" ? (/poppy|red_tulip|rose/.test(id) ? "#d4352b" : /dandelion/.test(id) ? "#f4d03a" : /fungus|nether_sprouts|crimson/.test(id) ? "#a5303a" : /warped/.test(id) ? "#1ba39a" : /coral|allium|lilac|peony/.test(id) ? "#c77bd6" : "#5b9a3c") : colour(id);
      for (const top of [0, 1]) for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
        const ox = (i % 8) * 32 + top * 16 + x, oy = ((i / 8) | 0) * 16 + y; let k = 0.9 + rnd() * 0.2, hex = main;
        if (/planks|slab|stairs|barrel|crafting|bookshelf|door/.test(id) && /planks|barrel|crafting|book|door/.test(id + (keyed(WOOD, id, "") ? "planks" : ""))) k = (y % 4 === 3 ? 0.78 : 0.95) + rnd() * 0.08;
        else if (/brick|tiles/.test(id)) k = y % 4 === 3 || (x + ((y >> 2) % 2) * 4) % 8 === 7 ? 0.74 : 0.94 + rnd() * 0.1;
        else if (/_(log|stem)$/.test(id)) { if (top) { hex = keyed(WOOD, id, "#a2834f"); k = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5)) % 3 < 1 ? 0.82 : 1; } else k = 0.84 + ((x * 7) % 5) * 0.07 + rnd() * 0.06; }
        else if (/cobble/.test(id)) k = 0.8 + ((hash(`${x >> 2}${y >> 2}`) % 5) / 5) * 0.34 + rnd() * 0.06;
        if (id === "grass_block" && !top && y > 3 + (hash("g" + x) % 3)) hex = "#7b5837";
        if (leafy && rnd() < 0.2) continue;
        if (/glass/.test(id) && x > 0 && y > 0 && x < 15 && y < 15 && (x + y) % 9 > 1) { g.fillStyle = "rgb(200 225 235 / .22)"; g.fillRect(ox, oy, 1, 1); continue; }
        if (s === "cross" && !(/grass|fern|wheat|cane|kelp|roots|sprouts|fire/.test(id) ? (x * 5 + 3) % 4 === 0 || ((x * 3) % 5 === 1 && y > 6) : y > 7 ? x > 6 && x < 9 : Math.hypot(x - 7.5, y - 5) < 3)) continue;
        if (s === "cross" && y > 7 && !/fire/.test(id)) hex = "#4a8a36";
        if (/petals/.test(id) && rnd() < 0.55) continue;
        px(ox, oy, hex, k);
      }
      if (pictures?.[i]) { const im = new Image(); im.crossOrigin = "anonymous"; im.onload = () => { const q = document.createElement("canvas"); q.width = q.height = 16; const r = q.getContext("2d", { willReadFrequently: true }); r.imageSmoothingEnabled = false; r.drawImage(im, 0, 0, 16, 16); const a = r.getImageData(0, 0, 16, 16).data; for (let n = 3; n < a.length; n += 4) if (a[n] < 255) return; for (const t of id === "grass_block" ? [] : [0, 16]) g.drawImage(q, (i % 8) * 32 + t, ((i / 8) | 0) * 16); map.needsUpdate = true; }; im.src = pictures[i]; }
    });
    const get = (x, y, z) => (x < 0 || y < 0 || z < 0 || x >= w || y >= h || z >= l ? 0 : cells[(y * l + z) * w + x]), dark = (x, y, z) => (kinds[get(x, y, z)].hides ? 1 : 0);
    const out = [0, 1, 2].map(() => ({ p: [], u: [], c: [], i: [] })), lamps = [];
    const quad = (o, pts, tile, uv, shades) => { const n = o.p.length / 3; pts.forEach((p, k) => { o.p.push(p[0], p[1], p[2]); o.u.push(((tile % 16) * 16 + 0.3 + uv[k][0] * 15.4) / 256, 1 - (((tile >> 4) * 16) + 0.3 + (1 - uv[k][1]) * 15.4) / c.height); const s = shades[k]; o.c.push(s, s, s); }); if (shades[0] + shades[2] < shades[1] + shades[3]) o.i.push(n + 1, n + 2, n + 3, n + 1, n + 3, n); else o.i.push(n, n + 1, n + 2, n, n + 2, n + 3); };
    for (let y = 0; y < h; y++) for (let z = 0; z < l; z++) for (let x = 0; x < w; x++) {
      const at0 = get(x, y, z), k = kinds[at0];
      if (!k.s) continue;
      if (k.lamp) lamps.push([x + 0.5, y + 0.6, z + 0.5, k.lamp]);
      const o = out[k.layer], tile = at0 * 2;
      if (k.s === "cross") { const s = [0.7, 0.7, 1, 1], uv = [[0, 0], [1, 0], [1, 1], [0, 1]]; for (const [a, b] of [[0.1, 0.9], [0.9, 0.1]]) { const p = [[x + 0.1, y, z + a], [x + 0.9, y, z + b], [x + 0.9, y + 1, z + b], [x + 0.1, y + 1, z + a]]; quad(o, p, tile, uv, s); quad(o, [p[1], p[0], p[3], p[2]], tile, uv, s); } continue; }
      for (const b of k.s === "cube" ? [[0, 0, 0, 1, k.wet && kinds[get(x, y + 1, z)].id !== "water" ? 0.88 : 1, 1]] : k.s) FACES.forEach(([n, a, v], f) => {
        const axis = n[0] ? 0 : n[1] ? 1 : 2, edge = n[axis] > 0 ? b[axis + 3] === 1 : b[axis] === 0, near = get(x + n[0], y + n[1], z + n[2]);
        if (edge && (kinds[near].hides || (k.s === "cube" && near === at0 && !k.leafy))) return;
        if (edge && n[1] < 0 && y === 0) return; // nobody looks at the underside of the cut
        const pts = [], uv = [], sh = [];
        for (const [s, t] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
          const q = [0, 1, 2].map((i) => { const on = n[i] ? n[i] > 0 : a[i] ? (a[i] > 0 ? s : 1 - s) : v[i] > 0 ? t : 1 - t; return b[i + (on ? 3 : 0)]; });
          pts.push([x + q[0], y + q[1], z + q[2]]);
          const along = (d) => { const i = d[0] ? 0 : d[1] ? 1 : 2; return d[i] > 0 ? q[i] : 1 - q[i]; };
          uv.push([along(a), along(v)]);
          let ao = 0;
          if (edge && k.layer === 0) { const s1 = s ? 1 : -1, t1 = t ? 1 : -1, p = [x + n[0], y + n[1], z + n[2]], side = dark(...p.map((e, i) => e + a[i] * s1)), other = dark(...p.map((e, i) => e + v[i] * t1)); ao = side && other ? 3 : side + other + dark(...p.map((e, i) => e + a[i] * s1 + v[i] * t1)); }
          sh.push(k.layer === 2 ? 1 : LIGHT[f] * (1 - ao * 0.19));
        }
        quad(o, pts, tile + (axis === 1 ? 1 : 0), uv, sh);
      });
    }
    const group = new T.Group(), origin = [-at[0] - 0.5, -at[1], -at[2] - 0.5];
    const meshes = out.map((o, i) => {
      if (!o.i.length) return null;
      const q = new T.BufferGeometry(); q.setAttribute("position", new T.Float32BufferAttribute(o.p, 3)); q.setAttribute("uv", new T.Float32BufferAttribute(o.u, 2)); q.setAttribute("color", new T.Float32BufferAttribute(o.c, 3)); q.setIndex(o.i); q.computeVertexNormals();
      const m = new T.Mesh(q, i === 1 ? new T.MeshLambertMaterial({ map, vertexColors: true, transparent: true, opacity: 0.72, depthWrite: false, side: T.DoubleSide }) : i === 2 ? new T.MeshBasicMaterial({ map, vertexColors: true, alphaTest: 0.5 }) : new T.MeshLambertMaterial({ map, vertexColors: true, alphaTest: 0.5 }));
      m.position.set(...origin); m.castShadow = i === 0; m.receiveShadow = i < 2; m.raycast = () => {}; group.add(m); return m;
    });
    lamps.forEach((p) => { for (const i of [0, 1, 2]) p[i] += origin[i]; });
    lamps.sort((a, b) => Math.hypot(a[0], a[1], a[2]) - Math.hypot(b[0], b[1], b[2]));
    return { group, lamps, water: meshes[1], hot: meshes[2], ...walls(origin, w, h, l, (x, y, z) => kinds[get(x, y, z)]), solid: (x, y, z) => { const k = kinds[get(Math.floor(x - origin[0]), Math.floor(y - origin[1]), Math.floor(z - origin[2]))]; return k.s === "cube" && !k.wet; } };
  };

  /* --------------------------------------------------------------- the ready-made worlds: islands in the sky */
  const made = (kind) => {
    seed = 20270102;
    const S = 61, H = 34, M = 30, G = 13, palette = ["minecraft:air"], cells = new Uint8Array(S * S * H), id = (n) => { let i = palette.indexOf("minecraft:" + n); if (i < 0) i = palette.push("minecraft:" + n) - 1; return i; };
    const put = (x, y, z, n, keep) => { const a = ((y + G) * S + z + M) * S + x + M; if (Math.abs(x) > M || Math.abs(z) > M || y + G < 0 || y + G >= H || (keep && cells[a])) return; cells[a] = n ? id(n) : 0; };
    const grid = Array.from({ length: 400 }, rnd), val = (x, z) => grid[(((x % 20) + 20) % 20) * 20 + (((z % 20) + 20) % 20)], ease = (t) => t * t * (3 - 2 * t);
    const noise = (x, z) => { const a = Math.floor(x), b = Math.floor(z), u = ease(x - a), v = ease(z - b); return (val(a, b) * (1 - u) + val(a + 1, b) * u) * (1 - v) + (val(a, b + 1) * (1 - u) + val(a + 1, b + 1) * u) * v; };
    const K = { cherry: ["grass_block", "dirt", "stone", 6], nether: ["netherrack", "netherrack", "blackstone", 9], end: ["end_stone", "end_stone", "end_stone", 4], snow: ["snow_block", "dirt", "stone", 8], beach: ["grass_block", "sand", "sandstone", 4] }[kind], ground = new Map();
    for (let z = -M; z <= M; z++) for (let x = -M; x <= M; x++) {
      const r = Math.hypot(x, z * 1.02), rim = 27 + noise(x / 4 + 9, z / 4) * 3;
      if (r > rim) continue;
      const far = ease(Math.min(1, Math.max(0, (r - 7) / 9))), back = z > 4 && Math.abs(x) < 12 ? 0.25 : 1; // low in front of the camera
      let y = Math.round((noise(x / 7, z / 7) * 0.7 + noise(x / 3, z / 3) * 0.3 - 0.28) * K[3] * far * back);
      const pond = kind !== "end" && Math.hypot(x + 9, (z + 3) * 1.2) < 4.6 + noise(x / 2, z / 2), sea = kind === "beach" && (x > 8 || z < -9);
      if (sea || pond) y = -2 - (sea ? 1 : 0); else if (y < 0) y = 0;
      const deep = Math.max(2, Math.round((1 - r / rim) * 11 + noise(x / 3, z / 3 + 5) * 3));
      for (let d = 0; d <= deep; d++) { let n = d === 0 ? K[0] : d < 3 ? K[1] : K[2]; if (kind === "beach" && d < 2 && (y < 1 || r > 20)) n = "sand"; if (kind === "nether" && d === 0 && noise(x / 5 + 3, z / 5) > 0.66) n = "soul_sand"; if (kind === "nether" && rnd() < 0.03) n = "magma_block"; put(x, y - 1 - d, z, n); }
      if (sea || pond) for (let k = y; k < 0; k++) put(x, k, z, kind === "nether" ? "lava" : kind === "snow" ? (k === -1 ? "ice" : "water") : "water");
      else ground.set(x * 100 + z, y);
      if (sea || pond || r < 2.2) continue;
      const q = rnd();
      if (kind === "cherry") { if (q < 0.16) put(x, y, z, "pink_petals"); else if (q < 0.27) put(x, y, z, "short_grass"); else if (q < 0.29) put(x, y, z, "allium"); }
      if (kind === "beach" && K[0] === "grass_block" && y > 0 && r < 20 && q < 0.14) put(x, y, z, q < 0.02 ? "dandelion" : "short_grass");
      if (kind === "nether" && q < 0.07) put(x, y, z, q < 0.03 ? "crimson_fungus" : "crimson_roots");
      if (kind === "snow" && r > 9 && q < 0.02) put(x, y, z, "fern");
    }
    const top = (x, z) => ground.get(x * 100 + z), blob = (x, y, z, r, n, flat = 1) => { for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) for (let c = -r; c <= r; c++) if (Math.hypot(a, b * flat, c) < r + rnd() * 0.5 - 0.2) put(x + a, y + b, z + c, n, true); };
    const trees = (list, grow) => list.forEach(([x, z]) => { const y = top(x, z); if (y !== undefined) grow(x, y, z); });
    if (kind === "cherry") {
      trees([[-5, -10], [7, -8], [14, -2], [-15, 4], [1, -18], [-14, -13], [16, -13], [12, 10], [-11, 13]], (x, y, z) => { const h = 5 + ((rnd() * 3) | 0), lean = rnd() < 0.5 ? -1 : 1; for (let k = 0; k < h; k++) put(x + (k > 3 ? lean : 0), y + k, z, "cherry_log"); blob(x + lean, y + h, z, 3, "cherry_leaves", 1.5); blob(x - lean * 2, y + h - 1, z + 1, 2, "cherry_leaves", 1.4); for (let k = 0; k < 5; k++) put(x + lean + ((rnd() * 5) | 0) - 2, y + h - 2, z + ((rnd() * 5) | 0) - 2, "cherry_leaves", true); });
      for (const [x, z] of [[-4, 3], [5, -4], [9, 4]]) { const y = top(x, z) ?? 0; put(x, y, z, "spruce_fence"); put(x, y + 1, z, "lantern"); }
    }
    if (kind === "snow") {
      trees([[-6, -9], [6, -12], [-13, 5], [15, 4], [-17, -7], [0, -17], [11, 12], [-10, 14], [19, -8]], (x, y, z) => { const h = 7 + ((rnd() * 4) | 0); for (let k = 0; k < h; k++) put(x, y + k, z, "spruce_log"); for (let k = 2; k <= h; k++) { const r = Math.max(0, ((h - k) % 3) + (k < h - 4 ? 1 : 0)); for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) if (Math.abs(a) + Math.abs(b) <= r + 1) { put(x + a, y + k, z + b, "spruce_leaves", true); if (rnd() < 0.5) put(x + a, y + k + 1, z + b, "snow", true); } } put(x, y + h + 1, z, "snow", true); });
      const x0 = 8, z0 = -7, y = Math.max(top(8, -7) ?? 0, top(12, -4) ?? 0); // a small cabin with the lights on
      for (let a = 0; a < 6; a++) for (let b = 0; b < 5; b++) { for (let k = -3; k < 0; k++) put(x0 + a, y + k, z0 + b, "cobblestone"); for (let k = 0; k < 4; k++) { const wall = a === 0 || b === 0 || a === 5 || b === 4, post = (a === 0 || a === 5) && (b === 0 || b === 4); put(x0 + a, y + k, z0 + b, !wall ? "" : post ? "spruce_log" : k === 1 && (a === 2 || a === 3 || b === 2) ? "shroomlight" : k < 2 && b === 4 && a === 4 ? "" : "spruce_planks"); } }
      for (let k = 0; k < 4; k++) for (let a = -1; a < 7; a++) { put(x0 + a, y + 4 + k, z0 - 1 + k, "dark_oak_planks"); put(x0 + a, y + 4 + k, z0 + 5 - k, "dark_oak_planks"); put(x0 + a, y + 5 + k, z0 - 1 + k, "snow", true); put(x0 + a, y + 5 + k, z0 + 5 - k, "snow", true); }
    }
    if (kind === "nether") {
      for (const [x, z, h] of [[-5, -12, 9], [6, -9, 6], [13, -6, 11], [-16, -10, 12], [-17, 6, 7], [17, 7, 8], [2, -20, 13]]) for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) { const y = top(x + a, z + b) ?? 0, t = h - Math.abs(a) * 2 - Math.abs(b) * 2 + ((rnd() * 3) | 0); for (let k = 0; k < t; k++) put(x + a, y + k, z + b, "basalt"); if (!a && !b) put(x, y + t, z, "shroomlight"); }
      trees([[-11, 9], [10, -15], [-9, -18], [19, -1]], (x, y, z) => { for (let k = 0; k < 6; k++) put(x, y + k, z, "crimson_stem"); blob(x, y + 6, z, 3, "nether_wart_block", 2.2); put(x + 1, y + 5, z + 1, "shroomlight"); put(x - 2, y + 5, z, "shroomlight"); });
      for (const [x, z] of [[3, -5], [-4, 4]]) { put(x, top(x, z) ?? 0, z, "soul_lantern"); }
    }
    if (kind === "end") {
      for (const [x, z, h, r] of [[-7, -12, 12, 2], [9, -14, 16, 2], [17, -3, 10, 2], [-18, -2, 14, 2], [1, -22, 18, 3]]) { const y = (top(x, z) ?? 0) - 1; for (let k = 0; k < h; k++) for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) if (Math.hypot(a, b) < r + 0.3) put(x + a, y + k, z + b, "obsidian"); put(x, y + h + 1, z, "end_crystal"); put(x, y + h, z, "bedrock_blackstone"); }
      trees([[5, -6], [-12, 8], [13, 9], [-4, -17]], (x, y, z) => { const grow = (a, b, c, n) => { for (let k = 0; k < 3; k++) put(a, b + k, c, "chorus_plant"); if (!n) return put(a, b + 3, c, "purpur_block"); for (const [i, j] of rnd() < 0.5 ? [[1, 0], [-1, 0]] : [[0, 1], [0, -1]]) { put(a + i, b + 2, c + j, "chorus_plant"); grow(a + i, b + 3, c + j, n - 1); } }; grow(x, y, z, 2); });
      for (const [x, z] of [[-4, -4], [4, 4]]) put(x, top(x, z) ?? 0, z, "end_rod");
    }
    if (kind === "beach") {
      trees([[-5, -7], [6, -5], [-14, 3], [-8, 12], [-17, -8], [4, 14]], (x, y, z) => { const h = 7 + ((rnd() * 2) | 0), s = x < 0 ? 1 : -1; for (let k = 0; k < h; k++) put(x + (k > 3 ? s : 0) + (k > 5 ? s : 0), y + k, z, "jungle_log"); const a = x + s * 2, b = y + h; put(a, b, z, "jungle_leaves"); for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) for (let k = 1; k < 5; k++) put(a + i * k, b - (k > 2 ? k - 2 : 0), z + j * k, "jungle_leaves", true); });
      for (let k = 0; k < 9; k++) { put(9 + k, 0, 2, "oak_planks"); put(9 + k, 0, 3, "oak_planks"); if (k % 4 === 3) { put(9 + k, 1, 1, "oak_fence"); put(9 + k, 2, 1, "lantern"); put(9 + k, 0, 1, "oak_log"); } }
    }
    return { size: [S, H, S], at: [M, G, M], palette, cells };
  };
  /* --------------------------------------------------------------- sky, light and weather */
  const SKY = { // top, horizon, sun colour, its strength, light from everywhere, how many stars, height of the sun
    day: ["#2b66ab", "#8db4d8", "#fff1d6", 2.7, 1.25, 0, 0.9], sunset: ["#1a1c46", "#e8784a", "#ffb07a", 2.3, 0.7, 0.35, 0.32], night: ["#02030a", "#101c40", "#a8c0ff", 0.8, 0.4, 1, 0.75],
    nether: ["#140305", "#4a130d", "#ff8a4f", 1.1, 0.75, 0, 0.9], end: ["#07030d", "#2a1740", "#cdb4ff", 0.75, 0.5, 1, 0.8],
  };
  const unpack = async (b64) => new Uint8Array(await new Response(new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))]).stream().pipeThrough(new DecompressionStream("deflate"))).arrayBuffer());

  window.cultWorld = async (d, scene) => {
    const own = d.world === "build";
    const v = own ? build({ ...d.build, cells: await unpack(d.build.blocks) }) : build(made(d.world));
    const top = { value: new T.Color() }, low = { value: new T.Color() };
    const dome = new T.Mesh(new T.SphereGeometry(70, 24, 16), new T.ShaderMaterial({ side: T.BackSide, depthWrite: false, fog: false, uniforms: { top, low }, vertexShader: "varying vec3 v; void main(){ v = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }", fragmentShader: "uniform vec3 top; uniform vec3 low; varying vec3 v; void main(){ gl_FragColor = vec4(mix(low, top, smoothstep(-.12, .5, v.y)), 1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}" }));
    dome.renderOrder = -2; dome.raycast = () => {}; v.group.add(dome);
    const sun = new T.DirectionalLight("#fff", 2); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0008; sun.shadow.normalBias = 0.04;
    Object.assign(sun.shadow.camera, { left: -22, right: 22, top: 22, bottom: -22, near: 1, far: 90 });
    const disc = new T.Mesh(new T.PlaneGeometry(5, 5), new T.MeshBasicMaterial({ fog: false, toneMapped: false, transparent: true })), air = new T.HemisphereLight("#fff", "#554a44", 1); disc.raycast = () => {};
    v.group.add(sun, sun.target, disc, air);
    const near = []; for (const l of v.lamps) if (near.length < 4 && near.every((n) => Math.hypot(n[0] - l[0], n[2] - l[2]) > 3)) near.push(l);
    const lights = near.map(([x, y, z, c], i) => { const p = new T.PointLight(c, 9, 9, 1.5); p.position.set(x, y + 0.3, z); v.group.add(p); return [p, i]; });
    const mix = new T.Color(), fixed = SKY[d.world];
    // d.time is read every frame: a look may change it
    const key = (a, b, k, t) => {
      const A = SKY[a] || a, B = SKY[b] || b, num = (i) => A[i] + (B[i] - A[i]) * k, arc = t * 0.02;
      top.value.set(A[0]).lerp(mix.set(B[0]), k); low.value.set(A[1]).lerp(mix.set(B[1]), k); sun.color.set(A[2]).lerp(mix.set(B[2]), k);
      sun.intensity = num(3) * (d.weather === "clear" ? 1 : 0.55); air.intensity = num(4); v.stars = num(5) * (d.weather === "clear" ? 1 : 0.2); air.color.copy(top.value).lerp(mix.set("#fff"), 0.72);
      const up = num(6); sun.position.set(-Math.cos(arc + 1.1) * 30, up * 38, -Math.sin(arc + 0.9) * 22 * (d.world === "nether" ? -1 : 1) + (up > 0.5 ? 26 : 0));
      disc.position.copy(sun.position).setLength(62); disc.visible = !fixed; disc.material.color.copy(sun.color).multiplyScalar(1.5); v.sun = disc.position;
    };
    // weather: streaks or flakes in a box around the player
    const wet = d.weather, n = wet === "clear" ? 0 : wet === "rain" ? 700 : 900, drops = new Float32Array(n * (wet === "rain" ? 6 : 3)), at = Array.from({ length: n }, () => [(rnd() - 0.5) * 32, rnd() * 15, (rnd() - 0.5) * 32, 0.7 + rnd() * 0.6]);
    const q = new T.BufferGeometry().setAttribute("position", new T.BufferAttribute(drops, 3));
    const fall = n && (wet === "rain" ? new T.LineSegments(q, new T.LineBasicMaterial({ color: "#a9c6ee", transparent: true, opacity: 0.38 })) : new T.Points(q, new T.PointsMaterial({ color: "#fff", size: 0.09, transparent: true, opacity: 0.9 })));
    if (fall) { fall.frustumCulled = false; fall.raycast = () => {}; v.group.add(fall); }
    const tick = (t, dt, cam) => {
      if (fixed) key(fixed, fixed, 0, 0);
      else if (d.time === "cycle") { const p = (t / 30) % 4, o = ["day", "sunset", "night", "sunset"], i = p | 0; key(o[i], o[(i + 1) % 4], ease2(Math.max(0, (p - i) * 2 - 1)), t); }
      else key(d.time, d.time, 0, 0);
      disc.lookAt(cam.position);
      if (v.water) v.water.position.y = -v.at1 + Math.sin(t * 0.9) * 0.03 - 0.03;
      if (v.hot) v.hot.material.color.setScalar(1.1 + Math.sin(t * 2.1) * 0.08 + Math.sin(t * 5.3) * 0.04);
      for (const [p, i] of lights) p.intensity = 9 + Math.sin(t * 9 + i * 2) * 0.7 + Math.sin(t * 23 + i) * 0.5;
      at.forEach((p, i) => { p[1] -= dt * p[3] * (wet === "rain" ? 17 : 1.7); if (p[1] < 0) p[1] = 15; const x = p[0] + (wet === "rain" ? 0 : Math.sin(t * p[3] + i) * 0.5); if (wet === "rain") drops.set([x, p[1], p[2], x + 0.03, p[1] + 0.5, p[2]], i * 6); else drops.set([x, p[1], p[2]], i * 3); });
      if (fall) q.attributes.position.needsUpdate = true;
    }, ease2 = (k) => k * k * (3 - 2 * k);
    v.at1 = own ? d.build.at[1] : 13;
    scene.add(v.group);
    const drop = () => { scene.remove(v.group); v.group.traverse((o) => { o.geometry?.dispose(); o.material?.map?.dispose(); o.material?.dispose(); o.shadow?.dispose?.(); }); };
    return { ...v, own, drop, tick, sky: () => low.value, stars: () => v.stars, sunAt: () => v.sun };
  };

  /* --------------------------------------------------------------- pets, in boxes like the game's own */
  const PETS = { // body: w, h, l and how high, head, colours (coat, face, extra)
    cat: [[0.25, 0.25, 0.62, 0.34], [0.31, 0.25, 0.31], "#d9883a", "#f3c48b", "#2f7a3a"], wolf: [[0.36, 0.36, 0.6, 0.48], [0.38, 0.36, 0.28], "#d5d0cb", "#efe9e2", "#c0392b"], fox: [[0.36, 0.34, 0.66, 0.4], [0.44, 0.36, 0.36], "#e2762b", "#f5ece2", "#3a2a22"],
    chicken: [[0.36, 0.36, 0.46, 0.5], [0.24, 0.34, 0.2], "#f4f4f2", "#f4f4f2", "#e2a13a"], bee: [[0.42, 0.42, 0.62, 0.3], [0.44, 0.44, 0.12], "#e9b23c", "#f3c95a", "#3b2a1c"], slime: [[0.7, 0.7, 0.7, 0.36], null, "#6ecb5a", "", ""],
  };
  window.cultPet = (name) => {
    const [[bw, bh, bl, high], skull, coat, front, extra] = PETS[name], group = new T.Group(), all = new T.Group(), legs = [], m = (c, o = 1) => new T.MeshLambertMaterial({ color: c, transparent: o < 1, opacity: o });
    const box = (w, h, l, x, y, z, mat, to = all) => { const b = new T.Mesh(new T.BoxGeometry(w, h, l), mat); b.position.set(x, y, z); b.castShadow = true; to.add(b); return b; };
    group.add(all); const body = m(coat), dark = m("#17151a"), other = extra && m(extra);
    if (name === "slime") { box(bw, bh, bl, 0, high, 0, m(coat, 0.62)).castShadow = false; box(0.42, 0.42, 0.42, 0, high, 0, m("#4fa63d")); for (const x of [-0.17, 0.17]) box(0.13, 0.13, 0.05, x, high + 0.08, 0.33, dark); return { group, tick(t) { const u = Math.abs(Math.sin(t * 2.6)); all.position.y = u * 0.34; all.scale.set(1.1 - u * 0.14, 0.86 + u * 0.2, 1.1 - u * 0.14); } }; }
    box(bw, bh, bl, 0, high, 0, body);
    const head = new T.Group(), [hw, hh, hl] = skull; head.position.set(0, high + (name === "bee" ? 0 : bh / 2 + 0.06), bl / 2 + hl / 2 - 0.04); all.add(head); box(hw, hh, hl, 0, 0, 0, body, head);
    for (const x of [-hw * 0.27, hw * 0.27]) box(0.055, 0.07, 0.02, x, 0.04, hl / 2 + 0.005, dark, head);
    if (name === "chicken") { box(0.24, 0.1, 0.12, 0, 0.02, hl / 2 + 0.06, other, head); box(0.1, 0.1, 0.06, 0, -0.1, hl / 2 + 0.03, m("#c0392b"), head); }
    else if (name !== "bee") { box(hw * 0.5, hh * 0.38, 0.16, 0, -hh * 0.28, hl / 2 + 0.07, m(front), head); box(0.06, 0.05, 0.02, 0, -hh * 0.16, hl / 2 + 0.155, dark, head); for (const x of [-hw * 0.34, hw * 0.34]) box(0.1, 0.12, 0.06, x, hh / 2 + 0.05, -0.03, name === "fox" ? other : body, head); }
    const tail = new T.Group(); tail.position.set(0, high + bh * 0.3, -bl / 2); all.add(tail); const wings = [];
    if (name === "bee") { for (const z of [-0.14, 0.12]) box(bw + 0.01, bh + 0.01, 0.1, 0, high, z, other); for (const x of [-1, 1]) { const w = new T.Group(); w.position.set(x * 0.1, high + bh / 2, 0); box(0.42, 0.02, 0.3, x * 0.21, 0, 0, m("#dfeefa", 0.6), w).castShadow = false; all.add(w); wings.push([w, x]); } }
    else if (name === "chicken") for (const x of [-1, 1]) { const w = new T.Group(); w.position.set((x * bw) / 2, high + 0.12, 0); box(0.06, 0.26, 0.36, x * 0.03, -0.12, 0, body, w); all.add(w); wings.push([w, x]); }
    else { const fat = name === "fox" ? 0.24 : name === "wolf" ? 0.13 : 0.07; box(fat, fat, 0.46, 0, 0, -0.2, body, tail); if (name === "fox") box(fat + 0.01, fat + 0.01, 0.14, 0, 0, -0.38, m(front), tail); if (name === "wolf") box(bw + 0.02, 0.09, 0.07, 0, high + 0.12, bl / 2 - 0.05, other); }
    const foot = high - bh / 2; if (name !== "bee") for (const [x, z] of name === "chicken" ? [[-0.09, 0], [0.09, 0]] : [[-1, 1], [1, 1], [-1, -1], [1, -1]].map(([x, z]) => [x * (bw / 2 - 0.06), z * (bl / 2 - 0.09)])) { const g = new T.Group(); g.position.set(x, foot, z); box(0.1, foot, 0.1, 0, -foot / 2, 0, name === "chicken" || name === "fox" ? other : body, g); all.add(g); legs.push(g); }
    return { group, tick(t, moving) {
      legs.forEach((g, i) => (g.rotation.x = moving ? Math.sin(t * 13 + (i % 3 ? 3.14 : 0)) * 0.7 : 0));
      head.rotation.set(Math.sin(t * 0.9) * 0.08, moving ? 0 : Math.sin(t * 0.6) * 0.5, name === "wolf" && !moving && t % 9 > 7 ? 0.35 : 0);
      tail.rotation.set(name === "wolf" ? 0.5 : name === "cat" ? 0.7 : 0.15, Math.sin(t * (name === "wolf" ? 9 : 2)) * 0.45, 0);
      for (const [w, x] of wings) w.rotation.z = name === "bee" ? x * (0.25 + Math.sin(t * 60) * 0.5) : x * (t % 6 > 5 ? 0.5 + Math.sin(t * 30) * 0.5 : 0);
      all.position.y = name === "bee" ? 0.55 + Math.sin(t * 2) * 0.12 : moving ? Math.abs(Math.sin(t * 13)) * 0.04 : 0;
    } };
  };

  /* --------------------------------------------------------------- the looks to pick from; the launcher has the same list (PageScene.tsx). The last value is the time of day that goes with it. */
  window.cultLooks = [
    ["Natural", {}],
    ["Cinematic", { brightness: -6, contrast: 40, bloom: 60, rays: 45, vignette: 65, saturation: -8, warmth: 10, shadows: "#0b3a52", lights: "#ff9d52", tint: 62 }, "sunset"],
    ["Golden hour", { brightness: 14, warmth: 85, bloom: 65, rays: 90, saturation: 25, vignette: 25, lights: "#ffb13d", shadows: "#6a2f2a", tint: 52 }, "sunset"],
    ["Moonlight", { brightness: -14, warmth: -75, saturation: -30, bloom: 55, rays: 30, vignette: 55, shadows: "#0a1f5c", lights: "#9cc4ff", tint: 62 }, "night"],
    ["Nether heat", { haze: 60, warmth: 70, contrast: 28, bloom: 65, vignette: 45, shadows: "#4d0a06", lights: "#ff6a2a", tint: 58 }, "sunset"],
    ["Dream", { brightness: 4, contrast: -22, bloom: 75, saturation: 30, haze: 14, lights: "#ffb0e6", shadows: "#5a3fa8", tint: 55 }, "day"],
    ["Retro", { pixels: 62, lines: 50, split: 25, saturation: 35, grain: 15, contrast: 15, bloom: 20 }],
    ["VHS", { split: 85, lines: 65, grain: 60, saturation: -20, contrast: 12, haze: 12, vignette: 45 }],
    ["Noir", { brightness: -14, saturation: -100, contrast: 55, vignette: 75, grain: 45, bloom: 20 }],
  ];

  /* --------------------------------------------------------------- the shader: what the finished picture goes through */
  const FULL = "varying vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy, 0., 1.); }";
  const SOFTEN = "uniform sampler2D t; uniform vec2 by; uniform float cutoff; varying vec2 v; void main(){ vec3 c = vec3(0.); float w = 0.; for (int i = -5; i <= 5; i++) { float k = exp(-float(i * i) / 12.); vec3 s = min(texture2D(t, v + by * float(i)).rgb, vec3(6.)); if (cutoff > 0.) s *= smoothstep(cutoff, cutoff + .6, max(s.r, max(s.g, s.b))); c += s * k; w += k; } gl_FragColor = vec4(c / w, 1.); }";
  const LAST = `uniform sampler2D t; uniform sampler2D soft; uniform vec2 size; uniform vec2 sun; uniform float time, brightness, contrast, saturation, warmth, bloom, rays, haze, vignette, grain, split, lines, pixels, tint; uniform vec3 shadows, lights; varying vec2 v;
    float rand(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main(){
      vec2 p = v;
      if (pixels > 0.) { float n = mix(420., 70., pixels); vec2 g = vec2(n * size.x / size.y, n); p = (floor(p * g) + .5) / g; }
      p += haze * .006 * vec2(sin(p.y * 42. + time * 2.3) + sin(p.y * 90. - time * 3.1) * .5, cos(p.x * 36. + time * 1.9) * .6);
      vec2 off = (p - .5) * split * .016;
      vec3 c = vec3(texture2D(t, p + off).r, texture2D(t, p).g, texture2D(t, p - off).b);
      c += texture2D(soft, p).rgb * bloom * 1.7;
      if (rays > 0.) { vec3 r = vec3(0.); vec2 s = (sun - p) / 18.; vec2 q = p + s * rand(v + time) ; float k = 1.; for (int i = 0; i < 16; i++) { r += texture2D(soft, clamp(q, 0., 1.)).rgb * k; q += s; k *= .93; } c += r * rays * .13; }
      gl_FragColor = vec4(c * exp2(brightness * 1.3), 1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      c = gl_FragColor.rgb;
      c = (c - .42) * (1. + contrast * (contrast > 0. ? .8 : .5)) + .42;
      float l = dot(c, vec3(.299, .587, .114));
      c = mix(vec3(l), c, 1. + saturation);
      c *= vec3(1. + warmth * .16, 1. + warmth * .02, 1. - warmth * .2);
      vec3 graded = mix(c * (shadows * 1.6 + .25), 1. - (1. - c) * (1. - lights * .5), smoothstep(.1, .75, l));
      c = mix(c, graded, tint);
      c *= 1. - vignette * smoothstep(.28, .95, length((v - .5) * vec2(1.15, 1.)) * 1.25);
      c *= 1. - lines * .34 * (.5 + .5 * sin(v.y * size.y * 1.6));
      c += (rand(v * size + fract(time) * 91.) - .5) * grain * .22;
      gl_FragColor = vec4(c, 1.);
    }`;
  const NUMBERS = ["brightness", "contrast", "saturation", "warmth", "bloom", "rays", "haze", "vignette", "grain", "split", "lines", "pixels", "tint"];
  window.cultLook = (gl) => {
    const cam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1), quad = new T.Mesh(new T.PlaneGeometry(2, 2)), scene = new T.Scene().add(quad); quad.frustumCulled = false;
    const mat = (fragmentShader, u) => new T.ShaderMaterial({ vertexShader: FULL, fragmentShader, uniforms: Object.fromEntries(Object.entries(u).map(([k, value]) => [k, { value }])), depthTest: false, depthWrite: false });
    const soften = mat(SOFTEN, { t: null, by: new T.Vector2(), cutoff: 0 }); soften.toneMapped = false;
    const last = mat(LAST, { t: null, soft: null, size: new T.Vector2(), sun: new T.Vector2(), time: 0, shadows: new T.Color(), lights: new T.Color(), ...Object.fromEntries(NUMBERS.map((k) => [k, 0])) });
    let full, a, b; const size = new T.Vector2(), eye = new T.Vector3();
    const look = {
      on: false,
      set(s) { for (const k of NUMBERS) last.uniforms[k].value = (Number(s?.[k]) || 0) / 100; last.uniforms.shadows.value.set(s?.shadows || "#808080").convertLinearToSRGB(); last.uniforms.lights.value.set(s?.lights || "#000").convertLinearToSRGB(); look.on = NUMBERS.some((k) => last.uniforms[k].value); },
      render(world, view, t, sun) {
        gl.getDrawingBufferSize(size);
        if (!full || full.width !== size.x || full.height !== size.y) { [full, a, b].forEach((x) => x?.dispose()); full = new T.WebGLRenderTarget(size.x, size.y, { type: T.HalfFloatType, samples: 4 }); [a, b] = [0, 0].map(() => new T.WebGLRenderTarget(Math.ceil(size.x / 4), Math.ceil(size.y / 4), { type: T.HalfFloatType })); }
        gl.setRenderTarget(full); gl.render(world, view);
        const u = last.uniforms, pass = (from, to, x, y, cutoff) => { soften.uniforms.t.value = from.texture; soften.uniforms.by.value.set(x, y); soften.uniforms.cutoff.value = cutoff; gl.setRenderTarget(to); gl.render(scene, cam); };
        quad.material = soften;
        if (u.bloom.value || u.rays.value) { pass(full, a, 1.3 / a.width, 0, 0.85); pass(a, b, 0, 1.3 / a.height, 0); pass(b, a, 3 / a.width, 0, 0); pass(a, b, 0, 3 / a.height, 0); }
        gl.setRenderTarget(null);
        eye.copy(sun).project(view); u.sun.value.set(eye.z < 1 ? (eye.x + 1) / 2 : 0.5, eye.z < 1 ? (eye.y + 1) / 2 : 1.2);
        quad.material = last; u.t.value = full.texture; u.soft.value = b.texture; u.size.value.copy(size); u.time.value = t % 1000;
        gl.render(scene, cam);
      },
    };
    return look;
  };
})();

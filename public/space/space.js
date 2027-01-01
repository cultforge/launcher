/* The player's space: blocks floating in the void, with the player, medals, a chest, a board and a lectern.
   Everything shown also exists as plain HTML sections; this script turns those into panels. Needs window.THREE and world.js. */
(async () => {
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const d = JSON.parse($("#data").textContent);
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const canvas = $("#world");
  let gl;
  try {
    gl = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  } catch {
    return; // no WebGL: the page stays a normal page with the CSS figure
  }

  /* ---------------------------------------------------------------- rooms: light and drifting motes on true black, as in the launcher */
  const ROOMS = {
    forge: { light: "#ffd9c2", rim: "#ff6b2c", dust: "#ff9a4d", rise: 0.5 },
    night: { light: "#dbe6ff", rim: "#5b8dff", dust: "#a9c4ff", rise: 0.08 },
    sakura: { light: "#ffe0ee", rim: "#ff5fb0", dust: "#ffa6d2", rise: -0.3 },
    deep: { light: "#d3fff6", rim: "#16e0bd", dust: "#5cffe2", rise: 0.18 },
  };
  const room = { ...(ROOMS[d.room] || ROOMS.night) };
  if (d.light) { room.rim = room.dust = d.light; room.light = "#" + new THREE.Color(d.light).lerp(new THREE.Color("#fff"), 0.82).getHexString(); }
  const drift = { embers: ["#ff8a3c", 0.55], snow: ["#eef4ff", -0.4], petals: ["#ffa6d2", -0.28], fireflies: ["#d6ff7a", 0.06] }[d.motes];
  if (drift) [room.dust, room.rise] = drift;
  const glowing = d.glow / 50;
  const tmpV = new THREE.Vector3(), dummy = new THREE.Object3D();
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const pick = (a) => a[(rnd() * a.length) | 0];

  let W = null, paint3D = null, play = null; // the world around the player, and the shader
  const inWorld = d.world && d.world !== "none";

  /* ------------------------------------------------------------- textures */
  const paint = (size, draw, smooth) => {
    const c = document.createElement("canvas");
    c.width = c.height = size;
    draw(c.getContext("2d"), size);
    const t = new THREE.CanvasTexture(c);
    t.magFilter = t.minFilter = smooth ? THREE.LinearFilter : THREE.NearestFilter;
    t.generateMipmaps = false;
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  const noise = (colors, rule) => paint(16, (g) => { for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { g.fillStyle = rule?.(x, y) ?? pick(colors); g.fillRect(x, y, 1, 1); } });
  const soft = paint(128, (g) => { const v = g.createRadialGradient(64, 64, 0, 64, 64, 64); v.addColorStop(0, "#fff"); v.addColorStop(0.35, "rgb(255 255 255 / .32)"); v.addColorStop(1, "rgb(255 255 255 / 0)"); g.fillStyle = v; g.fillRect(0, 0, 128, 128); }, true);
  const obsidian = new THREE.MeshStandardMaterial({ map: noise(["#17171c", "#1b1b21", "#141419", "#1f1f26"]), roughness: 0.42, metalness: 0.35 });
  const line = (color, k = 1) => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), toneMapped: false });
  const glow = (color, size, opacity) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: soft, color, opacity, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })); if (inWorld) s.material.opacity *= 0.55; s.scale.set(size, size, 1); s.raycast = () => {}; return s; };

  /* ---------------------------------------------------------------- scene */
  const scene = new THREE.Scene(), island = new THREE.Group();
  scene.add(island);
  scene.fog = new THREE.Fog("#000", 19, 38);
  const cam = new THREE.PerspectiveCamera(34, 1, 0.1, 90);
  gl.setPixelRatio(Math.min(devicePixelRatio, 1.75));
  gl.setClearColor("#000", 1);
  gl.toneMapping = THREE.ACESFilmicToneMapping;
  gl.toneMappingExposure = 1.25;
  gl.shadowMap.enabled = true;
  gl.shadowMap.type = THREE.PCFSoftShadowMap;
  gl.shadowMap.autoUpdate = false;
  scene.add(new THREE.HemisphereLight(room.light, "#000", 0.35));
  const key = new THREE.SpotLight(room.light, 340, 26, 0.56, 1, 1.9);
  key.position.set(1.5, 10, 5.5);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.bias = -0.0015;
  key.shadow.radius = 6;
  scene.add(key, key.target);
  const face = new THREE.DirectionalLight("#fff", 0.95);
  face.position.set(-3, 3.2, 8);
  scene.add(face);
  for (const x of [-4.5, 4.5]) { const l = new THREE.PointLight(room.rim, 30 * glowing, 15, 1.7); l.position.set(x, 3.6, -5); scene.add(l); }
  const rims = scene.children.filter((l) => l.isPointLight);
  const halo = glow(room.rim, 17, 0.26 * glowing);
  halo.position.set(0, 2.2, -8);
  island.add(halo);
  /* ---------------------------------------------------- the void: nothing stands still in it */
  const stars = [0, 1].map((n) => { // two layers, so they twinkle
    const at = new Float32Array(660);
    for (let i = 0; i < 220; i++) tmpV.set(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize().multiplyScalar(34 + rnd() * 20).toArray(at, i * 3);
    const p = new THREE.Points(new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(at, 3)), new THREE.PointsMaterial({ map: soft, color: n ? room.light : "#fff", size: n ? 0.42 : 0.28, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    scene.add(p); return p;
  });
  const clouds = [[-7, 4, -13, 15], [8, -3, -14, 18], [1, -6, -11, 13]].map(([x, y, z, size]) => { const c = glow(room.rim, size, 0.1 * glowing); c.position.set(x, y, z); scene.add(c); return [c, x, y]; });
  const comet = new THREE.Mesh(new THREE.PlaneGeometry(4.5, 0.05), new THREE.MeshBasicMaterial({ map: soft, color: room.light, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  comet.rotation.z = -0.42; scene.add(comet);
  const wisp = new THREE.Group(), lamp = new THREE.PointLight(room.rim, 5, 5, 1.6), spark = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.11, 0.11), line(room.light)); // a small light that flies around the player and to what you point at
  wisp.add(lamp, spark, glow(room.rim, 1, 0.75)); scene.add(wisp);
  const tail = Array.from({ length: 9 }, (_, i) => { const g = glow(room.rim, 0.4 - i * 0.035, 0.45 - i * 0.045); scene.add(g); return g; });
  const ring = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), line(room.rim), 44); // bits of light in orbit
  ring.frustumCulled = false; ring.raycast = () => {}; scene.add(ring);
  const box = (w, h, dp, m, x, y, z, parent = island) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, dp), m);
    b.position.set(x, y, z);
    b.castShadow = b.receiveShadow = true;
    parent.add(b);
    return b;
  };
  const dustN = calm || d.motes === "none" ? 0 : Math.round(d.motes_amount * 2.6), spots = new Float32Array(dustN * 3), motes = [];
  for (let i = 0; i < dustN; i++) { spots.set([(rnd() - 0.5) * 17, rnd() * 7, (rnd() - 0.5) * 13 - 1], i * 3); motes.push([rnd() * 6.28, 0.4 + rnd()]); }
  const dust = new THREE.Points(new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(spots, 3)), new THREE.PointsMaterial({ map: soft, color: room.dust, size: 0.13, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false }));
  dust.frustumCulled = false;
  scene.add(dust);

  /* ------------------------------------------------------------- the player */
  const hits = []; // things you can point at: { mesh/group, label, go }
  const load = (url) => new Promise((ok, no) => { const i = new Image(); i.crossOrigin = "anonymous"; i.onload = () => ok(i); i.onerror = no; i.src = url; });
  const U = 1 / 16;
  const BLOCKS = { // top, side, and what the top drips down the side
    grass: [["#4f9a3d", "#5aa846", "#478c37", "#63b34e"], ["#6f4a30", "#7d5537", "#614029", "#8a6041"], 1], snow: [["#eef3f7", "#f8fbff", "#e1e9f0"], ["#6f4a30", "#7d5537", "#614029"], 1],
    sand: [["#dcd0a0", "#e6dbae", "#d1c492"], null], stone: [["#77777c", "#838388", "#6b6b70"], null], netherrack: [["#6b2b2b", "#7c3434", "#572121", "#8a3e3b"], null],
    endstone: [["#dfe0a5", "#e9eab3", "#cfd092"], null], amethyst: [["#8a63c9", "#9d78da", "#7450b0", "#b594ea"], null], obsidian: [["#17121f", "#1f1830", "#120e19", "#2b2140"], null],
  };
  const DECK = 0.4, kind = d.world === "build" ? null : BLOCKS[d.platform], home = kind ? DECK : 0;
  let deck = home;
  let slab = null;
  if (kind) {
    const drip = Array.from({ length: 16 }, () => 3 + ((rnd() * 3) | 0)), side = kind[1] || kind[0];
    const top = new THREE.MeshLambertMaterial({ map: noise(kind[0]) }), edge = new THREE.MeshLambertMaterial({ map: noise(side, (x, y) => (kind[2] && y < drip[x] ? pick(kind[0]) : undefined)) });
    slab = [edge, edge, top, edge, edge, edge];
  }
  // loose blocks drifting far around, and crumbs that fall off the one somebody stands on
  const DRIFT = 26, CRUMBS = slab ? 16 : 0, bits = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), slab || obsidian, DRIFT + CRUMBS);
  const loose = Array.from({ length: DRIFT + CRUMBS }, (_, i) => (i < DRIFT
    ? { x: (i % 2 ? 1 : -1) * (2.6 + rnd() * 7), y: -3 + rnd() * 8.5, z: -2 - rnd() * 8, size: 0.1 + rnd() * rnd() * 0.5, p: rnd() * 6.28, v: 0.1 + rnd() * 0.3 }
    : { x: (rnd() - 0.5) * 1.3, z: (rnd() - 0.5) * 1.3, size: 0.05 + rnd() * 0.08, p: rnd(), v: 0.1 + rnd() * 0.1 }));
  bits.frustumCulled = false; bits.raycast = () => {}; scene.add(bits);
  /** Somebody in their skin and pose on a block of their own: { g, body, P, pose }. */
  const person = (look, parent, bare) => {
    const tex = paint(64, () => {}), skin = new THREE.MeshLambertMaterial({ map: tex }), over = new THREE.MeshLambertMaterial({ map: tex, transparent: true, alphaTest: 0.4, side: THREE.DoubleSide });
    const g = new THREE.Group(), stand = new THREE.Group(), body = new THREE.Group(), me = { g, stand, body, pose: look.pose, P: {} };
    parent.add(g); g.add(stand); stand.add(body);
    if (slab && !bare) me.block = box(1.5, DECK, 1.5, slab, 0, DECK / 2, 0, g);
    const limb = (w, h, dp, u, v, grow, m) => {
      const q = new THREE.BoxGeometry(w * U + grow, h * U + grow, dp * U + grow), uv = q.attributes.uv;
      const wrap = (i, x, y, fw, fh) => [[x, y], [x + fw, y], [x, y + fh], [x + fw, y + fh]].forEach(([a, b], k) => uv.setXY(i * 4 + k, a / 64, 1 - b / 64));
      wrap(0, u + dp + w, v + dp, dp, h); wrap(1, u, v + dp, dp, h); wrap(2, u + dp, v, w, dp); wrap(3, u + dp + w, v, w, dp); wrap(4, u + dp, v + dp, w, h); wrap(5, u + 2 * dp + w, v + dp, w, h);
      const b = new THREE.Mesh(q, m); b.castShadow = true; return b;
    };
    const build = (slim) => {
      body.clear();
      const arm = slim ? 3 : 4, joint = (x, y, w, h, dp, a, b, drop) => {
        const j = new THREE.Group(); j.position.set(x * U, y * U, 0);
        for (const [uv, grow, m] of [[a, 0, skin], [b, 0.035, over]]) { const l = limb(w, h, dp, uv[0], uv[1], grow, m); l.position.y = drop * U; j.add(l); }
        body.add(j); return j;
      };
      const hold = me.hold;
      me.P = {
        head: joint(0, 24, 8, 8, 8, [0, 0], [32, 0], 4), torso: joint(0, 24, 8, 12, 4, [16, 16], [16, 32], -6),
        ra: joint(-4 - arm / 2, 22, arm, 12, 4, [40, 16], [40, 32], -4), la: joint(4 + arm / 2, 22, arm, 12, 4, [32, 48], [48, 48], -4),
        rl: joint(-2, 12, 4, 12, 4, [0, 16], [0, 32], -6), ll: joint(2, 12, 4, 12, 4, [16, 48], [0, 48], -6),
      };
      if (hold) me.P[grip].add(hold);
    };
    build(look.slim);
    const src = look.head ? window.cultSkin(look.head) : look.url || d.fallback;
    me.ready = load(src).then((img) => load(window.cleanSkin(img))).catch(() => load(d.fallback)).then((img) => {
      const q = tex.image.getContext("2d", { willReadFrequently: true }); q.clearRect(0, 0, 64, 64); q.drawImage(img, 0, 0); tex.needsUpdate = true;
      if (look.slim === undefined && !look.head && look.url) build(q.getImageData(54, 24, 1, 1).data[3] === 0); // a thin-armed skin leaves this column empty
      return tex.image.toDataURL();
    });
    return me;
  };
  /** One frame of a pose. `hop` is how high somebody jumps. */
  const strike = ({ stand, body, P, pose }, s, hop = 0) => {
    const set = (j, x = 0, y = 0, z = 0) => j.rotation.set(x, y, z);
    body.position.y = hop; stand.position.set(0, deck, 0);
    set(P.ra, Math.sin(s * 1.6) * 0.04, 0, -0.06); set(P.la, -Math.sin(s * 1.6) * 0.04, 0, 0.06); set(P.rl); set(P.ll);
    if (pose === "wave") set(P.ra, 0, 0, -2.65 + Math.sin(s * 5.5) * 0.28);
    if (pose === "cheer") { set(P.ra, 0, 0, -2.6 + Math.sin(s * 7) * 0.16); set(P.la, 0, 0, 2.6 - Math.sin(s * 7) * 0.16); body.position.y += Math.abs(Math.sin(s * 3.5)) * 0.1; }
    if (pose === "point") set(P.ra, -1.52 + Math.sin(s * 1.6) * 0.03, -0.22);
    if (pose === "walk") { const w = Math.sin(s * 6.2) * 0.72; set(P.ra, w, 0, -0.04); set(P.la, -w, 0, 0.04); set(P.rl, -w); set(P.ll, w); }
    if (pose === "sit") { stand.position.set(0, deck ? deck - 0.63 : -0.63, deck ? 0.5 : 0); set(P.rl, -1.45, 0.14); set(P.ll, -1.45, -0.14); set(P.ra, -0.5, 0, -0.06); set(P.la, -0.5, 0, 0.06); }
    // breathing, shifting weight, and now and then a small gesture
    body.scale.y = 1 + Math.sin(s * 1.9) * 0.007; body.rotation.z = pose === "walk" ? 0 : Math.sin(s * 0.7) * 0.018;
    const c = s % 8, u = c < 1.9 ? Math.sin((c / 1.9) * Math.PI) : 0, act = ((s / 8) | 0) % 3;
    if (u && pose !== "walk" && !hop) {
      if (act === 0) { P.la.rotation.z += u * 2.5; P.la.rotation.x = Math.sin(s * 9) * 0.2 * u; }
      if (act === 1 && pose !== "sit") body.position.y += Math.abs(Math.sin((c / 1.9) * Math.PI * 2)) * 0.16;
      if (act === 2) body.rotation.y = Math.sin((c / 1.9) * Math.PI * 2) * 0.3;
    }
    if (!u || act !== 2) body.rotation.y = 0;
    P.head.rotation.set(Math.sin(s * 0.9) * 0.05, Math.sin(s * 0.45) * 0.4, Math.sin(s * 0.6) * 0.04);
    if (hop) { set(P.ra, 0, 0, -2.5); set(P.la, 0, 0, 2.5); }
  };
  const label = (text) => {
    const t = paint(512, (g) => { g.fillStyle = "#fff"; g.textAlign = "center"; g.font = "600 64px Geist, sans-serif"; g.shadowColor = "#000"; g.shadowBlur = 14; g.fillText(text, 256, 280, 500); }, true);
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false, toneMapped: false, fog: false })); s.scale.set(1.9, 1.9, 1); s.raycast = () => {}; return s;
  };
  const grip = d.look.pose === "wave" ? "la" : "ra"; // the hand that is free
  const main = person(d.look, island), hero = main.g, body = main.body;

  /* --------------------------------------------------------------- the squad */
  const crew = new THREE.Group(), mates = [];
  island.add(crew);
  let met = false, yard = null;
  const meet = () => { // built when somebody first looks
    if (met) return;
    met = true;
    d.squad.forEach((m, i) => {
      const row = d.squad.length > 4 && i >= Math.ceil(d.squad.length / 2) ? 1 : 0, half = d.squad.length > 4 ? Math.ceil(d.squad.length / 2) : d.squad.length, n = row ? d.squad.length - half : half, k = row ? i - half : i;
      const p = person(m.look, crew);
      p.g.position.set((k - (n - 1) / 2) * 2.05, 0, row ? 1.5 : d.squad.length > 4 ? -1.4 : 0);
      const tag = label(m.name); tag.position.y = deck + 2.42; p.g.add(tag);
      mates.push(p);
      hits.push({ o: p.g, label: `Visit ${m.name}`, go: () => (location.href = m.href + (window.cultPlayer?.() ? `?player=${window.cultPlayer()}` : "")) });
      p.ready.then((url) => { const f = $(`[data-mate="${i}"]`); if (f) f.style.backgroundImage = `url(${url})`; });
    });
  };

  /* ------------------------------------------- items, blocks and campfires */
  const picture = async (name) => {
    const [ns, path] = name.includes("/") ? [name.slice(0, name.indexOf("/")), name.slice(name.indexOf("/") + 1)] : ["minecraft", name];
    const img = await load(d.icons[`${ns}/${path}`] || `${d.iconBase}${ns}/${path}.png${d.preview ? "?3d" : ""}`);
    const t = paint(16, (g) => { g.imageSmoothingEnabled = false; g.drawImage(img, 0, 0, 16, 16); });
    const px = t.image.getContext("2d").getImageData(0, 0, 16, 16).data;
    return { t, solid: !px.some((v, i) => i % 4 === 3 && v < 255) };
  };
  const SHINE = [[/soul/, "#4fd8ff"], [/sea_lantern|beacon|end_rod|diamond_block/, "#bfe4ff"], [/amethyst|end_crystal|enchanting/, "#b98cff"], [/emerald_block/, "#5dffa0"], [/redstone_(torch|lamp|block)/, "#ff4a36"], [/lantern|torch|campfire|glowstone|shroomlight|froglight|magma|lava|furnace|jack_o|blaze|candle/, "#ffa04a"]];
  const shineOf = (name) => SHINE.find(([re]) => re.test(name))?.[1];
  const fires = [];
  const flame = (soul) => paint(16, (g) => { const c = soul ? ["#dffcff", "#6ce6ff", "#1f9fd0"] : ["#fff3b0", "#ffb02e", "#f0601a"]; for (let x = 1; x < 15; x++) { const h = 14 * Math.exp(-(((x - 7.5) / 3.2) ** 2)) + [0, 3, 6, 4, 2, 0, 1, 0, 1, 0, 2, 5, 7, 4, 2][x]; for (let y = 0; y < h; y++) { g.fillStyle = c[y < h * 0.35 ? 0 : y < h * 0.7 ? 1 : 2]; g.fillRect(x, 15 - y, 1, 1); } } });
  const bark = new THREE.MeshLambertMaterial({ map: noise(["#4c3822", "#5b442a", "#3f2e1c"]) });
  const campfire = (soul, size) => {
    const g = new THREE.Group(), s = size, fire = new THREE.Group(), m = new THREE.MeshBasicMaterial({ map: flame(soul), alphaTest: 0.5, side: THREE.DoubleSide, toneMapped: false }), tone = soul ? "#4fd8ff" : "#ffa04a", smoke = [];
    for (const k of [-1, 1]) { box(s, s * 0.2, s * 0.22, bark, 0, s * 0.1, k * s * 0.3, g); box(s * 0.22, s * 0.2, s, bark, k * s * 0.3, s * 0.28, 0, g); }
    for (const r of [0.78, -0.78]) { const p = new THREE.Mesh(new THREE.PlaneGeometry(s * 0.95, s * 0.95), m); p.position.y = s * 0.47; p.rotation.y = r; fire.add(p); }
    fire.position.y = s * 0.2;
    for (let i = 0; i < 4; i++) { const p = glow("#8a8a92", s * 0.5, 0.2); p.material.blending = THREE.NormalBlending; smoke.push(p); g.add(p); }
    const light = new THREE.PointLight(tone, 2.6 * s * 3, 4, 1.6), aura = glow(tone, s * 2.6, 0.4); light.position.y = s * 0.9; aura.position.y = s * 0.6;
    g.add(fire, light, aura); fires.push({ fire, smoke, light, s, power: light.intensity, p: rnd() * 6 });
    return g;
  };
  /** A Minecraft item by its picture: a campfire burns, a block is a block, anything else is a flat item with some thickness. */
  const thing = async (name, size, lit = true) => {
    if (/(^|\/)(soul_)?campfire$/.test(name) && lit) { const g = campfire(/soul/.test(name), size * 0.9); g.userData.low = size / 2; return g; }
    const g = new THREE.Group(), tone = lit && shineOf(name);
    if (/^minecraft\/(soul_)?lantern$/.test(name)) { // its picture is the cut-open model
      const s = size * 0.5, iron = new THREE.MeshLambertMaterial({ color: "#3b4152" });
      box(s, s * 1.15, s, line(tone || "#3a3530"), 0, 0, 0, g).castShadow = false; for (const y of [-0.6, 0.6]) box(s * 1.12, s * 0.16, s * 1.12, iron, 0, y * s, 0, g); box(s * 0.6, s * 0.28, s * 0.6, iron, 0, s * 0.82, 0, g); for (const x of [-1, 1]) for (const z of [-1, 1]) box(s * 0.13, s * 1.15, s * 0.13, iron, x * s * 0.5, 0, z * s * 0.5, g);
      if (tone) { const l = new THREE.PointLight(tone, 2.4, 3.5, 1.6); l.position.y = s; g.add(l, glow(tone, size * 2.4, 0.3)); }
      g.userData.low = s * 0.68; return g;
    }
    const { t, solid } = await picture(name);
    const m = new THREE.MeshLambertMaterial({ map: t, alphaTest: 0.5, side: THREE.DoubleSide, emissive: "#ffffff", emissiveMap: t, emissiveIntensity: tone ? 0.8 : solid ? 0.06 : 0.35 });
    if (solid) box(size * 0.72, size * 0.72, size * 0.72, m, 0, 0, 0, g);
    else for (let i = -2; i <= 2; i++) { const p = new THREE.Mesh(new THREE.PlaneGeometry(size, size), m); p.position.z = i * size * 0.014; p.castShadow = true; g.add(p); }
    if (tone) { const l = new THREE.PointLight(tone, 2.2, 3.5, 1.6); l.position.y = 0.2; g.add(l, glow(tone, size * 2.4, 0.3)); }
    g.userData.low = solid ? size * 0.36 : size / 2;
    g.userData.mat = m; return g;
  };
  // what the player holds, and up to four things on the corners of their block
  if (d.held) thing(d.held, 0.62).then((g) => { const turn = new THREE.Group(), flat = !g.userData.mat || g.children[0].geometry.type === "PlaneGeometry"; g.rotation.y = -Math.PI / 2; turn.add(g); turn.position.set(0, -10 * U, 0.06); turn.rotation.x = d.look.pose === "cheer" ? 2.5 : 0.35; g.position.set(0, flat ? 0.2 : -0.04, flat ? 0.24 : 0.16); main.hold = turn; main.P[grip].add(turn); }, () => {});
  const corners = new THREE.Group(); hero.add(corners);
  d.props.forEach((name, i) => { if (name) thing(name, 0.4).then((g) => { g.position.set((i % 2 ? 1 : -1) * 0.53, deck + (/campfire$/.test(name) ? 0 : g.userData.low), i < 2 ? 0.5 : -0.5); g.rotation.y = (i % 2 ? -1 : 1) * (i < 2 ? 0.45 : -0.45); corners.add(g); }, () => {}); });
  // the pet, on a small block of its own in the void and on the ground in a world
  const today = new Date(), md = (s) => s.slice(5), leap = new Date(today.getFullYear(), 1, 29).getDate() === 29, now2 = `${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
  const party = (born) => !!born && born < `${today.getFullYear()}-${now2}` && (md(born) === now2 || (md(born) === "02-29" && !leap && now2 === "02-28"));
  const mine = (d.pets || []).map((p) => ({ ...p, party: party(p.born) })), first = mine[0];
  const pet = first ? window.cultPet(first, { hat: first.party }) : null, perch = new THREE.Group();
  let petHop = 0;
  if (pet) { pet.small = Math.min(1, 1.05 / pet.top); pet.group.scale.setScalar(pet.small); perch.add(pet.group); island.add(perch); if (slab) pet.block = box(1, 0.3, 1, slab, 0, -0.15, 0, perch); if (first.name) { const t = label(first.name); t.scale.setScalar(1.5); t.position.y = pet.top * pet.small + 0.4; perch.add(t); } }

  /* ------------------------------------------------------ medals on pedestals */
  const spinning = [], podium = new THREE.Group();
  island.add(podium);
  const medals = d.medals.slice(0, 9);
  medals.forEach((m, i) => {
    const a = -Math.PI / 2 + (i - (medals.length - 1) / 2) * Math.min(0.52, 3.3 / medals.length), x = Math.cos(a) * 5.1, z = Math.sin(a) * 4.7, y = 0;
    const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = Math.atan2(-x, -z + 9); podium.add(g);
    const h = m.won ? 1.1 : 0.85;
    box(0.74, 0.42, 0.74, obsidian, 0, h - 0.21, 0, g); box(0.44, 0.2, 0.44, obsidian, 0.06, h - 0.52, 0, g); box(0.2, 0.14, 0.2, obsidian, -0.06, h - 0.72, 0.04, g);
    if (m.won) { box(0.76, 0.025, 0.76, line(m.tone), 0, h - 0.06, 0, g).castShadow = false; const l = glow(m.tone, 2.1, 0.42); l.position.set(0, h + 0.62, -0.25); g.add(l); }
    thing(m.icon, 0.78, m.won).then((s) => { s.position.y = h + 0.62 - (s.userData.mat ? 0 : s.userData.low); if (!m.won) { s.userData.mat.color.set("#2a2a31"); s.userData.mat.emissiveIntensity = 0.02; } g.add(s); spinning.push([s, i, s.position.y]); }, () => {});
    hits.push({ o: g, label: m.name + (m.won ? "" : " (locked)"), medal: i, go: () => show("medals", i) });
  });

  /* ---------------------------------------------- chest, board and lectern */
  const spot = (x, z, turn) => { const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = turn; island.add(g); return g; };
  const near = d.swap ? -1 : 1, chest = spot(2.5 * near, 0.2, -0.45 * near), lid = new THREE.Group();
  const shell = new THREE.MeshStandardMaterial({ map: noise(["#1d1a1c", "#232023", "#19161a"], (x, y) => (x === 0 || y === 0 || x === 15 || y === 15 ? "#0b0a0c" : undefined)), roughness: 0.4, metalness: 0.3 });
  box(1.05, 0.62, 0.95, shell, 0, 0.31, 0, chest); box(0.98, 0.03, 0.88, line(room.rim), 0, 0.625, 0, chest).castShadow = false;
  lid.position.set(0, 0.65, -0.47); chest.add(lid); box(1.05, 0.34, 0.95, shell, 0, 0.17, 0.47, lid); box(0.14, 0.22, 0.08, line(room.rim), 0, 0.02, 0.97, lid);
  const loot = glow(room.rim, 2.6, 0); loot.position.y = 0.9; chest.add(loot);
  hits.push({ o: chest, label: "Open the chest", go: () => show("chest") });
  // stats and journal float, like a hologram and an open book
  const board = spot(-3.3, 0.7, 0.5), write = (g) => {
    g.clearRect(0, 0, 512, 512);
    g.textAlign = "left";
    d.board.forEach(([k, v], i) => { g.fillStyle = room.rim; g.fillRect(24, 34 + i * 164, 3, 112); g.fillStyle = "#9a9aa6"; g.font = "500 34px Geist, sans-serif"; g.fillText(k, 54, 64 + i * 164, 440); g.fillStyle = "#fff"; g.font = "600 78px Geist, sans-serif"; g.fillText(v, 50, 142 + i * 164, 440); });
  }, sheet = paint(512, write, true);
  document.fonts.load("600 78px Geist").then(() => { write(sheet.image.getContext("2d")); sheet.needsUpdate = true; }, () => {});
  const holo = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 1.9), new THREE.MeshBasicMaterial({ map: sheet, transparent: true, side: THREE.DoubleSide, toneMapped: false, depthWrite: false }));
  holo.position.y = 1.45; holo.renderOrder = 2; board.add(holo);
  const lectern = spot(1.75, 1.75, -0.25), book = new THREE.Group();
  book.position.y = 0.95; book.rotation.x = 0.6; lectern.add(book);
  const paper = new THREE.MeshStandardMaterial({ map: noise(["#efe9da", "#f4efe3"], (x, y) => (y % 3 === 1 && x > 2 && x < 13 ? "#a59c86" : undefined)), roughness: 0.9, emissive: "#fff", emissiveIntensity: 0.06 });
  for (const s of [-1, 1]) { const leaf = new THREE.Group(); leaf.rotation.z = s * 0.16; book.add(leaf); box(0.46, 0.05, 0.62, paper, s * 0.23, 0.03, 0, leaf); box(0.5, 0.03, 0.68, shell, s * 0.25, -0.01, 0, leaf); }
  const shine = glow(room.rim, 1.9, 0.22); shine.position.y = 0.9; lectern.add(shine);
  hits.push({ o: lectern, label: "Read the journal", go: () => show("journal") });

  /* -------------------------------------------------------------- panels */
  const VIEW = { // yaw, pitch, distance, and what the camera looks at
    player: [(-d.angle * Math.PI) / 180, inWorld ? 0.15 : 0.11, (inWorld ? 13.4 : 11.1) - d.zoom * 0.05, [0, 1.3, 0]], squad: [0, 0.14, 7.5 + Math.min(4, d.squad.length) * 1.55, [0, 1.3, 0]], medals: [0, 0.15, 18, [0, 0.9, -3.2]], stats: [0.5, 0.1, 5.4, [-3.3, 1.4, 0.7]],
    chest: [-0.3, 0.36, 5.2, [2.5 * near, 0.7, 0.2]], journal: [-0.15, 0.55, 4.2, [1.75, 0.95, 1.75]], worlds: [0.5, 0.3, 11, [0, 1.3, 0]], pets: [0.12, 0.42, d.preview ? 9.6 : 12.8, [0, 0.25, 0.3]],
  };
  const want = { yaw: 2.4, pitch: 0.5, dist: 19, at: new THREE.Vector3(0, 1.2, 0), shift: 0 }, now = { yaw: -1.1, pitch: 0.32, dist: 17, at: want.at.clone(), shift: 0 };
  let open = "player", touched = 0;
  const narrow = () => innerWidth < 860;
  function show(id, medal) {
    open = id;
    if (id === "squad") meet();
    if (id === "pets") yard ??= window.cultYard?.({ d, pets: mine, island, box, slab: slab || obsidian, label, glow, hits, hero, person: main, calm });
    const v = VIEW[id], far = narrow() ? 1.35 : 1;
    Object.assign(want, { yaw: v[0], pitch: v[1], dist: v[2] * far, shift: id === "player" || d.preview ? 0 : 1 }); want.at.set(...v[3]);
    const podest = medal !== undefined && hits.find((x) => x.medal === medal);
    if (podest) { const h = podest; want.at.set(h.o.position.x, 1.5, h.o.position.z); want.dist = 5.6 * far; want.yaw = Math.atan2(-h.o.position.x, 9) * -0.6; }
    for (const p of $$("[data-panel]")) p.classList.toggle("on", p.dataset.panel === id);
    for (const b of $$(".hot [data-go]")) b.setAttribute("aria-pressed", String(b.dataset.go === id));
    document.body.classList.toggle("reading", id !== "player");
    for (const li of $$("[data-medal]")) li.classList.toggle("lit", Number(li.dataset.medal) === medal);
    if (medal !== undefined) $(`[data-medal="${medal}"]`)?.scrollIntoView({ block: "nearest" });
    touched = performance.now();
  }
  for (const b of $$(".hot [data-go]")) b.onclick = () => show(b.dataset.go);
  for (const b of $$("[data-close]")) b.onclick = () => { show("player"); $('.hot [data-go="player"]').focus({ preventScroll: true }); };
  for (const li of $$("[data-medal]")) li.onclick = () => show("medals", Number(li.dataset.medal));
  addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const list = $$(".hot [data-go]"), i = Number(e.key) - 1;
    if (list[i]) list[i].click();
    else if (e.key === "Escape") show("player");
    else if (e.key.toLowerCase() === "e") show(open === "chest" ? "player" : "chest");
    else if (e.key === " " && e.target === canvas) { e.preventDefault(); poke(); }
    else if (e.target === canvas && /^Arrow/.test(e.key)) { e.preventDefault(); if (e.key === "ArrowLeft") want.yaw -= 0.25; if (e.key === "ArrowRight") want.yaw += 0.25; if (e.key === "ArrowUp") want.dist = Math.max(3.4, want.dist - 1); if (e.key === "ArrowDown") want.dist = Math.min(20, want.dist + 1); touched = performance.now(); }
  });

  /* --------------------------------------------- pointing, turning, zooming */
  const tip = $("#tip"), say = $("#say"), ray = new THREE.Raycaster(), mouse = new THREE.Vector2(9, 9), fingers = new Map();
  let moved = 0, pinch = 0, hover = null, jump = 0, sayUntil = 0, said = 0;
  const poke = () => { jump = performance.now(); say.textContent = d.lines[said++ % d.lines.length]; sayUntil = jump + 4200; };
  hits.push({ o: body, label: d.name, go: poke });
  if (pet) hits.push({ o: pet.group, label: first.name, go: () => { petHop = performance.now(); } });
  const find = () => {
    ray.setFromCamera(mouse, cam);
    let best = null;
    for (const h of hits) { if (play?.me.on && h.o !== body && h.o !== pet?.group) continue; if (h.o === pet?.group ? !perch.visible : h.o === body ? !hero.visible : !h.o.visible || (h.o.parent === crew && !crew.visible) || (yard && h.o.parent === yard.group && !yard.group.visible) || (h.o.parent === podium && !podium.visible)) continue; const r = ray.intersectObject(h.o, true)[0]; if (r && (!best || r.distance < best.r)) best = { h, r: r.distance }; }
    return best?.h ?? null;
  };
  const aim = (e) => { const r = canvas.getBoundingClientRect(); mouse.set(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2); };
  canvas.onpointerdown = (e) => { fingers.set(e.pointerId, [e.clientX, e.clientY]); canvas.setPointerCapture(e.pointerId); moved = 0; aim(e); };
  canvas.onpointermove = (e) => {
    aim(e);
    const f = fingers.get(e.pointerId);
    if (!f) return;
    const dx = e.clientX - f[0], dy = e.clientY - f[1];
    fingers.set(e.pointerId, [e.clientX, e.clientY]);
    moved += Math.abs(dx) + Math.abs(dy); touched = performance.now();
    if (fingers.size === 2) { const [a, b] = [...fingers.values()], gap = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) want.dist = Math.min(20, Math.max(3.4, (want.dist * pinch) / gap)); pinch = gap; return; }
    want.yaw -= dx * 0.007; want.pitch = Math.min(1.15, Math.max(-0.7, want.pitch + dy * 0.005));
  };
  canvas.onpointerup = canvas.onpointercancel = (e) => { fingers.delete(e.pointerId); pinch = 0; if (e.type === "pointerup" && moved < 7) { aim(e); find()?.go(); } if (e.pointerType !== "mouse") mouse.set(9, 9); };
  canvas.onpointerleave = () => mouse.set(9, 9);
  canvas.addEventListener("wheel", (e) => { e.preventDefault(); want.dist = Math.min(20, Math.max(3.4, want.dist * (1 + Math.sign(e.deltaY) * 0.09))); touched = performance.now(); }, { passive: false });

  /* ---------------------------------------------------------------- frames */
  const size = () => { const w = canvas.clientWidth, h = canvas.clientHeight; gl.setSize(w, h, false); cam.aspect = w / h; cam.fov = w < h ? 46 : 34; cam.updateProjectionMatrix(); };
  addEventListener("resize", size);
  const tmp = new THREE.Vector3(), lerp = (a, b, k) => a + (b - a) * k;
  const screen = (v) => { tmp.copy(v).project(cam); return [((tmp.x + 1) / 2) * canvas.clientWidth, ((1 - tmp.y) / 2) * canvas.clientHeight]; };
  // a phone may take the graphics away from a page in the background: show the plain page, and start again when it gives them back
  let lost = false;
  const clear = (from, dir, far) => { for (let r = 0.9; r < far; r += 0.15) if (W.solid(from.x + dir.x * r, from.y + dir.y * r, from.z + dir.z * r)) return r - 0.25; return far; };
  canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); lost = true; document.body.classList.remove("live"); });
  canvas.addEventListener("webglcontextrestored", () => location.reload());
  if (d.preview) addEventListener("pagehide", () => { lost = true; gl.forceContextLoss(); }); // the editor builds many scenes
  let facing = 0, reach = 99, frames = 0, last = 0, lookY = 0, lookX = 0;
  function frame(ms) {
    requestAnimationFrame(frame);
    if (document.hidden || lost) return;
    const t = ms / 1000, dt = Math.min(0.05, t - last); last = t;
    const k = calm ? 1 : 1 - Math.exp(-dt * 3.4);
    if (play?.me.on) play.step(dt, t);
    const sway = !play?.me.on && !calm && open === "player" && ms - touched > 2500 ? Math.sin(t * 0.2) * 0.2 : 0;
    const peekX = !calm && !play?.me.on && mouse.x < 2 && !fingers.size ? mouse.x : 0, peekY = peekX ? mouse.y : 0; // the camera leans with the pointer
    now.yaw = lerp(now.yaw, want.yaw + sway + peekX * 0.1, k); now.pitch = lerp(now.pitch, want.pitch - peekY * 0.06 + (calm ? 0 : Math.sin(t * 0.17) * 0.03), k); now.dist = lerp(now.dist, want.dist * (cam.aspect < 1 && open === "player" ? 1.18 : 1), k); now.at.lerp(want.at, k); now.shift = lerp(now.shift, want.shift, k);
    cam.position.set(now.at.x + Math.sin(now.yaw) * Math.cos(now.pitch) * now.dist, now.at.y + Math.sin(now.pitch) * now.dist, now.at.z + Math.cos(now.yaw) * Math.cos(now.pitch) * now.dist);
    const around = W && (play?.me.on || open === "player" || open === "worlds" || !W.own);
    if (around) { // like the game's own camera: come closer instead of looking through a block
      tmpV.copy(cam.position).sub(now.at); const far = tmpV.length(), free = Math.max(play?.me.on ? 0.7 : 2.8, clear(now.at, tmpV.normalize(), far)); // a wall is see-through from behind
      reach = free < reach ? free : lerp(reach, free, 0.08); cam.position.copy(now.at).addScaledVector(tmpV, Math.min(far, reach));
    }
    cam.lookAt(now.at);
    { const w = canvas.clientWidth, h = canvas.clientHeight; if (narrow()) cam.setViewOffset(w, h, 0, h * (0.22 * now.shift + 0.02), w, h); else cam.setViewOffset(w, h, w * 0.15 * now.shift, 0, w, h); }

    // the pose the player chose in the launcher
    const s = calm ? 0 : t;
    strike(main, s, ms - jump < 520 && jump ? Math.sin(((ms - jump) / 520) * Math.PI) * 0.75 : 0);
    if (open === "squad") mates.forEach((m, i) => { strike(m, s + i * 3.1); m.g.position.y = Math.sin(s * 0.8 + i * 1.7) * 0.11; });
    if (!W) { hero.position.y = Math.sin(s * 0.8) * 0.1; hero.rotation.x = Math.sin(s * 0.5) * 0.018; hero.rotation.z = Math.cos(s * 0.43) * 0.018; }
    hero.rotation.y = d.pose === "walk" && !calm ? t * 0.35 : facing; // the block turns while somebody walks on it
    const turn = hero.rotation.y;
    // the head follows the pointer, or the camera when there is none
    const near = mouse.x < 2, wantY = near ? mouse.x * 0.95 + now.yaw - turn : now.yaw - turn, a = Math.atan2(Math.sin(wantY), Math.cos(wantY));
    lookY = lerp(lookY, Math.max(-1.1, Math.min(1.1, a)), calm ? 1 : 0.09); lookX = lerp(lookX, near ? -mouse.y * 0.5 + 0.1 : 0, calm ? 1 : 0.09);
    main.P.head.rotation.set(lookX, lookY, d.pose === "wave" ? 0.06 : 0);

    for (const f of fires) {
      const q = s * 9 + f.p; f.fire.scale.set(1 + Math.sin(q * 0.7) * 0.06, 1 + Math.sin(q) * 0.12 + Math.sin(q * 2.3) * 0.07, 1); f.light.intensity = f.power * (1 + Math.sin(q) * 0.12 + Math.sin(q * 1.7) * 0.1);
      f.smoke.forEach((p, i) => { const u = (s * 0.28 + i / 4) % 1; p.position.set(Math.sin(u * 5 + i) * 0.08, f.s * (1 + u * 2.6), 0); p.material.opacity = 0.16 * Math.sin(u * Math.PI); p.scale.setScalar(f.s * (0.3 + u * 0.7)); });
    }
    for (const [o, i, y] of spinning) { o.rotation.y = calm ? 0 : Math.sin(t * 0.8 + i) * 0.55; o.position.y = y + (calm ? 0 : Math.sin(t * 1.7 + i) * 0.07); }
    podium.children.forEach((g, i) => { g.position.y = Math.sin(s * 0.7 + i * 1.3) * 0.13; g.rotation.z = Math.sin(s * 0.5 + i) * 0.03; });
    chest.position.y = 0.15 + Math.sin(s * 0.65 + 2) * 0.13; chest.rotation.z = Math.sin(s * 0.5) * 0.035;
    const peep = s % 11 > 9.6 ? -0.3 - Math.sin(s * 22) * 0.04 : 0; // something in the chest wants out
    lid.rotation.x = lerp(lid.rotation.x, open === "chest" ? -1.15 : hover?.o === chest ? -0.35 : peep, 0.12);
    stars.forEach((p, i) => { p.rotation.y = s * 0.006 * (i + 1); p.material.opacity = 0.6 + Math.sin(s * (0.9 + i * 0.5) + i * 2) * 0.28; });
    clouds.forEach(([c, x, y], i) => c.position.set(x + Math.sin(s * 0.09 + i * 2) * 2.4, y + Math.cos(s * 0.07 + i) * 1.4, c.position.z));
    { const c = s % 9, u = c / 1.1; comet.material.opacity = s && u < 1 ? Math.sin(u * Math.PI) * 0.9 : 0; const side = ((s / 9) | 0) % 3; comet.position.set(-9 + side * 4 + u * 9, 8.5 - side - u * 4, -14); }
    loose.forEach((b, i) => {
      if (i < DRIFT) { dummy.position.set(b.x + Math.sin(s * b.v * 0.6 + b.p) * 0.5, b.y + Math.sin(s * b.v + b.p) * 0.6, b.z); dummy.rotation.set(s * b.v + b.p, s * b.v * 0.7, b.p); dummy.scale.setScalar(b.size); }
      else { const u = (s * b.v + b.p) % 1; dummy.position.set(b.x, hero.position.y - 0.05 - u * u * 3.4, b.z); dummy.rotation.set(u * 5, u * 4, 0); dummy.scale.setScalar(open === "player" ? b.size * (1 - u) : 0); }
      dummy.updateMatrix(); bits.setMatrixAt(i, dummy.matrix);
    });
    bits.instanceMatrix.needsUpdate = true;
    for (let i = 0; i < ring.count; i++) { const a = (i / ring.count) * 6.283 + s * 0.16, r = 1.75 + Math.sin(i * 7.1) * 0.14; dummy.position.set(Math.cos(a) * r, 0.1 + Math.sin(a + s * 0.3) * 0.2 + Math.sin(i * 3.7) * 0.05, Math.sin(a) * r); dummy.rotation.set(s + i, s * 0.8, 0); dummy.scale.setScalar(0.018 + 0.022 * Math.abs(Math.sin(i * 2.3 + s))); dummy.updateMatrix(); ring.setMatrixAt(i, dummy.matrix); }
    ring.instanceMatrix.needsUpdate = true;
    if (hover && hover.o !== body) { hover.o.getWorldPosition(tmpV); tmpV.y += 1.9; } else tmpV.set(Math.cos(s * 0.55) * 1.35 + (open === "player" ? 0 : want.at.x), (open === "player" ? 1.5 : want.at.y + 0.4) + Math.sin(s * 0.9) * 0.75, Math.sin(s * 0.55) * 1.35 + (open === "player" ? 0 : want.at.z));
    wisp.position.lerp(tmpV, calm ? 1 : 0.045); spark.rotation.set(s * 1.3, s, 0);
    tail.forEach((g, i) => g.position.lerp(i ? tail[i - 1].position : wisp.position, calm ? 1 : 0.3));
    motes.forEach(([p, v], i) => { const y = spots[i * 3 + 1] + room.rise * v * dt; spots[i * 3 + 1] = y > 7 ? 0 : y < 0 ? 7 : y; spots[i * 3] += Math.sin(t * v * 0.6 + p) * 0.12 * dt; });
    dust.geometry.attributes.position.needsUpdate = true;
    loot.material.opacity = lerp(loot.material.opacity, open === "chest" ? 0.7 : 0.12, 0.08);
    if (!calm) { board.rotation.y = 0.5 + Math.sin(t * 0.4) * 0.1; lectern.rotation.y = -0.25 + Math.sin(t * 0.5) * 0.14; holo.position.y = 1.45 + Math.sin(t * 1.1) * 0.04; book.position.y = 0.95 + Math.sin(t * 1.3 + 1) * 0.05; }

    const h = mouse.x < 2 && !fingers.size ? find() : null;
    if (h !== hover) { hover = h; canvas.style.cursor = h ? "pointer" : ""; tip.textContent = h?.label ?? ""; tip.hidden = !h; }
    if (hover) { tip.style.left = ((mouse.x + 1) / 2) * canvas.clientWidth + "px"; tip.style.top = ((1 - mouse.y) / 2) * canvas.clientHeight + "px"; }
    if (pet) { perch.visible = open === "player" || open === "worlds"; const u = ms - petHop < 600 ? Math.sin(((ms - petHop) / 600) * Math.PI) : 0; pet.tick(s, false); pet.group.position.y = u * 0.5; if (!W) perch.position.y = 0.25 + Math.sin(s * 0.9 + 2) * 0.09; perch.rotation.y = Math.sin(s * 0.3) * 0.5 + (u ? u * 3 : 0) + (W?.own ? facing : 0.2); }
    hero.visible = open === "player" || open === "worlds" || open === "pets"; if (yard) { yard.group.visible = open === "pets"; if (open === "pets") yard.step(dt, t, hero.position.y + deck); } crew.visible = open === "squad"; podium.visible = open === "player" || open === "medals"; board.visible = open === "stats"; chest.visible = (open === "player" && !W?.own && !play?.me.on) || open === "chest"; if ((W?.own || play?.me.on) && open === "player") podium.visible = false; lectern.visible = open === "journal"; for (const g of podium.children) g.visible = open === "medals" || Math.abs(g.position.x) < 2; // one thing at a time, on black
    const talking = ms < sayUntil && open === "player"; say.hidden = !talking;
    if (talking) { const [x, y] = screen(new THREE.Vector3(0, hero.position.y + main.stand.position.y + 2.5 + body.position.y, main.stand.position.z)); say.style.left = x + "px"; say.style.top = y + "px"; }
    ring.visible = d.ring && open === "player" && !play?.me.on; wisp.visible = !play?.me.on; for (const g of tail) g.visible = wisp.visible; bits.visible = open !== "stats" && !around;
    if (W) {
      W.group.visible = around; if (around) W.tick(calm ? 0 : t, calm ? 0 : dt, cam);
      halo.visible = comet.visible = dawn.visible = !around; for (const [c] of clouds) c.visible = !around; for (const l of rims) l.intensity = around ? 0 : 30 * glowing;
      key.intensity = around ? 30 : 340; face.intensity = around ? 0.35 : 0.95; lamp.intensity = around ? 1.5 : 5;
      scene.fog.near = around ? 24 : 19; scene.fog.far = around ? 64 : 38; if (around) scene.fog.color.copy(W.sky()); else scene.fog.color.set("#000");
      if (around) for (const p of stars) p.material.opacity *= W.stars();
    }
    gl.shadowMap.needsUpdate = !around || frames++ % 3 === 0; // a whole world casts shadows, so less often
    shade(t, around);
  }
  const shade = (t, around) => {
    if (paint3D?.on) paint3D.render(scene, cam, calm ? 0 : t, around ? W.sunAt() : halo.position); else gl.render(scene, cam);
  };

  /** Puts somebody's world around them: the one they chose, or another they share. */
  const blocks = async (b) => { if (typeof b !== "string") return b; const r = await fetch(b); if (!r.ok) throw new Error("no world"); return r.json(); };
  const settle = async (world, piece) => {
    const next = world && world !== "none" ? await window.cultWorld({ ...d, world, build: piece && (await blocks(piece)), get time() { return d.time; } }, scene) : null;
    W?.drop(); W = next; facing = 0; VIEW.player[0] = (-d.angle * Math.PI) / 180; reach = 99;
    key.castShadow = !W; document.body.classList.toggle("world", !!W);
    deck = W?.own ? 0 : home; corners.position.y = deck - home; if (main.block) main.block.visible = !W?.own;
    if (W) { hero.position.y = 0; hero.rotation.set(0, 0, 0); } else { halo.visible = comet.visible = true; for (const [c] of clouds) c.visible = true; for (const l of rims) l.intensity = 30 * glowing; key.intensity = 340; face.intensity = 0.95; lamp.intensity = 5; scene.fog.near = 19; scene.fog.far = 38; scene.fog.color.set("#000"); }
    if (W?.own) { // face the side with the most room
      const from = new THREE.Vector3(0, 1.3, 0), room = (a) => clear(from, tmpV.set(Math.sin(a) * 0.98, 0.17, Math.cos(a) * 0.98), 12) - Math.abs(a) * 0.3;
      facing = Array.from({ length: 24 }, (_, i) => ((i - 12) / 12) * Math.PI).reduce((a, b) => (room(b) > room(a) ? b : a), 0); VIEW.player[0] += facing;
    }
    if (pet) { const a = facing - 1.25 * near, x = Math.sin(a) * 1.5, z = Math.cos(a) * 1.5; perch.position.set(x, W ? W.floor(x, 1.2, z) : 0.25, z); if (pet.block) pet.block.visible = !W; }
  };
  try { await settle(d.world, d.build); } catch { d.world = "none"; await settle("none"); } // an unreadable build: the void
  // in the void there is no sun, so the look lights the player itself
  const dawn = glow("#fff", 7, 0); dawn.position.set(-3.4, 3.6, -9); dawn.material.toneMapped = false; island.add(dawn);
  const own = { light: key.color.clone(), rim: new THREE.Color(room.rim) };
  const relight = (v) => {
    const k = v?.lights ? Math.min(1, (v.tint || 0) / 60) : 0, c = new THREE.Color(v?.lights || "#fff");
    key.color.copy(own.light).lerp(c, k * 0.75); for (const l of rims) l.color.copy(own.rim).lerp(c, k); for (const s of [halo, ...clouds.map((x) => x[0])]) s.material.color.copy(own.rim).lerp(c, k);
    dawn.material.color.copy(c).multiplyScalar(2.4); dawn.material.opacity = (v?.rays || 0) / 160;
  };
  if (d.shader || d.preview) { paint3D = window.cultLook(gl); paint3D.set(d.shader); relight(d.shader); }
  if (d.preview) addEventListener("message", (e) => { if (e.source === parent && e.data?.shader) { paint3D.set(e.data.shader); relight(e.data.shader); } }); // the sliders in the launcher
  main.ready.then((url) => {
    $("main").style.setProperty("--skin", `url(${url})`); // also for a head drawn here
    document.body.classList.add("live");
    size(); show(d.open || "player"); if (calm || d.preview) Object.assign(now, { yaw: want.yaw, pitch: want.pitch, dist: want.dist });
    if (!d.preview) setTimeout(() => { if (open === "player") poke(); }, 2600);
    requestAnimationFrame(frame);
    if (d.preview || !window.cultPlay) return;
    d.ownTime = d.time;
    play = window.cultPlay({
      d, scene, cam, canvas, want, now, person, strike, label, glow, line, show, world: () => W, facing: () => facing,
      async enter(slot) { const w = d.worlds.find((x) => x.slot === slot); if (w) { await settle("build", w.piece || w.url); away = true; } else if (!W) throw new Error("no world"); Object.assign(cam, { near: 0.1 }); cam.fov = narrow() ? 68 : 58; cam.updateProjectionMatrix(); return w?.name || d.place || { cherry: "Cherry grove", nether: "The Nether", end: "The End", snow: "Snowy forest", beach: "Beach" }[d.world] || "World"; },
      leave() { const back = () => { size(); show("player"); }; if (away) { away = false; settle(d.world, d.build).then(back, back); } else back(); },
      look(values, time) { paint3D ??= window.cultLook(gl); paint3D.set(values); relight(values); d.time = time; },
      draw() { shade(last, W && (play.me.on || open === "player" || !W.own)); },
    });
  });
  let away = false;
})();

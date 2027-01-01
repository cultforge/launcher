/* The player's pets, as in Minecraft: the shapes are the game's own model definitions (tools: pets/Dump.java) and the skins its own textures
   (window.CULT_PET_SKINS: name -> picture; the launcher reads them from the installed game). Needs window.THREE. */
(() => {
  const T = window.THREE;
  const MODELS = {"cat":[[64,32],[[0,0,0],[0,0,0],[],{"body":[[0,12,-10],[1.5708,0,0],[[-2,3,-8,4,16,6,20,0,0,0]],{}],"head":[[0,15,-9],[0,0,0],[[-2.5,-2,-3,5,4,5,0,0,0,0],[-1.5,-0.001,-4,3,2,2,0,24,0,0],[-2,-3,0,1,1,2,0,10,0,0],[1,-3,0,1,1,2,6,10,0,0]],{}],"left_front_leg":[[1.2,14.1,-5],[0,0,0],[[-1,0,0,2,10,2,40,0,0,0]],{}],"left_hind_leg":[[1.1,18,5],[0,0,0],[[-1,0,1,2,6,2,8,13,0,0]],{}],"right_front_leg":[[-1.2,14.1,-5],[0,0,0],[[-1,0,0,2,10,2,40,0,0,0]],{}],"right_hind_leg":[[-1.1,18,5],[0,0,0],[[-1,0,1,2,6,2,8,13,0,0]],{}],"tail1":[[0,15,8],[0.9,0,0],[[-0.5,0,0,1,8,1,0,15,0,0]],{}],"tail2":[[0,20,14],[0,0,0],[[-0.5,0,0,1,8,1,4,15,-0.02,0]],{}]}]],"donkey":[[64,64],[[0,0,0],[0,0,0],[],{"body":[[0,11,5],[0,0,0],[[-5,-8,-17,10,10,22,0,32,0.05,0]],{"tail":[[0,-5,2],[0.5236,0,0],[[-1.5,0,0,3,14,4,42,36,0,0]],{}]}],"head_parts":[[0,4,-12],[0.5236,0,0],[[-2.05,-6,-2,4,12,7,0,35,0,0]],{"head":[[0,0,0],[0,0,0],[[-3,-11,-2,6,5,7,0,13,0,0]],{"left_ear":[[1.25,-10,4],[0.2618,0,0.2618],[[-1,-7,0,2,7,1,0,12,0,0]],{}],"right_ear":[[-1.25,-10,4],[0.2618,0,-0.2618],[[-1,-7,0,2,7,1,0,12,0,0]],{}]}],"mane":[[0,0,0],[0,0,0],[[-1,-11,5.01,2,16,2,56,36,0,0]],{}]}],"left_front_leg":[[4,14,-12],[0,0,0],[[-3,-1.01,-1.9,4,11,4,48,21,0,1]],{}],"left_hind_leg":[[4,14,7],[0,0,0],[[-3,-1.01,-1,4,11,4,48,21,0,1]],{}],"right_front_leg":[[-4,14,-12],[0,0,0],[[-1,-1.01,-1.9,4,11,4,48,21,0,0]],{}],"right_hind_leg":[[-4,14,7],[0,0,0],[[-1,-1.01,-1,4,11,4,48,21,0,0]],{}]}]],"fox":[[48,32],[[0,0,0],[0,0,0],[],{"body":[[0,16,-6],[1.5708,0,0],[[-3,3.999,-3.5,6,11,6,24,15,0,0]],{"tail":[[-4,15,-1],[-0.0524,0,0],[[2,0,-1,4,9,5,30,0,0,0]],{}]}],"head":[[-1,16.5,-3],[0,0,0],[[-3,-2,-5,8,6,6,1,5,0,0]],{"left_ear":[[0,0,0],[0,0,0],[[3,-4,-4,2,2,1,15,1,0,0]],{}],"nose":[[0,0,0],[0,0,0],[[-1,2.01,-8,4,2,3,6,18,0,0]],{}],"right_ear":[[0,0,0],[0,0,0],[[-3,-4,-4,2,2,1,8,1,0,0]],{}]}],"left_front_leg":[[-1,17.5,0],[0,0,0],[[2,0.5,-1,2,6,2,4,24,0.001,0]],{}],"left_hind_leg":[[-1,17.5,7],[0,0,0],[[2,0.5,-1,2,6,2,4,24,0.001,0]],{}],"right_front_leg":[[-5,17.5,0],[0,0,0],[[2,0.5,-1,2,6,2,13,24,0.001,0]],{}],"right_hind_leg":[[-5,17.5,7],[0,0,0],[[2,0.5,-1,2,6,2,13,24,0.001,0]],{}]}]],"horse":[[64,64],[[0,0,0],[0,0,0],[],{"body":[[0,11,5],[0,0,0],[[-5,-8,-17,10,10,22,0,32,0.05,0]],{"tail":[[0,-5,2],[0.5236,0,0],[[-1.5,0,0,3,14,4,42,36,0,0]],{}]}],"head_parts":[[0,4,-12],[0.5236,0,0],[[-2.05,-6,-2,4,12,7,0,35,0,0]],{"head":[[0,0,0],[0,0,0],[[-3,-11,-2,6,5,7,0,13,0,0]],{"left_ear":[[0,0,0],[0,0,0],[[0.55,-13,4,2,3,1,19,16,-0.001,0]],{}],"right_ear":[[0,0,0],[0,0,0],[[-2.55,-13,4,2,3,1,19,16,-0.001,0]],{}]}],"mane":[[0,0,0],[0,0,0],[[-1,-11,5.01,2,16,2,56,36,0,0]],{}]}],"left_front_leg":[[4,14,-12],[0,0,0],[[-3,-1.01,-1.9,4,11,4,48,21,0,1]],{}],"left_hind_leg":[[4,14,7],[0,0,0],[[-3,-1.01,-1,4,11,4,48,21,0,1]],{}],"right_front_leg":[[-4,14,-12],[0,0,0],[[-1,-1.01,-1.9,4,11,4,48,21,0,0]],{}],"right_hind_leg":[[-4,14,7],[0,0,0],[[-1,-1.01,-1,4,11,4,48,21,0,0]],{}]}]],"llama":[[128,64],[[0,0,0],[0,0,0],[],{"body":[[0,5,2],[1.5708,0,0],[[-6,-10,-7,12,18,10,29,0,0,0]],{}],"head":[[0,7,-6],[0,0,0],[[-2,-14,-10,4,4,9,0,0,0,0],[-4,-16,-6,8,18,6,0,14,0,0],[-4,-19,-4,3,3,2,17,0,0,0],[1,-19,-4,3,3,2,17,0,0,0]],{}],"left_front_leg":[[3.5,10,-5],[0,0,0],[[-2,0,-2,4,14,4,29,29,0,0]],{}],"left_hind_leg":[[3.5,10,6],[0,0,0],[[-2,0,-2,4,14,4,29,29,0,0]],{}],"right_front_leg":[[-3.5,10,-5],[0,0,0],[[-2,0,-2,4,14,4,29,29,0,0]],{}],"right_hind_leg":[[-3.5,10,6],[0,0,0],[[-2,0,-2,4,14,4,29,29,0,0]],{}]}]],"parrot":[[32,32],[[0,0,0],[0,0,0],[],{"body":[[0,16.5,-3],[0,0,0],[[-1.5,0,-1.5,3,6,3,2,8,0,0]],{}],"head":[[0,15.69,-2.76],[0,0,0],[[-1,-1.5,-1,2,3,2,2,2,0,0]],{"beak1":[[0,-0.5,-1.5],[0,0,0],[[-0.5,-1,-0.5,1,2,1,11,7,0,0]],{}],"beak2":[[0,-1.75,-2.45],[0,0,0],[[-0.5,0,-0.5,1,2,1,16,7,0,0]],{}],"feather":[[0,-2.15,0.15],[0,0,0],[[0,-4,-2,0,5,4,2,18,0,0]],{}],"head2":[[0,-2,-1],[0,0,0],[[-1,-0.5,-2,2,1,4,10,0,0,0]],{}]}],"left_leg":[[1,22,-1.05],[0,0,0],[[-0.5,0,-0.5,1,2,1,14,18,0,0]],{}],"left_wing":[[1.5,16.94,-2.76],[0,0,0],[[-0.5,0,-1.5,1,5,3,19,8,0,0]],{}],"right_leg":[[-1,22,-1.05],[0,0,0],[[-0.5,0,-0.5,1,2,1,14,18,0,0]],{}],"right_wing":[[-1.5,16.94,-2.76],[0,0,0],[[-0.5,0,-1.5,1,5,3,19,8,0,0]],{}],"tail":[[0,21.07,1.16],[0,0,0],[[-1.5,-1,-1,3,4,1,22,1,0,0]],{}]}]],"wolf":[[64,32],[[0,0,0],[0,0,0],[],{"body":[[0,14,2],[1.5708,0,0],[[-3,-2,-3,6,9,6,18,14,0,0]],{}],"head":[[-1,13.5,-7],[0,0,0],[],{"real_head":[[0,0,0],[0,0,0],[[-2,-3,-2,6,6,4,0,0,0,0],[-2,-5,0,2,2,1,16,14,0,0],[2,-5,0,2,2,1,16,14,0,0],[-0.5,-0.001,-5,3,3,4,0,10,0,0]],{}]}],"left_front_leg":[[0.5,16,-4],[0,0,0],[[0,0,-1,2,8,2,0,18,0,0]],{}],"left_hind_leg":[[0.5,16,7],[0,0,0],[[0,0,-1,2,8,2,0,18,0,0]],{}],"right_front_leg":[[-2.5,16,-4],[0,0,0],[[0,0,-1,2,8,2,0,18,0,0]],{}],"right_hind_leg":[[-2.5,16,7],[0,0,0],[[0,0,-1,2,8,2,0,18,0,0]],{}],"tail":[[-1,12,8],[0.6283,0,0],[],{"real_tail":[[0,0,0],[0,0,0],[[0,0,-1,2,8,2,9,18,0,0]],{}]}],"upper_body":[[-1,14,-3],[1.5708,0,0],[[-3,-3,-3,8,6,7,21,0,0,0]],{}]}]]};
  const SAME = {"mule": "donkey", "trader_llama": "llama", "skeleton_horse": "horse", "zombie_horse": "horse"}, SIZE = { cat: 0.8, horse: 1.1, donkey: 0.87, mule: 0.92, skeleton_horse: 1, zombie_horse: 1 };
  const DYES = ["#f9fffe", "#f9801d", "#c74ebd", "#3ab3da", "#fed83d", "#80c71f", "#f38baa", "#474f52", "#9d9d97", "#169c9c", "#8932b8", "#3c44aa", "#835432", "#5e7c16", "#b02e26", "#1d1d21"];

  /** One box of a model: position and texture place as the game does it (y points down, the front is -z). */
  const cube = ([x, y, z, w, h, d, u, v, grow, mirror], [tw, th], out) => {
    let x0 = x - grow, x1 = x + w + grow; const y0 = y - grow, y1 = y + h + grow, z0 = z - grow, z1 = z + d + grow; if (mirror) [x0, x1] = [x1, x0];
    const A = [x0, y0, z0], B = [x1, y0, z0], C = [x1, y1, z0], D = [x0, y1, z0], E = [x0, y0, z1], F = [x1, y0, z1], G = [x1, y1, z1], H = [x0, y1, z1], a = u + d, b = a + w, c = v + d, e = c + h, s = mirror ? -1 : 1;
    for (const [q, n, u0, v0, u1, v1] of [[[F, E, A, B], [0, -1, 0], a, v, b, c], [[C, D, H, G], [0, 1, 0], b, c, b + w, v], [[A, E, H, D], [-s, 0, 0], u, c, a, e], [[B, A, D, C], [0, 0, -1], a, c, b, e], [[F, B, C, G], [s, 0, 0], b, c, b + d, e], [[E, F, G, H], [0, 0, 1], b + d, c, b + d + w, e]]) {
      const at = out.p.length / 3, uv = [[u1, v0], [u0, v0], [u0, v1], [u1, v1]];
      q.forEach((k, i) => { out.p.push(...k); out.n.push(...n); out.t.push(uv[i][0] / tw, 1 - uv[i][1] / th); });
      out.i.push(...(mirror ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]).map((k) => k + at));
    }
  };

  /** Coat, markings and dyed collar on one canvas. */
  const skin = (p, [w, h]) => {
    const c = document.createElement("canvas"); c.width = w; c.height = h; const g = c.getContext("2d"), t = new T.CanvasTexture(c); t.magFilter = t.minFilter = T.NearestFilter; t.generateMipmaps = false; t.colorSpace = T.SRGBColorSpace;
    const own = window.CULT_PET_SKINS || {}, load = (name) => new Promise((ok) => { if (!own[name]) return ok(null); const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = own[name]; });
    const dog = p.kind === "wolf", collar = p.collar >= 0 && (dog || p.kind === "cat") ? (dog ? "wolf__wolf_collar" : "cat__cat_collar") : "";
    const done = Promise.all([p.look, p.mark, collar].map((n) => load(n || ""))).then(([coat, mark, band]) => {
      if (coat) g.drawImage(coat, 0, 0, w, h); else { g.fillStyle = "#a8917a"; g.fillRect(0, 0, w, h); }
      if (mark) g.drawImage(mark, 0, 0, w, h);
      if (band) { const k = document.createElement("canvas"); k.width = w; k.height = h; const x = k.getContext("2d"); x.drawImage(band, 0, 0, w, h); x.globalCompositeOperation = "multiply"; x.fillStyle = DYES[p.collar] || DYES[14]; x.fillRect(0, 0, w, h); x.globalCompositeOperation = "destination-in"; x.drawImage(band, 0, 0, w, h); g.drawImage(k, 0, 0); }
      t.needsUpdate = true;
    });
    return [t, done];
  };

  /** A pet: { group, top, reach, ready, tick(t, moving, act) }; it looks along +z, and act is "eat" or "sleep". p: kind, look, mark, collar, baby. With a party hat on its birthday. */
  window.cultPet = (p, { hat } = {}) => {
    const kind = SAME[p.kind] || p.kind, [size, root] = MODELS[kind] || MODELS.wolf, [map, ready] = skin(p, size), mat = new T.MeshLambertMaterial({ map, alphaTest: 0.3, side: T.DoubleSide });
    const group = new T.Group(), all = new T.Group(), flip = new T.Group(), parts = {}; group.add(all); all.add(flip); flip.rotation.x = Math.PI; flip.position.y = 1.5;
    const build = (name, [at, turn, cubes, kids], to) => {
      const g = new T.Group(); g.position.set(...at).multiplyScalar(1 / 16); g.rotation.set(...turn, "ZYX"); to.add(g); parts[name] = g; g.userData.r = turn;
      if (cubes.length) { const o = { p: [], n: [], t: [], i: [] }; for (const c of cubes) cube(c, size, o); const b = new T.BufferGeometry(); b.setAttribute("position", new T.Float32BufferAttribute(o.p.map((x) => x / 16), 3)); b.setAttribute("normal", new T.Float32BufferAttribute(o.n, 3)); b.setAttribute("uv", new T.Float32BufferAttribute(o.t, 2)); b.setIndex(o.i); const m = new T.Mesh(b, mat); m.castShadow = true; g.add(m); g.userData.c = cubes; }
      for (const [k, v] of Object.entries(kids)) build(k, v, g);
    };
    build("root", root, flip);
    const k = (SIZE[p.kind] || 1) * (p.baby ? 0.5 : 1); all.scale.setScalar(k); group.updateMatrixWorld(true); const top = new T.Box3().setFromObject(group).max.y, head = parts.head_parts || parts.head, [hx, , hz] = head.userData.r;
    if (p.kind === "wolf") parts.tail.userData.r = [1.45, 0, 0]; // a healthy tame one
    if (kind === "cat") parts.tail2.userData.r = [1.73, 0, 0];
    if (hat) { // on top of the biggest box of the head
      let at = null, most = 0; head.traverse((g) => { for (const c of g.userData.c || []) if (c[3] * c[4] * c[5] > most) { most = c[3] * c[4] * c[5]; at = [g, c]; } });
      const [g, c] = at; [3.6, 2.7, 1.8, 0.9].forEach((w, i) => { const b = new T.Mesh(new T.BoxGeometry(w / 16, 1.3 / 16, w / 16), new T.MeshLambertMaterial({ color: i % 2 ? "#ffd24a" : "#ff4f9a" })); b.position.set((c[0] + c[3] / 2) / 16, (c[1] - 0.6 - i * 1.3) / 16, (c[2] + c[5] / 2) / 16); g.add(b); });
    }
    const legs = ["right_hind_leg", "left_hind_leg", "right_front_leg", "left_front_leg", "left_leg", "right_leg"].filter((n) => parts[n]).map((n) => [parts[n], /right_hind|left_front|left_leg/.test(n) ? 0 : Math.PI]);
    const low = (k * (24 - Math.min(...legs.map(([g]) => 0 + g.position.y * 16)))) / 16, bird = kind === "parrot", turnTo = (g, x, y = 0, z = 0) => g && g.rotation.set(g.userData.r[0] + x, g.userData.r[1] + y, g.userData.r[2] + z);
    return { group, top, reach: Math.max(0.4, k * 0.62 * (kind === "horse" || kind === "donkey" || kind === "llama" ? 1.7 : 1)), ready, tick(t, moving, act) {
      if (act === "sleep") { for (const [g] of legs) turnTo(g, bird ? 0 : -1.45); turnTo(head, 0.3, 0.3); turnTo(parts.tail || parts.tail1, 0, 0.5); all.position.y = (bird ? 0 : -low * 0.78) + Math.sin(t * 1.6) * 0.01; return; }
      for (const [g, o] of legs) turnTo(g, moving ? Math.cos(t * (k < 0.9 ? 14 : 11) + o) * (bird ? 0.5 : 0.75) : 0);
      head.rotation.set(hx + (act === "eat" ? 0.6 + Math.sin(t * 13) * 0.16 : Math.sin(t * 0.9) * 0.05), moving ? 0 : Math.sin(t * 0.6) * 0.45, hz + (p.kind === "wolf" && !moving && t % 9 > 7 ? 0.3 : 0));
      turnTo(parts.tail, 0, Math.sin(t * (p.kind === "wolf" ? 9 : 2)) * 0.35); if (parts.tail1) { turnTo(parts.tail1, 0, Math.sin(t * 1.7) * 0.15); turnTo(parts.tail2, Math.cos(t * 1.7) * 0.3); }
      if (bird) { const f = moving || t % 7 > 6 ? 0.3 + Math.abs(Math.sin(t * 22)) * 1.1 : 0; turnTo(parts.left_wing, 0, 0, -f); turnTo(parts.right_wing, 0, 0, f); }
      all.position.y = bird && moving ? 0.35 + Math.sin(t * 6) * 0.08 : moving ? Math.abs(Math.sin(t * 7)) * 0.03 : 0;
    } };
  };

  /* ---------------------------------------------------------------- the family: every pet on one lawn, with treats, a ball and birthdays */
  window.cultYard = ({ pets, island, box, slab, label, glow, hits, hero, person, calm }) => {
    const group = new T.Group(), W = 3.1, Z0 = -1.1, Z1 = 2, tmp = new T.Vector3(), flat = (c) => new T.MeshLambertMaterial({ color: c }); island.add(group);
    for (let x = -2; x <= 2; x++) for (let z = -1; z <= 1; z++) box(1.5, 0.4, 1.5, slab, x * 1.5, -0.215, z * 1.5 + 0.35, group);
    const spot = (tall) => { for (;;) { const x = (Math.random() * 2 - 1) * W, z = Z0 + Math.random() * (Z1 - Z0); if (Math.hypot(x, z) > 1.1 && (!tall || Math.abs(x) > 1.7)) return [x, z]; } }; // tall ones stay beside the player, not in front
    const made = pets.map((p) => window.cultPet(p, { hat: p.party })), rank = made.map((q, i) => i).sort((a, b) => made[a].top - made[b].top);
    const all = pets.map((p, i) => { const q = made[i], r = rank.indexOf(i) + 1, a = ((r % 2 ? 1 : -1) * r) / (pets.length + 0.2), tag = label(p.name); q.group.position.set(a * W, 0, 1.1 + (i % 2) * 0.5); tag.scale.setScalar(1.35); tag.position.y = q.top + 0.35; q.group.add(tag); group.add(q.group); const me = { ...q, to: spot(q.top > 1.3), wait: 1 + i, act: "", until: 0, hop: -9 }; hits.push({ o: q.group, label: `Pat ${p.name}`, go: () => love(me) }); return me; });
    const ball = box(0.24, 0.24, 0.24, flat("#e23c3c"), 0, 0, 0, group); ball.visible = false; const v = new T.Vector3(); let chase = 0, clock = 0, ripe = null;
    const hearts = [], confetti = [];
    const love = (me) => { me.hop = clock; for (let i = 0; i < 3; i++) { const h = label("♥"); h.material.color.set("#ff5f8f"); h.scale.setScalar(1.1); h.position.copy(me.group.position).add(tmp.set((i - 1) * 0.28, me.top + 0.1 + i * 0.1, 0)); group.add(h); hearts.push([h, clock + i * 0.12]); } };
    const treat = (i) => { const me = all[i]; if (!me) return; if (ripe) group.remove(ripe); ripe = box(0.2, 0.08, 0.2, flat("#b9793a"), 0, 1.6, 0, group); box(0.05, 0.03, 0.05, flat("#4a2c17"), 0.04, 0.05, 0.02, ripe); const [x, z] = spot(); ripe.position.set(x, 1.6, z); me.to = [x, z]; me.wait = 0; me.act = "fetch"; for (const o of all) if (o !== me && o.act === "fetch") o.act = ""; };
    const toss = () => { ball.visible = true; ball.position.set(0.5, 1.5, 0.6); v.set((Math.random() * 2 - 1) * 4, 4, Math.random() * 2 - 0.6); chase = clock + 7; };
    const sweet = pets.some((p) => p.party);
    if (sweet) { const cake = new T.Group(); cake.position.set(1.7, 0, 0.1); group.add(cake); box(0.8, 0.3, 0.8, flat("#8a4b2a"), 0, 0.15, 0, cake); box(0.84, 0.14, 0.84, flat("#fff3f5"), 0, 0.36, 0, cake); for (const [x, z] of [[-0.22, -0.2], [0.2, -0.16], [0, 0.2]]) { box(0.05, 0.22, 0.05, flat("#5fb4ff"), x, 0.54, z, cake); const f = glow("#ffb84d", 0.55, 0.9); f.position.set(x, 0.72, z); cake.add(f); } }
    const party = () => { const c = ["#ff4f9a", "#ffd24a", "#5fd3ff", "#7dff8a", "#b98cff"]; for (let i = 0; i < 90; i++) { const b = box(0.07, 0.07, 0.02, new T.MeshBasicMaterial({ color: c[i % 5] }), (Math.random() - 0.5) * 2, 0.6, (Math.random() - 0.5) * 2, group); b.castShadow = false; confetti.push([b, new T.Vector3((Math.random() - 0.5) * 5, 4 + Math.random() * 4, (Math.random() - 0.5) * 5), clock]); } for (const me of all) love(me); const was = person.pose; if (was !== "cheer") { person.pose = "cheer"; setTimeout(() => (person.pose = was), 4000); } };
    for (const a of document.querySelectorAll("[data-pet]")) {
      const i = Number(a.dataset.pet), p = pets[i]; a.querySelector("[data-treat]").onclick = () => treat(i); a.querySelector("[data-ball]").onclick = toss; const go = a.querySelector("[data-party]"); go.hidden = !p?.party; go.onclick = party;
      const n = new Date(), age = p?.born ? n.getFullYear() - Number(p.born.slice(0, 4)) - (!p.party && p.born.slice(5) > `${String(n.getMonth() + 1).padStart(2, "0")}-${String(n.getDate()).padStart(2, "0")}` ? 1 : 0) : 0, at = a.querySelector("[data-age]");
      if (at) at.textContent = p.party ? `. Turns ${age} today!` : age > 0 ? `, ${age} ${age === 1 ? "year" : "years"} old` : "";
    }
    if (sweet) setTimeout(party, 900);
    window.cultFamily = { treat, toss, party };
    return { group, treat, toss, party, all, step(dt, t, y) {
      clock = t; group.position.y = y;
      if (ripe && ripe.position.y > 0.04) ripe.position.y = Math.max(0.04, ripe.position.y - dt * 3);
      if (ball.visible) { v.y -= 14 * dt; ball.position.addScaledVector(v, dt); ball.rotation.x += v.z * dt * 4; ball.rotation.z -= v.x * dt * 4; if (ball.position.y < 0.12) { ball.position.y = 0.12; v.y = Math.abs(v.y) * 0.62; v.x *= 0.8; v.z *= 0.8; } if (Math.abs(ball.position.x) > W) { v.x *= -0.9; ball.position.x = Math.sign(ball.position.x) * W; } if (ball.position.z < Z0 || ball.position.z > Z1) { v.z *= -0.9; ball.position.z = Math.min(Z1, Math.max(Z0, ball.position.z)); } if (t > chase) ball.visible = false; }
      for (const me of all) {
        const p = me.group.position, hunt = ball.visible && me.act !== "fetch" && me.act !== "eat"; if (hunt) { me.to = [ball.position.x, ball.position.z]; me.wait = 0; if (me.act === "sleep") me.act = ""; }
        const dx = me.to[0] - p.x, dz = me.to[1] - p.z, far = Math.hypot(dx, dz), near = hunt ? me.reach : me.act === "fetch" ? me.reach : 0.1; let moving = false;
        if (me.act === "eat" || me.act === "sleep") { if (t > me.until) { if (me.act === "eat") { if (ripe) group.remove(ripe); ripe = null; love(me); } me.act = ""; me.wait = 1; } }
        else if (me.wait > 0) { me.wait -= dt; if (me.wait <= 0) { if (Math.random() < 0.2 && !calm) { me.act = "sleep"; me.until = t + 5 + Math.random() * 4; } else me.to = spot(me.top > 1.3); } }
        else if (far > near) { const go = Math.min(far, dt * (hunt || me.act === "fetch" ? 2.9 : 1.15)); p.x += (dx / far) * go; p.z += (dz / far) * go; const r = Math.hypot(p.x, p.z); if (r < 0.75) { p.x *= 0.75 / r; p.z *= 0.75 / r; } me.group.rotation.y = Math.atan2(dx, dz); moving = true; }
        else if (me.act === "fetch") { me.act = "eat"; me.until = t + 1.7; }
        else if (hunt) { v.set((Math.random() * 2 - 1) * 3.5, 3.4, Math.random() * 3 - 1.5); me.hop = t; }
        else me.wait = 1.5 + Math.random() * 4;
        if (!moving && me.act !== "sleep") me.group.rotation.y *= 0.94; me.tick(t, moving, me.act); const u = (t - me.hop) / 0.5; p.y = u < 1 ? Math.sin(u * Math.PI) * 0.45 : 0;
      }
      for (let i = hearts.length; i--; ) { const [h, at] = hearts[i], u = (t - at) / 1.3; h.visible = u > 0; h.position.y += dt * 0.7; h.material.opacity = 1 - Math.max(0, u); if (u >= 1) { group.remove(h); h.material.map.dispose(); h.material.dispose(); hearts.splice(i, 1); } }
      for (let i = confetti.length; i--; ) { const [b, w, at] = confetti[i]; w.y -= 9 * dt; w.multiplyScalar(1 - dt * 0.9); b.position.addScaledVector(w, dt); b.rotation.x += dt * 7; b.rotation.y += dt * 5; if (t - at > 4) { group.remove(b); b.geometry.dispose(); b.material.dispose(); confetti.splice(i, 1); } }
    } };
  };
})();

/** Up to three of the player's pets running along the bottom of the launcher. Clicks go to what is under them, unless that is empty. */
import { useEffect, useRef } from "react";
import { reducedMotion } from "@/lib/options/applyPrefs";
import { dayOf, isBirthday } from "@/lib/petCare";
import { petSkins, useFamily, usePets } from "@/stores/pets";
import { useSession } from "@/stores/session";
import { useUi } from "@/stores/ui";

// three.js and the models are the public page's own files, loaded only when there is a pet to draw.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
const win = window as Any;
let scripts: Promise<void> | undefined;
const loadScripts = () =>
  (scripts ??= (async () => {
    for (const src of ["space/three.min.js", "space/pets.js"])
      await new Promise((ok, no) => {
        const s = document.createElement("script");
        Object.assign(s, { src, onload: ok, onerror: no });
        document.head.append(s);
      });
  })());

const PX = 44; // one block
const HIGH = 120;

export function PetRunner() {
  const family = useFamily();
  const on = usePets((s) => s.run && !s.home && s.found !== null);
  const playing = useSession((s) => s.phase === "running");
  const motion = useUi((s) => s.prefs.motion);
  const still = reducedMotion(motion) === "always" || (motion === "system" && matchMedia("(prefers-reduced-motion: reduce)").matches);
  const today = dayOf();
  const who = JSON.stringify(family.slice(0, 3).map(({ kind, look, mark, collar, baby, name, born }) => ({ kind, look, mark, collar, baby, name, hat: isBirthday(born, today) })));
  const canvas = useRef<HTMLCanvasElement>(null);
  const show = on && !playing && !still && who !== "[]";

  useEffect(() => {
    if (!show) return;
    let gone = false, stop = () => {};
    void (async () => {
      win.CULT_PET_SKINS = await petSkins();
      await loadScripts();
      if (!gone && canvas.current) stop = run(canvas.current, JSON.parse(who));
    })().catch(() => {});
    return () => {
      gone = true;
      stop();
    };
  }, [show, who]);

  return show ? <canvas ref={canvas} aria-hidden className="pointer-events-none fixed inset-x-0 bottom-0 z-30 h-[120px] w-full" /> : null;
}

function run(canvas: HTMLCanvasElement, list: Any[]): () => void {
  const T = win.THREE;
  const gl = new T.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: "low-power" });
  gl.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  const scene = new T.Scene(), cam = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 40), sun = new T.DirectionalLight("#fff", 1.9);
  scene.add(new T.HemisphereLight("#ffffff", "#59606e", 2));
  sun.position.set(2, 6, 7);
  scene.add(sun);
  cam.position.set(0, 1.9, 12);
  let half = 1;
  const size = () => {
    half = innerWidth / PX / 2;
    gl.setSize(innerWidth, HIGH, false);
    Object.assign(cam, { left: -half, right: half, top: HIGH / PX - 0.3, bottom: -0.3 });
    cam.position.y = 0.9;
    cam.lookAt(0, 0, 0);
    cam.updateProjectionMatrix();
  };
  size();
  addEventListener("resize", size);
  const heart = () => {
    const c = document.createElement("canvas");
    c.width = c.height = 32;
    const g = c.getContext("2d")!;
    g.fillStyle = "#ff5f8f";
    g.font = "30px sans-serif";
    g.fillText("♥", 3, 27);
    return new T.Sprite(new T.SpriteMaterial({ map: new T.CanvasTexture(c), transparent: true }));
  };
  const pets = list.map((p, i) => {
    const q = win.cultPet(p, { hat: p.hat }), k = Math.min(1, 1.5 / q.top);
    q.group.scale.setScalar(k);
    q.group.position.set((Math.random() * 2 - 1) * half, 0, -i * 1.5);
    scene.add(q.group);
    return { q, high: q.top * k, to: null as number | null, wait: i * 2, act: "", fast: false, hop: -9, turn: 0 };
  });
  const hearts: [Any, number][] = [];
  let t = 0, last = performance.now(), frame = 0;
  // A click on a pet pats it, but never takes the click away from a control.
  const pat = (e: PointerEvent) => {
    if ((e.target as Element).closest?.("button,a,input,textarea,select,iframe,[role],[contenteditable]")) return;
    const x = (e.clientX - innerWidth / 2) / PX, y = (innerHeight - e.clientY) / PX - 0.3;
    const m = pets.find((p) => Math.abs(p.q.group.position.x - x) < 0.7 && y < p.high + 0.2);
    if (!m) return;
    Object.assign(m, { hop: t, act: "", wait: 1.2, to: null });
    const h = heart();
    h.position.set(m.q.group.position.x, m.high + 0.25, 3);
    h.scale.setScalar(0.42);
    scene.add(h);
    hearts.push([h, t]);
  };
  addEventListener("pointerdown", pat);
  const draw = (now: number) => {
    frame = requestAnimationFrame(draw);
    if (now - last < 32) return; // 30 pictures a second are plenty
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    t += dt;
    for (const m of pets) {
      const g = m.q.group;
      let moving = false;
      if (m.to === null) {
        m.wait -= dt;
        if (m.wait <= 0) {
          const r = Math.random();
          if (r < 0.18 && !m.act) Object.assign(m, { act: "sleep", wait: 8 + Math.random() * 10 });
          else {
            // sometimes a friend is chased
            const friend = r > 0.75 ? pets.find((p) => p !== m) : undefined;
            Object.assign(m, { act: "", to: friend ? friend.q.group.position.x : (Math.random() * 2 - 1) * (half - 1), fast: !!friend || Math.random() < 0.4 });
          }
        }
      } else {
        const dx = m.to - g.position.x, step = dt * (m.fast ? 4.2 : 1.5);
        moving = Math.abs(dx) > step;
        if (moving) g.position.x += Math.sign(dx) * step;
        else Object.assign(m, { to: null, wait: 2 + Math.random() * 6 });
        m.turn = (Math.sign(dx) * Math.PI) / 2;
      }
      const face = moving ? m.turn : m.act ? 1.2 : 0.35;
      g.rotation.y += (face - g.rotation.y) * Math.min(1, dt * 9);
      m.q.tick(t, moving, m.act);
      const u = (t - m.hop) / 0.5;
      g.position.y = u < 1 ? Math.sin(u * Math.PI) * 0.45 : 0;
    }
    for (let i = hearts.length; i--; ) {
      const [h, at] = hearts[i], u = (t - at) / 1.2;
      h.position.y += dt * 0.5;
      h.material.opacity = 1 - u;
      if (u >= 1) {
        scene.remove(h);
        h.material.map.dispose();
        h.material.dispose();
        hearts.splice(i, 1);
      }
    }
    gl.render(scene, cam);
  };
  frame = requestAnimationFrame(draw); // the browser pauses this while the window is hidden
  return () => {
    cancelAnimationFrame(frame);
    removeEventListener("resize", size);
    removeEventListener("pointerdown", pat);
    scene.traverse((o: Any) => {
      o.geometry?.dispose();
      o.material?.map?.dispose();
      o.material?.dispose();
    });
    gl.dispose();
  };
}

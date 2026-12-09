/**
 * A real Minecraft player head: a CSS 3D cube whose six faces are cut from a
 * 64×64 skin, with the hat/overlay layer as a slightly larger cube around it.
 *
 * Motion works like an Arduino sketch: `intro` is setup() (played once: the
 * head fades in while turning to face you, the hat layer assembles, a soft
 * settle, then `onIntroEnd`), and `loop` is loop() (slow breathing, blinks,
 * an occasional glance, and with `follow` the head eases toward the cursor).
 * Reduced motion (OS or the launcher's Motion setting) keeps it still.
 */
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react";
import { cn } from "@/lib/cn";
import { closedEyesSkin, DEFAULT_SKIN, loadSkinImage, normalizeSkin, renderSkin } from "@/lib/skin";
import { useStill } from "./useStill";

export type HeadPhase = "intro" | "loop" | "static";

type FaceDef = { key: string; u: number; v: number; rot: string; light: number };

/**
 * Face placement. The player's right side faces the viewer's left (-X), so
 * the "right" texture sits on rotateY(-90deg); each strip edge then meets its
 * neighbour the way the skin unwraps (right → front → left → back).
 */
const FACES: FaceDef[] = [
  { key: "front", u: 8, v: 8, rot: "", light: 1 },
  { key: "right", u: 0, v: 8, rot: "rotateY(-90deg)", light: 0.84 },
  { key: "left", u: 16, v: 8, rot: "rotateY(90deg)", light: 0.74 },
  { key: "back", u: 24, v: 8, rot: "rotateY(180deg)", light: 0.64 },
  { key: "top", u: 8, v: 0, rot: "rotateX(90deg)", light: 1.1 },
  { key: "bottom", u: 16, v: 0, rot: "rotateX(-90deg)", light: 0.52 },
];

/** Order the hat layer assembles in during the intro. */
const ASSEMBLE = ["top", "front", "right", "left", "back", "bottom"];

const INTRO = 2.6; // seconds
const CAMERA_PITCH = -13; // look down on the head a little so the top reads

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const easeOut = (t: number) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
const easeInOut = (t: number) => {
  const x = clamp(t, 0, 1);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
};
const span = (t: number, from: number, dur: number) => clamp((t - from) / dur, 0, 1);
const rand = (a: number, b: number) => a + Math.random() * (b - a);

function faceStyle(url: string, f: FaceDef, side: number, extra = 0): CSSProperties {
  const k = side / 8;
  return {
    position: "absolute",
    left: 0,
    top: 0,
    width: side,
    height: side,
    backgroundImage: `url("${url}")`,
    backgroundSize: `${64 * k}px auto`,
    backgroundPosition: `${-f.u * k}px ${-f.v * k}px`,
    backgroundRepeat: "no-repeat",
    imageRendering: "pixelated",
    backfaceVisibility: "hidden",
    filter: f.light === 1 ? undefined : `brightness(${f.light})`,
    transform: `${f.rot} translateZ(${side / 2 + extra}px)`,
  };
}

type Loaded = { url: string; blink: string | null };

const remote = (url: string) => /^https?:/.test(url);

export function McHead({
  skin,
  size = 128,
  phase = "loop",
  follow = false,
  drag = false,
  angle = -20,
  shadow = true,
  className,
  onIntroEnd,
}: {
  /** 64×64 (or legacy 64×32) skin image URL, e.g. `skinUrl(spec)`. */
  skin: string;
  /** Edge of the head cube in px (8 skin pixels). The element is 1.6× this. */
  size?: number;
  phase?: HeadPhase;
  /** Ease toward the cursor (±25° yaw, ±12° pitch). */
  follow?: boolean;
  /** Drag to turn the head (editor preview). */
  drag?: boolean;
  /** Resting yaw in degrees; a little off-centre shows the head is a cube. */
  angle?: number;
  shadow?: boolean;
  className?: string;
  onIntroEnd?: () => void;
}) {
  const still = useStill();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const rig = useRef<HTMLDivElement>(null);
  const shade = useRef<HTMLDivElement>(null);
  const front = useRef<HTMLDivElement>(null);
  const hat = useRef<(HTMLDivElement | null)[]>([]);
  // Live settings the animation reads without restarting.
  const cfg = useRef({ follow, angle, onIntroEnd, url: "", blink: null as string | null });
  useLayoutEffect(() => {
    cfg.current = { follow, angle, onIntroEnd, url: loaded?.url ?? "", blink: loaded?.blink ?? null };
  });
  // Pose and input survive phase changes, so intro → loop never jumps.
  const pose = useRef({ yaw: angle, pitch: 0, dragYaw: 0, dragPitch: 0, dragging: false, lastDrag: -Infinity, px: 0, py: 0, lastPointer: -Infinity, introDone: false, introEndedAt: -Infinity });

  // Load the skin (with pixel access when allowed), normalise remote skins the
  // way Minecraft does, and derive the blink frame. The previous skin stays up
  // until the new one is ready, so edits never flash.
  useEffect(() => {
    let live = true;
    loadSkinImage(skin)
      .then((img) => live && setLoaded({ url: (remote(skin) && normalizeSkin(img)) || skin, blink: closedEyesSkin(img) }))
      .catch(() => live && setLoaded({ url: renderSkin(DEFAULT_SKIN), blink: null }));
    return () => {
      live = false;
    };
  }, [skin]);

  const ready = loaded !== null;

  useEffect(() => {
    if (!follow) return;
    const onMove = (e: PointerEvent) => {
      pose.current.px = e.clientX;
      pose.current.py = e.clientY;
      pose.current.lastPointer = performance.now();
    };
    const onLeave = (e: MouseEvent) => {
      if (!e.relatedTarget) pose.current.lastPointer = -Infinity;
    };
    window.addEventListener("pointermove", onMove);
    document.addEventListener("mouseout", onLeave);
    return () => {
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("mouseout", onLeave);
    };
  }, [follow]);

  useEffect(() => {
    if (!ready) return;
    const p = pose.current;
    const motionless = still || phase === "static";
    if (phase !== "intro") p.introDone = false;
    const playIntro = phase === "intro" && !motionless && !p.introDone;
    if (phase === "intro" && motionless && !p.introDone) {
      p.introDone = true;
      cfg.current.onIntroEnd?.();
    }

    const t0 = performance.now();
    let last = t0;
    let introOver = !playIntro;
    let loopStart = playIntro ? t0 + INTRO * 1000 : t0;
    // A friendly first blink right after the intro, even if the parent switches to "loop" on onIntroEnd.
    let nextBlink = playIntro ? loopStart + 350 : t0 - p.introEndedAt < 1000 ? p.introEndedAt + 350 : t0 + rand(2500, 5000);
    let blinkUntil = 0;
    let doubleAt = 0;
    let closed = false;
    let nextGlance = loopStart + rand(6000, 10000);
    let glance: { yaw: number; pitch: number; until: number } | null = null;
    let hatSettled = false;
    let raf = 0;
    let written = "";

    const setHat = (introT: number | null) => {
      const side = size * 1.125;
      FACES.forEach((f, i) => {
        const el = hat.current[i];
        if (!el) return;
        if (introT === null) {
          el.style.transform = `${f.rot} translateZ(${side / 2}px)`;
          el.style.opacity = "1";
          return;
        }
        const k = easeOut(span(introT, 0.5 + ASSEMBLE.indexOf(f.key) * 0.13, 0.75));
        el.style.transform = `${f.rot} translateZ(${side / 2 + (1 - k) * size * 0.55}px)`;
        el.style.opacity = String(k);
      });
    };

    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const c = cfg.current;
      let yaw = c.angle + p.dragYaw;
      let pitch = p.dragPitch;
      let lift = 0;
      let scale = 1;
      let opacity = 1;

      if (!introOver) {
        // setup(): fade in while making one smooth turn to face you, hat layer
        // assembles around it, then a soft nod settles the head in place.
        const t = (now - t0) / 1000;
        const turn = easeInOut(span(t, 0, 1.9));
        yaw = c.angle - 150 * (1 - turn);
        const settle = span(t, 1.75, 0.85);
        pitch = 14 * (1 - easeOut(span(t, 0, 1.8))) - 4 * Math.sin(Math.PI * settle);
        lift = size * 0.14 * (1 - easeOut(span(t, 0, 1.6)));
        scale = 0.9 + 0.1 * easeOut(span(t, 0, 1.4));
        opacity = easeOut(span(t, 0, 0.6));
        setHat(t);
        p.yaw = yaw;
        p.pitch = pitch;
        if (t >= INTRO) {
          introOver = true;
          loopStart = now;
          p.introDone = true;
          p.introEndedAt = now;
          setHat(null);
          hatSettled = true;
          c.onIntroEnd?.();
        }
      } else if (motionless) {
        p.yaw = yaw;
        p.pitch = pitch;
      } else {
        // loop(): breathe, blink, glance, follow.
        if (!hatSettled) {
          setHat(null);
          hatSettled = true;
        }
        const t = (now - loopStart) / 1000;
        scale = 1 + 0.012 * Math.sin((2 * Math.PI * t) / 5.2);
        const pointing = c.follow && now - p.lastPointer < 4000;
        const handling = p.dragging || now - p.lastDrag < 2500;
        let ty = 0, tp = 0;
        if (pointing && !handling) {
          const r = root.current?.getBoundingClientRect();
          if (r) {
            const nx = clamp((p.px - (r.left + r.width / 2)) / (window.innerWidth / 2), -1, 1);
            const ny = clamp((p.py - (r.top + r.height / 2)) / (window.innerHeight / 2), -1, 1);
            ty = nx * 25;
            tp = -ny * 12;
          }
          glance = null;
          nextGlance = now + rand(6000, 10000);
        } else if (!handling) {
          if (!glance && now >= nextGlance) {
            const dir = Math.random() < 0.5 ? -1 : 1;
            glance = { yaw: dir * rand(14, 22), pitch: rand(-5, 4), until: now + rand(1600, 2300) };
          }
          if (glance) {
            ty = glance.yaw;
            tp = glance.pitch;
            if (now >= glance.until) {
              glance = null;
              nextGlance = now + rand(6000, 10000);
            }
          }
        }
        const ease = 1 - Math.exp(-dt * (p.dragging ? 14 : 3));
        p.yaw += (yaw + ty - p.yaw) * ease;
        p.pitch += (pitch + tp - p.pitch) * ease;
        yaw = p.yaw;
        pitch = p.pitch;

        if (now >= nextBlink && !closed) {
          closed = true;
          blinkUntil = now + 130;
          if (!doubleAt && Math.random() < 0.18) doubleAt = now + 300;
        }
        if (closed && now >= blinkUntil) {
          closed = false;
          if (doubleAt) {
            nextBlink = doubleAt;
            doubleAt = 0;
          } else nextBlink = now + rand(3500, 7000);
        }
      }

      const el = rig.current;
      if (el) {
        const tf = `translateY(${lift.toFixed(2)}px) rotateX(${(CAMERA_PITCH + pitch).toFixed(3)}deg) rotateY(${yaw.toFixed(3)}deg) scale(${scale.toFixed(4)})`;
        const key = tf + opacity;
        if (key !== written) {
          written = key;
          el.style.transform = tf;
          el.style.opacity = String(opacity);
          if (shade.current) {
            shade.current.style.opacity = String(opacity * (0.9 - (scale - 1) * 6));
            shade.current.style.transform = `translateX(-50%) scale(${(1 - (scale - 1) * 1.5).toFixed(4)})`;
          }
        }
      }
      const fr = front.current;
      if (fr && c.url) {
        const want = `url("${closed && c.blink ? c.blink : c.url}")`;
        if (fr.style.backgroundImage !== want) fr.style.backgroundImage = want;
      }
      raf = requestAnimationFrame(frame);
    };

    if (!playIntro) setHat(null);
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [ready, phase, still, size]);

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!drag || e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    pose.current.dragging = true;
  };
  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const p = pose.current;
    if (!p.dragging) return;
    p.dragYaw += e.movementX * 0.6;
    p.dragPitch = clamp(p.dragPitch - e.movementY * 0.4, -35, 35);
  };
  const endDrag = () => {
    pose.current.dragging = false;
    pose.current.lastDrag = performance.now();
  };

  const url = loaded?.url;
  const box = size * 1.6;
  const hatSide = size * 1.125;
  return (
    <div
      ref={root}
      className={cn("relative shrink-0 select-none", drag && "cursor-grab touch-none active:cursor-grabbing", className)}
      style={{ width: box, height: box, perspective: size * 7 }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      aria-hidden
    >
      {shadow && (
        <div
          ref={shade}
          className="pointer-events-none absolute left-1/2 rounded-[50%]"
          style={{
            top: box / 2 + size * 0.68,
            width: size * 1.05,
            height: size * 0.2,
            transform: "translateX(-50%)",
            background: "radial-gradient(closest-side, rgb(0 0 0 / 0.75), transparent)",
            filter: `blur(${Math.max(2, size * 0.04)}px)`,
            opacity: 0,
          }}
        />
      )}
      {url && (
        <div
          ref={rig}
          className="absolute"
          style={{
            left: (box - size) / 2,
            top: (box - size) / 2,
            width: size,
            height: size,
            transformStyle: "preserve-3d",
            transformOrigin: `50% 50%`,
            opacity: 0,
          }}
        >
          {FACES.map((f) => (
            <div key={f.key} ref={f.key === "front" ? front : undefined} style={faceStyle(url, f, size)} />
          ))}
          <div className="absolute" style={{ left: (size - hatSide) / 2, top: (size - hatSide) / 2, width: hatSide, height: hatSide, transformStyle: "preserve-3d" }}>
            {FACES.map((f, i) => (
              <div
                key={f.key}
                ref={(el) => {
                  hat.current[i] = el;
                }}
                style={{ ...faceStyle(url, { ...f, u: f.u + 32 }, hatSide), opacity: 0 }}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/** Flat front face (base + hat layer) for avatars and lists. */
export function HeadFace({ skin, size = 32, className, title }: { skin: string; size?: number; className?: string; title?: string }) {
  // Remote skins are normalised (legacy hat fix) once their pixels are readable.
  const [fixed, setFixed] = useState<{ src: string; url: string } | null>(null);
  useEffect(() => {
    if (!remote(skin)) return;
    let live = true;
    loadSkinImage(skin)
      .then((img) => {
        const url = normalizeSkin(img);
        if (live && url) setFixed({ src: skin, url });
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [skin]);
  const url = fixed?.src === skin ? fixed.url : skin;
  const k = size / 8;
  const layer = (u: number): CSSProperties => ({
    position: "absolute",
    inset: 0,
    backgroundImage: `url("${url}")`,
    backgroundSize: `${64 * k}px auto`,
    backgroundPosition: `${-u * k}px ${-8 * k}px`,
    backgroundRepeat: "no-repeat",
    imageRendering: "pixelated",
  });
  return (
    <span role={title ? "img" : undefined} aria-label={title} title={title} className={cn("relative inline-block shrink-0 overflow-hidden rounded-[18%] bg-ink-3", className)} style={{ width: size, height: size }}>
      <span style={layer(8)} />
      <span style={layer(40)} />
    </span>
  );
}

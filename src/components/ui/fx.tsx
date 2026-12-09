/**
 * Motion and light effects (spotlight, tilt, aurora, particles, count-up,
 * shiny/gradient text, magnetic hover). Written for Gen3 in the spirit of
 * reactbits.dev-style UI; every effect respects the Motion setting through
 * MotionConfig / prefers-reduced-motion.
 */
import { useEffect, useRef, useState, type HTMLAttributes, type ReactNode } from "react";
import { animate, motion, useMotionValue, useReducedMotion, useSpring, useTransform } from "motion/react";
import { cn } from "@/lib/cn";

/* ---------------------------------------------------------------- count up */

/** Number that eases to its new value instead of jumping. */
export function CountUp({ value, className, format = (n) => Math.round(n).toLocaleString(), duration = 0.9 }: { value: number; className?: string; format?: (n: number) => string; duration?: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const from = useRef(0);
  const reduce = useReducedMotion();
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (reduce) {
      el.textContent = format(value);
      from.current = value;
      return;
    }
    const ctl = animate(from.current, value, {
      duration,
      ease: [0.2, 0.9, 0.1, 1],
      onUpdate: (v) => {
        el.textContent = format(v);
      },
    });
    from.current = value;
    return () => ctl.stop();
  }, [value, duration, format, reduce]);
  return (
    <span ref={ref} className={className}>
      {format(value)}
    </span>
  );
}

/* --------------------------------------------------------------- spotlight */

/** Card whose border and surface light up under the cursor. */
export function SpotlightCard({ className, children, color = "var(--a)", ...rest }: HTMLAttributes<HTMLDivElement> & { color?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  return (
    <div
      ref={ref}
      onPointerMove={(e) => {
        const r = ref.current?.getBoundingClientRect();
        if (!r) return;
        ref.current!.style.setProperty("--mx", `${e.clientX - r.left}px`);
        ref.current!.style.setProperty("--my", `${e.clientY - r.top}px`);
      }}
      className={cn(
        "group/spot relative overflow-hidden rounded-2xl border border-line bg-ink-1 transition-colors hover:border-line-2",
        "before:pointer-events-none before:absolute before:inset-0 before:opacity-0 before:transition-opacity before:duration-300 hover:before:opacity-100",
        "before:bg-[radial-gradient(380px_circle_at_var(--mx)_var(--my),color-mix(in_oklab,var(--spot)_14%,transparent),transparent_60%)]",
        className,
      )}
      style={{ ["--spot" as string]: color }}
      {...rest}
    >
      {children}
    </div>
  );
}

/* -------------------------------------------------------------------- tilt */

/** 3D tilt towards the cursor, with a moving sheen. */
export function TiltCard({ children, className, max = 8 }: { children: ReactNode; className?: string; max?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const x = useMotionValue(0.5);
  const y = useMotionValue(0.5);
  const rx = useSpring(useTransform(y, [0, 1], [max, -max]), { stiffness: 200, damping: 20 });
  const ry = useSpring(useTransform(x, [0, 1], [-max, max]), { stiffness: 200, damping: 20 });
  const sheen = useTransform([x, y] as never, ([a, b]: number[]) => `radial-gradient(500px circle at ${a * 100}% ${b * 100}%, rgb(255 255 255 / 0.10), transparent 55%)`);
  return (
    <div style={{ perspective: 900 }} className={className}>
      <motion.div
        ref={ref}
        onPointerMove={(e) => {
          if (reduce) return;
          const r = ref.current?.getBoundingClientRect();
          if (!r) return;
          x.set((e.clientX - r.left) / r.width);
          y.set((e.clientY - r.top) / r.height);
        }}
        onPointerLeave={() => {
          x.set(0.5);
          y.set(0.5);
        }}
        style={{ rotateX: rx, rotateY: ry, transformStyle: "preserve-3d" }}
        className="relative h-full"
      >
        {children}
        <motion.div className="pointer-events-none absolute inset-0 rounded-[inherit]" style={{ background: sheen }} />
      </motion.div>
    </div>
  );
}

/* ------------------------------------------------------------------ aurora */

/** Slow drifting colour fields: an ambient background for hero areas. */
export function Aurora({ hues = [18, 270, 190], className, intensity = 0.5 }: { hues?: number[]; className?: string; intensity?: number }) {
  const reduce = useReducedMotion();
  return (
    <div className={cn("pointer-events-none absolute inset-0 overflow-hidden", className)} aria-hidden>
      {hues.map((h, i) => (
        <motion.div
          key={i}
          className="absolute size-[60%] rounded-full blur-[80px]"
          style={{ background: `hsl(${h} 90% 55% / ${intensity})`, left: `${10 + i * 28}%`, top: `${i % 2 ? 30 : -10}%` }}
          animate={reduce ? undefined : { x: [0, 60 - i * 30, -40, 0], y: [0, 30, -20 + i * 10, 0], scale: [1, 1.15, 0.95, 1] }}
          transition={{ duration: 18 + i * 5, repeat: Infinity, ease: "easeInOut" }}
        />
      ))}
    </div>
  );
}

/* --------------------------------------------------------------- particles */

/** Floating embers drawn on a canvas; pauses when hidden and with reduced motion. */
export function Embers({ className, count = 42, color = "255,107,44" }: { className?: string; count?: number; color?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const reduce = useReducedMotion();
  useEffect(() => {
    const c = ref.current;
    if (!c || reduce) return;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    let w = 0;
    let h = 0;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const resize = () => {
      w = c.clientWidth;
      h = c.clientHeight;
      c.width = w * dpr;
      c.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(c);
    const ps = Array.from({ length: count }, () => ({ x: Math.random(), y: Math.random(), r: 0.6 + Math.random() * 1.8, s: 0.15 + Math.random() * 0.5, d: Math.random() * Math.PI * 2, a: 0.2 + Math.random() * 0.6 }));
    let raf = 0;
    let last = performance.now();
    const step = (t: number) => {
      const dt = Math.min(50, t - last) / 1000;
      last = t;
      ctx.clearRect(0, 0, w, h);
      for (const p of ps) {
        p.y -= (p.s * dt * 40) / h;
        p.d += dt * 0.8;
        p.x += (Math.sin(p.d) * dt * 8) / w;
        if (p.y < -0.05) {
          p.y = 1.05;
          p.x = Math.random();
        }
        const flicker = p.a * (0.7 + 0.3 * Math.sin(p.d * 3));
        ctx.beginPath();
        ctx.fillStyle = `rgba(${color},${flicker})`;
        ctx.shadowColor = `rgba(${color},0.9)`;
        ctx.shadowBlur = 8;
        ctx.arc(p.x * w, p.y * h, p.r, 0, Math.PI * 2);
        ctx.fill();
      }
      raf = document.hidden ? window.setTimeout(() => requestAnimationFrame(step), 500) : requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(raf);
      ro.disconnect();
    };
  }, [count, color, reduce]);
  return <canvas ref={ref} className={cn("pointer-events-none absolute inset-0 size-full", className)} aria-hidden />;
}

/* -------------------------------------------------------------------- text */

/** Text with a light sweep across it. */
export function ShinyText({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span
      className={cn("animate-[shine_3.2s_linear_infinite] bg-clip-text text-transparent motion-reduce:animate-none", className)}
      style={{ backgroundImage: "linear-gradient(110deg, var(--color-fg-2) 35%, #fff 50%, var(--color-fg-2) 65%)", backgroundSize: "250% 100%" }}
    >
      {children}
    </span>
  );
}

/** Gradient-filled text (accent → second colour). */
export function GradientText({ children, className, from = "var(--a)", to = "#ff5cd1" }: { children: ReactNode; className?: string; from?: string; to?: string }) {
  return (
    <span className={cn("bg-clip-text text-transparent", className)} style={{ backgroundImage: `linear-gradient(90deg, ${from}, ${to})` }}>
      {children}
    </span>
  );
}

/** Words fade and un-blur in one after another. */
export function BlurIn({ text, className, delay = 0 }: { text: string; className?: string; delay?: number }) {
  return (
    <span className={className} aria-label={text}>
      {text.split(" ").map((w, i) => (
        <motion.span
          key={i}
          aria-hidden
          className="inline-block whitespace-pre"
          initial={{ opacity: 0, filter: "blur(8px)", y: 6 }}
          animate={{ opacity: 1, filter: "blur(0px)", y: 0 }}
          transition={{ delay: delay + i * 0.06, duration: 0.45, ease: [0.2, 0.9, 0.1, 1] }}
        >
          {w}{" "}
        </motion.span>
      ))}
    </span>
  );
}

/* ---------------------------------------------------------------- magnetic */

/** Pulls its child slightly towards the cursor. */
export function Magnetic({ children, strength = 0.25, className }: { children: ReactNode; strength?: number; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const x = useSpring(0, { stiffness: 260, damping: 18 });
  const y = useSpring(0, { stiffness: 260, damping: 18 });
  return (
    <motion.span
      ref={ref}
      className={cn("inline-flex", className)}
      style={{ x, y }}
      onPointerMove={(e) => {
        const r = ref.current?.getBoundingClientRect();
        if (!r) return;
        x.set((e.clientX - (r.left + r.width / 2)) * strength);
        y.set((e.clientY - (r.top + r.height / 2)) * strength);
      }}
      onPointerLeave={() => {
        x.set(0);
        y.set(0);
      }}
    >
      {children}
    </motion.span>
  );
}

/* ----------------------------------------------------------------- marquee */

/** Endless horizontal scroll of its children (pauses on hover). */
export function Marquee({ children, className, speed = 40 }: { children: ReactNode; className?: string; speed?: number }) {
  return (
    <div className={cn("group/mq relative flex overflow-hidden [mask-image:linear-gradient(90deg,transparent,black_8%,black_92%,transparent)]", className)}>
      {[0, 1].map((i) => (
        <div key={i} aria-hidden={i === 1} className="flex shrink-0 animate-[marquee_var(--mq)_linear_infinite] gap-3 pr-3 group-hover/mq:[animation-play-state:paused] motion-reduce:animate-none" style={{ ["--mq" as string]: `${speed}s` }}>
          {children}
        </div>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------- typing */

/** Cycles through phrases with a typewriter effect. */
export function Typewriter({ phrases, className }: { phrases: string[]; className?: string }) {
  const [i, setI] = useState(0);
  const [n, setN] = useState(0);
  const [del, setDel] = useState(false);
  const reduce = useReducedMotion();
  useEffect(() => {
    if (reduce) return;
    const full = phrases[i % phrases.length] ?? "";
    const t = window.setTimeout(
      () => {
        if (!del && n < full.length) setN(n + 1);
        else if (!del) setDel(true);
        else if (n > 0) setN(n - 1);
        else {
          setDel(false);
          setI(i + 1);
        }
      },
      !del && n === full.length ? 1800 : del ? 28 : 55,
    );
    return () => window.clearTimeout(t);
  }, [i, n, del, phrases, reduce]);
  const full = phrases[i % phrases.length] ?? "";
  return (
    <span className={className}>
      {reduce ? phrases[0] : full.slice(0, n)}
      <span className="ml-0.5 inline-block w-[2px] animate-breathe bg-accent align-middle" style={{ height: "1em" }} />
    </span>
  );
}

/**
 * Minecraft player skins for the space head.
 *
 * A `SkinSpec` is either a head designed in the launcher ("custom", drawn
 * here onto a real 64×64 skin in the standard layout), a Java username
 * (fetched from mc-heads.net) or an uploaded PNG skin file. Everything that
 * shows a head takes the 64×64 image from `skinUrl(spec)`.
 *
 * Layout used (x, y of each 8×8 head face; the hat/overlay layer is at x+32):
 * top (8,0) · bottom (16,0) · right (0,8) · front (8,8) · left (16,8) · back (24,8).
 */
import { rng } from "./rng";

export type HairStyle = "short" | "long" | "fringe" | "bald" | "spiky";
export type EyeStyle = "normal" | "wide" | "sleepy" | "visor";
export type Mouth = "smile" | "flat" | "open" | "none";
export type Accessory = "none" | "glasses" | "headband" | "crown" | "horns" | "halo";
export type SkinTexture = "clean" | "shaded" | "noise";

export type CustomSkin = {
  kind: "custom";
  skin: string;
  hair: string;
  hairStyle: HairStyle;
  eyes: string;
  eyeStyle: EyeStyle;
  mouth: Mouth;
  beard: string | null;
  accessory: Accessory;
  accessoryColor: string;
  shirt: string;
  texture: SkinTexture;
};

export type SkinSpec = CustomSkin | { kind: "username"; username: string } | { kind: "file"; dataUrl: string };

export const HAIR_STYLES: HairStyle[] = ["short", "long", "fringe", "spiky", "bald"];
export const EYE_STYLES: EyeStyle[] = ["normal", "wide", "sleepy", "visor"];
export const MOUTHS: Mouth[] = ["smile", "flat", "open", "none"];
export const ACCESSORIES: Accessory[] = ["none", "glasses", "headband", "crown", "horns", "halo"];
export const TEXTURES: SkinTexture[] = ["clean", "shaded", "noise"];

/** Skin tones from light to deep, plus a few non-human ones (metal, frost, dusk). */
export const SKIN_TONES = ["#f6d7bd", "#ecc19c", "#d9a37c", "#c18762", "#a16a48", "#7d4f34", "#5a3825", "#3d261a", "#9aa3ad", "#dfe8f0", "#7a5c9e", "#7fae6e"];
export const HAIR_COLORS = ["#f1e3b0", "#e0b24a", "#d0702b", "#9b3b22", "#6b4024", "#3b2513", "#1d1410", "#0d0d10", "#8a8a8a", "#eaf6ff", "#3b6fd8", "#c04fd0"];
export const EYE_COLORS = ["#4a3f9f", "#3e6ad8", "#6fc7ff", "#3f8a4a", "#7fbf3f", "#7a4b23", "#2b1a10", "#9a9aa8", "#ff5cd1", "#ff6b2c", "#42e8ff", "#f4c542"];
export const CLOTH_COLORS = ["#2fa3a6", "#5f8f3a", "#3a6fa8", "#7a2e3a", "#5a3a28", "#3d4450", "#ff8c42", "#ff6b2c", "#46b6ff", "#ff5cd1", "#ffc53d", "#e9e2d0", "#16161a"];

export const DEFAULT_SKIN: CustomSkin = {
  kind: "custom",
  skin: "#c18762",
  hair: "#3b2513",
  hairStyle: "short",
  eyes: "#4a3f9f",
  eyeStyle: "normal",
  mouth: "smile",
  beard: null,
  accessory: "none",
  accessoryColor: "#ff6b2c",
  shirt: "#2fa3a6",
  texture: "shaded",
};

export const SKIN_PRESETS: { id: string; name: string; spec: CustomSkin }[] = [
  { id: "wanderer", name: "Wanderer", spec: DEFAULT_SKIN },
  {
    id: "ranger",
    name: "Ranger",
    spec: { kind: "custom", skin: "#f1c9a5", hair: "#d0702b", hairStyle: "long", eyes: "#3f8a4a", eyeStyle: "normal", mouth: "smile", beard: null, accessory: "none", accessoryColor: "#5f8f3a", shirt: "#5f8f3a", texture: "shaded" },
  },
  {
    id: "unit7",
    name: "Unit-7",
    spec: { kind: "custom", skin: "#9aa3ad", hair: "#5b636d", hairStyle: "bald", eyes: "#42e8ff", eyeStyle: "visor", mouth: "flat", beard: null, accessory: "none", accessoryColor: "#42e8ff", shirt: "#3d4450", texture: "noise" },
  },
  {
    id: "forgesmith",
    name: "Forgesmith",
    spec: { kind: "custom", skin: "#8d5a3b", hair: "#1d1410", hairStyle: "short", eyes: "#2b1a10", eyeStyle: "normal", mouth: "flat", beard: "#2a1a12", accessory: "headband", accessoryColor: "#ff6b2c", shirt: "#5a3a28", texture: "noise" },
  },
  {
    id: "frostborn",
    name: "Frostborn",
    spec: { kind: "custom", skin: "#dfe8f0", hair: "#eaf6ff", hairStyle: "fringe", eyes: "#6fc7ff", eyeStyle: "normal", mouth: "smile", beard: null, accessory: "crown", accessoryColor: "#9fe3ff", shirt: "#3a6fa8", texture: "shaded" },
  },
  {
    id: "duskling",
    name: "Duskling",
    spec: { kind: "custom", skin: "#7a5c9e", hair: "#1b1030", hairStyle: "spiky", eyes: "#ff5cd1", eyeStyle: "wide", mouth: "open", beard: null, accessory: "horns", accessoryColor: "#e9e2d0", shirt: "#2b1d40", texture: "noise" },
  },
  {
    id: "sunny",
    name: "Sunny",
    spec: { kind: "custom", skin: "#ffd9b8", hair: "#f2c84b", hairStyle: "fringe", eyes: "#3e6ad8", eyeStyle: "wide", mouth: "smile", beard: null, accessory: "halo", accessoryColor: "#ffe27a", shirt: "#ff8c42", texture: "clean" },
  },
  {
    id: "scholar",
    name: "Scholar",
    spec: { kind: "custom", skin: "#c58c62", hair: "#8a8a8a", hairStyle: "short", eyes: "#3b2a1a", eyeStyle: "sleepy", mouth: "flat", beard: "#9a9a9a", accessory: "glasses", accessoryColor: "#2a2a2a", shirt: "#7a2e3a", texture: "shaded" },
  },
  {
    id: "mossling",
    name: "Mossling",
    spec: { kind: "custom", skin: "#7fae6e", hair: "#3f6b2a", hairStyle: "spiky", eyes: "#f4c542", eyeStyle: "normal", mouth: "smile", beard: null, accessory: "none", accessoryColor: "#c4f542", shirt: "#4a3a22", texture: "noise" },
  },
];

/* ------------------------------------------------------------------ colour */

type RGB = [number, number, number];

const clamp255 = (n: number) => Math.max(0, Math.min(255, Math.round(n)));

export function isHex(s: string): boolean {
  return /^#[0-9a-f]{6}$/i.test(s);
}

function rgb(hex: string): RGB {
  const h = isHex(hex) ? hex.slice(1) : "808080";
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

function hex([r, g, b]: RGB): string {
  return "#" + [r, g, b].map((n) => clamp255(n).toString(16).padStart(2, "0")).join("");
}

/** Multiply brightness: k < 1 darkens, k > 1 lightens. */
function shade(c: string, k: number): string {
  const [r, g, b] = rgb(c);
  return k <= 1 ? hex([r * k, g * k, b * k]) : hex([r + (255 - r) * (k - 1), g + (255 - g) * (k - 1), b + (255 - b) * (k - 1)]);
}

function mix(a: string, b: string, t: number): string {
  const x = rgb(a), y = rgb(b);
  return hex([x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t]);
}

/** `#rrggbb` from HSL (h in degrees, s/l in 0–100). */
export function hslHex(h: number, s: number, l: number): string {
  const S = s / 100, L = l / 100;
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    return L - S * Math.min(L, 1 - L) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  return hex([f(0) * 255, f(8) * 255, f(4) * 255]);
}

/* ----------------------------------------------------------------- drawing */

/** Pixel grid with a material tag per pixel so texture passes know what they touch. */
type Mat = "skin" | "hair" | "eye" | "mouth" | "cloth" | "acc" | "glass" | "flat";

class Grid {
  c: (string | null)[] = new Array(64 * 64).fill(null);
  a: number[] = new Array(64 * 64).fill(1);
  m: (Mat | null)[] = new Array(64 * 64).fill(null);
  set(x: number, y: number, color: string, mat: Mat, alpha = 1) {
    if (x < 0 || y < 0 || x > 63 || y > 63) return;
    const i = y * 64 + x;
    this.c[i] = color;
    this.m[i] = mat;
    this.a[i] = alpha;
  }
  get(x: number, y: number) {
    return this.m[y * 64 + x];
  }
  rect(x: number, y: number, w: number, h: number, color: string, mat: Mat) {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, color, mat);
  }
}

/** Head face origins (base layer); add 32 to x for the overlay. */
const F = { top: [8, 0], bottom: [16, 0], right: [0, 8], front: [8, 8], left: [16, 8], back: [24, 8] } as const;
type Face = keyof typeof F;

/** Draw on one face in face-local coordinates (0..7). */
function on(g: Grid, face: Face, overlay = false) {
  const [ox, oy] = F[face];
  const dx = ox + (overlay ? 32 : 0);
  return (x: number, y: number, color: string, mat: Mat, alpha = 1) => g.set(dx + x, oy + y, color, mat, alpha);
}

/** Paint the body, arms and legs so the file is a valid full skin. */
function paintBody(g: Grid, s: CustomSkin) {
  const shirt = s.shirt;
  const pants = mix(shade(shirt, 0.45), "#24283a", 0.55);
  const shoes = "#2a2522";
  // Right leg (0,16)-(16,32) and left leg (16,48)-(32,64).
  for (const [lx, ly] of [[0, 16], [16, 48]] as const) {
    g.rect(lx, ly, 16, 16, pants, "cloth");
    g.rect(lx, ly + 14, 16, 2, shoes, "cloth");
    g.rect(lx + 8, ly, 4, 4, shoes, "cloth"); // sole (bottom face)
  }
  // Body (16,16)-(40,32).
  g.rect(16, 16, 24, 16, shirt, "cloth");
  g.rect(20, 20, 8, 1, shade(shirt, 0.8), "cloth");
  g.rect(22, 20, 4, 2, s.skin, "skin"); // collar opening
  // Right arm (40,16)-(56,32) and left arm (32,48)-(48,64): sleeves then hands.
  for (const [ax, ay] of [[40, 16], [32, 48]] as const) {
    g.rect(ax, ay, 16, 16, shirt, "cloth");
    g.rect(ax, ay + 4 + 5, 16, 7, s.skin, "skin");
    g.rect(ax + 8, ay, 4, 4, s.skin, "skin"); // palm (bottom face)
  }
}

function paintHair(g: Grid, s: CustomSkin) {
  const H = s.hair;
  const top = on(g, "top"), front = on(g, "front"), right = on(g, "right"), left = on(g, "left"), back = on(g, "back");
  const topO = on(g, "top", true), frontO = on(g, "front", true), backO = on(g, "back", true), rightO = on(g, "right", true), leftO = on(g, "left", true);
  if (s.hairStyle === "bald") return;
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) top(x, y, H, "hair");
  const sideRows = { short: 2, long: 8, fringe: 4, spiky: 3 }[s.hairStyle];
  const backRows = { short: 6, long: 8, fringe: 7, spiky: 6 }[s.hairStyle];
  for (let y = 0; y < 8; y++)
    for (let x = 0; x < 8; x++) {
      // Sides: hair reaches lower toward the back of the head (x=0 on the right face, x=7 on the left).
      const depthR = 7 - x, depthL = x;
      if (y < sideRows || (y < sideRows + 2 && depthR > 4)) right(x, y, H, "hair");
      if (y < sideRows || (y < sideRows + 2 && depthL > 4)) left(x, y, H, "hair");
      if (y < backRows) back(x, y, H, "hair");
    }
  for (let x = 0; x < 8; x++) front(x, 0, H, "hair");
  if (s.hairStyle === "short") {
    for (const x of [0, 1, 6, 7]) front(x, 1, H, "hair");
  } else if (s.hairStyle === "long") {
    for (let x = 0; x < 8; x++) if (x !== 3 && x !== 4) front(x, 1, H, "hair");
    for (let y = 2; y < 8; y++) {
      front(0, y, H, "hair");
      front(7, y, H, "hair");
    }
    // Volume on the overlay: loose strands at the back and sides.
    for (let y = 3; y < 8; y++)
      for (let x = 0; x < 8; x++) {
        if ((x + y) % 3) backO(x, y, shade(H, 0.92), "hair");
        if (x < 4 && (x + y) % 2) rightO(x, y, shade(H, 0.9), "hair");
        if (x > 3 && (x + y) % 2) leftO(x, y, shade(H, 0.9), "hair");
      }
  } else if (s.hairStyle === "fringe") {
    for (let x = 0; x < 8; x++) front(x, 1, H, "hair");
    for (let x = 0; x < 6; x++) front(x, 2, H, "hair");
    for (const x of [0, 1, 2, 7]) front(x, 3, H, "hair");
    front(0, 4, H, "hair");
    for (let x = 0; x < 5; x++) frontO(x, 2, shade(H, 1.08), "hair");
  } else if (s.hairStyle === "spiky") {
    for (const x of [0, 2, 5, 7]) front(x, 1, H, "hair");
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) if ((x * 3 + y * 5) % 4 === 0) topO(x, y, shade(H, 1.15), "hair");
    for (let x = 0; x < 8; x++) {
      if (x % 2 === 0) frontO(x, 0, shade(H, 1.1), "hair");
      if (x % 2 === 1) backO(x, 0, shade(H, 1.1), "hair");
    }
    for (const x of [1, 4, 6]) {
      rightO(x, 0, shade(H, 1.1), "hair");
      leftO(x, 0, shade(H, 1.1), "hair");
    }
  }
}

function paintFace(g: Grid, s: CustomSkin) {
  const front = on(g, "front"), right = on(g, "right"), left = on(g, "left"), bottom = on(g, "bottom");
  const isSkin = (x: number, y: number) => g.get(8 + x, 8 + y) === "skin";
  const brow = s.hairStyle === "bald" ? shade(s.skin, 0.72) : shade(s.hair, 0.9);
  const white = "#f4f4f2";
  const iris = s.eyes;
  // Nose: a soft shadow under the eyes.
  if (s.eyeStyle !== "visor") {
    front(3, 5, shade(s.skin, 0.88), "skin");
    front(4, 5, shade(s.skin, 0.88), "skin");
  }
  switch (s.eyeStyle) {
    case "normal":
      front(1, 4, white, "eye");
      front(2, 4, iris, "eye");
      front(5, 4, iris, "eye");
      front(6, 4, white, "eye");
      for (const x of [1, 2, 5, 6]) if (isSkin(x, 3)) front(x, 3, brow, "hair");
      break;
    case "wide":
      for (const x of [1, 2, 5, 6]) front(x, 3, white, "eye");
      front(1, 4, white, "eye");
      front(2, 4, iris, "eye");
      front(5, 4, iris, "eye");
      front(6, 4, white, "eye");
      front(2, 3, shade(iris, 1.35), "eye");
      front(5, 3, shade(iris, 1.35), "eye");
      for (const x of [1, 2, 5, 6]) if (isSkin(x, 2)) front(x, 2, brow, "hair");
      break;
    case "sleepy":
      for (const x of [1, 2, 5, 6]) front(x, 3, shade(s.skin, 0.8), "skin");
      front(1, 4, shade(s.skin, 0.62), "eye");
      front(2, 4, iris, "eye");
      front(5, 4, iris, "eye");
      front(6, 4, shade(s.skin, 0.62), "eye");
      break;
    case "visor": {
      const glass = "#0b0d12";
      for (let x = 0; x < 8; x++) {
        front(x, 3, glass, "glass");
        front(x, 4, glass, "glass");
      }
      for (const x of [1, 2, 5, 6]) front(x, 3, iris, "flat");
      for (const x of [1, 2, 5, 6]) front(x, 4, shade(iris, 0.55), "flat");
      for (let x = 4; x < 8; x++) {
        right(x, 3, glass, "glass");
        right(x, 4, glass, "glass");
      }
      for (let x = 0; x < 4; x++) {
        left(x, 3, glass, "glass");
        left(x, 4, glass, "glass");
      }
      break;
    }
  }
  if (s.beard) {
    const B = s.beard;
    for (let x = 0; x < 8; x++) front(x, 7, B, "hair");
    for (const x of [0, 1, 6, 7]) front(x, 6, B, "hair");
    front(0, 5, B, "hair");
    front(7, 5, B, "hair");
    for (let x = 4; x < 8; x++) for (let y = 5; y < 8; y++) right(x, y, B, "hair");
    for (let x = 0; x < 4; x++) for (let y = 5; y < 8; y++) left(x, y, B, "hair");
    for (let y = 0; y < 4; y++) for (let x = 0; x < 8; x++) bottom(x, y, B, "hair");
  }
  const lip = mix(shade(s.skin, 0.55), "#5a2024", 0.35);
  switch (s.mouth) {
    case "smile":
      front(2, 6, lip, "mouth");
      front(5, 6, lip, "mouth");
      front(3, 7, lip, "mouth");
      front(4, 7, lip, "mouth");
      if (!s.beard) {
        front(3, 6, shade(s.skin, 0.94), "skin");
        front(4, 6, shade(s.skin, 0.94), "skin");
      }
      break;
    case "flat":
      for (const x of [2, 3, 4, 5]) front(x, 6, lip, "mouth");
      break;
    case "open":
      for (const x of [2, 3, 4, 5]) front(x, 6, shade(lip, 0.6), "mouth");
      front(3, 7, "#b8505a", "mouth");
      front(4, 7, "#b8505a", "mouth");
      break;
    case "none":
      break;
  }
}

function paintAccessory(g: Grid, s: CustomSkin) {
  const A = s.accessoryColor;
  const frontO = on(g, "front", true), rightO = on(g, "right", true), leftO = on(g, "left", true), backO = on(g, "back", true), topO = on(g, "top", true);
  const ring = (y: number, color: string) => {
    for (let x = 0; x < 8; x++) {
      frontO(x, y, color, "acc");
      backO(x, y, color, "acc");
      rightO(x, y, color, "acc");
      leftO(x, y, color, "acc");
    }
  };
  switch (s.accessory) {
    case "none":
      return;
    case "glasses": {
      const eyeY = s.eyeStyle === "wide" ? 3 : 4;
      for (const x of [0, 3, 4, 7]) frontO(x, eyeY, A, "acc");
      for (const x of [0, 1, 2, 3, 4, 5, 6, 7]) frontO(x, eyeY - 1, A, "acc");
      for (const x of [1, 2, 5, 6]) frontO(x, eyeY, "#bfe6ff", "glass", 0.28);
      for (let x = 2; x < 8; x++) rightO(x, eyeY - 1, A, "acc");
      for (let x = 0; x < 6; x++) leftO(x, eyeY - 1, A, "acc");
      return;
    }
    case "headband":
      ring(2, A);
      backO(3, 3, shade(A, 0.8), "acc");
      backO(4, 3, shade(A, 0.8), "acc");
      backO(3, 4, shade(A, 0.7), "acc");
      return;
    case "crown":
      ring(1, A);
      for (const x of [0, 2, 5, 7]) {
        frontO(x, 0, shade(A, 1.15), "acc");
        backO(x, 0, shade(A, 1.15), "acc");
      }
      for (const x of [0, 3, 4, 7]) {
        rightO(x, 0, shade(A, 1.15), "acc");
        leftO(x, 0, shade(A, 1.15), "acc");
      }
      frontO(3, 1, "#ff4d5e", "flat");
      frontO(4, 1, "#ff4d5e", "flat");
      return;
    case "horns": {
      const tip = shade(A, 0.7);
      for (const x of [1, 6]) {
        frontO(x, 0, A, "acc");
        topO(x, 6, A, "acc");
        topO(x, 5, A, "acc");
        topO(x, 4, tip, "acc");
      }
      for (const x of [0, 7]) topO(x, 5, A, "acc");
      rightO(6, 0, A, "acc");
      leftO(1, 0, A, "acc");
      return;
    }
    case "halo":
      for (let i = 1; i < 7; i++) {
        topO(i, 1, A, "flat");
        topO(i, 6, A, "flat");
        topO(1, i, A, "flat");
        topO(6, i, A, "flat");
      }
      for (const [x, y] of [[1, 1], [6, 1], [1, 6], [6, 6]]) topO(x, y, shade(A, 0.85), "flat");
      return;
  }
}

function specSeed(s: CustomSkin): string {
  return [s.skin, s.hair, s.hairStyle, s.eyes, s.eyeStyle, s.mouth, s.beard, s.accessory, s.accessoryColor, s.shirt, s.texture].join("|");
}

/** Deterministic texture: soft top-down shading and/or per-pixel grain. */
function applyTexture(g: Grid, s: CustomSkin) {
  if (s.texture === "clean") return;
  const r = rng(specSeed(s));
  const grain = s.texture === "noise" ? 0.075 : 0.03;
  for (let y = 0; y < 64; y++)
    for (let x = 0; x < 64; x++) {
      const i = y * 64 + x;
      const m = g.m[i];
      const c = g.c[i];
      if (!m || !c || m === "eye" || m === "flat" || m === "glass") {
        r();
        continue;
      }
      // Row inside its 8-px band: lighter at the top of each face, darker toward the bottom.
      const row = y % 8;
      let k = 1 + (r() - 0.5) * 2 * grain;
      if (s.texture === "shaded") k *= 1.04 - row * 0.012;
      if (m === "hair" && s.texture === "noise" && x % 2 === 0) k *= 0.93;
      if (m === "mouth") k = 1 + (k - 1) * 0.4;
      g.c[i] = shade(c, k);
    }
}

function paintGrid(s: CustomSkin): Grid {
  const g = new Grid();
  // Head base: all six faces in skin tone.
  for (const face of Object.keys(F) as Face[]) {
    const [ox, oy] = F[face];
    g.rect(ox, oy, 8, 8, face === "top" ? shade(s.skin, 1.03) : s.skin, "skin");
  }
  paintBody(g, s);
  paintHair(g, s);
  paintFace(g, s);
  paintAccessory(g, s);
  applyTexture(g, s);
  return g;
}

function gridCanvas(g: Grid): HTMLCanvasElement {
  const cv = document.createElement("canvas");
  cv.width = cv.height = 64;
  const ctx = cv.getContext("2d")!;
  const img = ctx.createImageData(64, 64);
  for (let i = 0; i < 64 * 64; i++) {
    const c = g.c[i];
    if (!c) continue;
    const [r, gg, b] = rgb(c);
    img.data.set([r, gg, b, Math.round(g.a[i] * 255)], i * 4);
  }
  ctx.putImageData(img, 0, 0);
  return cv;
}

const rendered = new Map<string, string>();

/** Draw a designed head onto a full 64×64 skin and return it as a PNG data URL. */
export function renderSkin(spec: CustomSkin): string {
  const key = specSeed(spec);
  const hit = rendered.get(key);
  if (hit) return hit;
  const url = gridCanvas(paintGrid(spec)).toDataURL("image/png");
  if (rendered.size > 64) rendered.delete(rendered.keys().next().value!);
  rendered.set(key, url);
  return url;
}

/** The image every head view uses for this spec. */
export function skinUrl(spec: SkinSpec): string {
  if (spec.kind === "custom") return renderSkin(spec);
  if (spec.kind === "file") return spec.dataUrl;
  return `https://mc-heads.net/skin/${encodeURIComponent(spec.username.trim())}`;
}

export const USERNAME_RE = /^[A-Za-z0-9_]{3,16}$/;

/* ------------------------------------------------------------- generating */

const pick = <T>(r: () => number, arr: readonly T[]): T => arr[Math.floor(r() * arr.length)];

/** A plausible random head. Pass a seed for a stable one (e.g. a friend's id). */
export function randomSkin(seed?: string | number, hue?: number): CustomSkin {
  const r = seed === undefined ? Math.random : rng(seed);
  const human = SKIN_TONES.slice(0, 8);
  const skin = r() < 0.85 ? pick(r, human) : pick(r, SKIN_TONES);
  const eyeStyle: EyeStyle = r() < 0.08 ? "visor" : pick(r, ["normal", "normal", "wide", "sleepy"] as const);
  return {
    kind: "custom",
    skin,
    hair: pick(r, HAIR_COLORS),
    hairStyle: r() < 0.06 ? "bald" : pick(r, ["short", "long", "fringe", "spiky"] as const),
    eyes: pick(r, EYE_COLORS),
    eyeStyle,
    mouth: pick(r, ["smile", "smile", "flat", "open", "none"] as const),
    beard: r() < 0.2 ? pick(r, HAIR_COLORS) : null,
    accessory: r() < 0.45 ? "none" : pick(r, ACCESSORIES.slice(1)),
    accessoryColor: pick(r, CLOTH_COLORS),
    shirt: hue === undefined ? pick(r, CLOTH_COLORS) : hslHex(hue, 58, 46),
    texture: pick(r, ["shaded", "shaded", "noise", "clean"] as const),
  };
}

/** Default head for a person, tinted from their profile hue. */
export function defaultSkinFor(hue?: number): CustomSkin {
  return hue === undefined ? DEFAULT_SKIN : { ...DEFAULT_SKIN, shirt: hslHex(hue, 58, 46), accessoryColor: hslHex(hue, 85, 58) };
}

/* ------------------------------------------------------------ image access */

const images = new Map<string, Promise<HTMLImageElement>>();

/**
 * Load a skin image with pixel access where the host allows it
 * (mc-heads.net and minotar send `Access-Control-Allow-Origin: *`).
 */
export function loadSkinImage(url: string): Promise<HTMLImageElement> {
  let p = images.get(url);
  if (!p) {
    p = new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      if (/^https?:/.test(url)) img.crossOrigin = "anonymous";
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("Skin image failed to load"));
      img.src = url;
    });
    p.catch(() => images.delete(url));
    images.set(url, p);
    if (images.size > 48) images.delete(images.keys().next().value!);
  }
  return p;
}

/** The skin's pixels as a 64-px-wide RGBA buffer, or null when the canvas is tainted. */
export function skinPixels(img: HTMLImageElement): { data: Uint8ClampedArray; w: number; h: number } | null {
  const w = img.naturalWidth, h = img.naturalHeight;
  if (!w || !h) return null;
  const scale = 64 / w;
  const cv = document.createElement("canvas");
  cv.width = 64;
  cv.height = Math.round(h * scale);
  const ctx = cv.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(img, 0, 0, cv.width, cv.height);
  try {
    return { data: ctx.getImageData(0, 0, cv.width, cv.height).data, w: cv.width, h: cv.height };
  } catch {
    return null;
  }
}

function faceFromPixels(px: { data: Uint8ClampedArray; w: number }): string {
  let out = "";
  for (let y = 0; y < 8; y++)
    for (let x = 0; x < 8; x++) {
      const bi = ((8 + y) * px.w + 8 + x) * 4;
      const oi = ((8 + y) * px.w + 40 + x) * 4;
      const a = px.data[oi + 3] / 255;
      const ch = [0, 1, 2].map((k) => px.data[bi + k] * (1 - a) + px.data[oi + k] * a);
      out += ch.map((n) => clamp255(n).toString(16).padStart(2, "0")).join("");
    }
  return out;
}

/**
 * The 8×8 front face (base with the hat layer composited) as 64 concatenated
 * 6-hex colours, row by row (384 chars). Username skins that can't be read
 * (offline, or the host stops sending CORS headers) fall back to a generated
 * face seeded by the name.
 */
export async function faceHex(spec: SkinSpec): Promise<string> {
  const fallback = () => faceHex(randomSkin(spec.kind === "username" ? spec.username.toLowerCase() : "cultforge"));
  try {
    const px = skinPixels(await loadSkinImage(skinUrl(spec)));
    if (px) return faceFromPixels(px);
  } catch {
    /* fall through */
  }
  if (spec.kind === "custom") return faceFromPixels({ data: gridCanvas(paintGrid(spec)).getContext("2d")!.getImageData(0, 0, 64, 64).data, w: 64 });
  return fallback();
}

/* ---------------------------------------------------------------- uploads */

/**
 * Bring any skin to what Minecraft would draw, as a 64×64 PNG data URL:
 * legacy 64×32 skins get their left arm and leg (mirrored, face by face) and,
 * like Minecraft, a hat layer with no transparent pixels is cleared (old
 * skins such as Notch's have a solid black hat area); the base head is made
 * opaque. HD skins are scaled down to 64 px. Returns null when the pixels
 * can't be read (no CORS) or the size isn't a skin size.
 */
export function normalizeSkin(img: HTMLImageElement): string | null {
  const w = img.naturalWidth, h = img.naturalHeight;
  if (!w || w % 64 !== 0 || (h !== w && h !== w / 2)) return null;
  const legacy = h === w / 2;
  const cv = document.createElement("canvas");
  cv.width = cv.height = 64;
  const ctx = cv.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(img, 0, 0, 64, legacy ? 32 : 64);
  try {
    if (legacy) {
      const copy = (sx: number, sy: number, dx: number, dy: number, cw: number, ch: number) => {
        ctx.save();
        ctx.translate(dx + cw, dy);
        ctx.scale(-1, 1);
        ctx.drawImage(cv, sx, sy, cw, ch, 0, 0, cw, ch);
        ctx.restore();
      };
      // [source x of the limb, x shift to the left limb]; both move 32 rows down.
      const oy = 32;
      for (const [bx, ox] of [[0, 16], [40, -8]] as const) {
        copy(bx + 4, 16, bx + 4 + ox, 16 + oy, 4, 4); // top
        copy(bx + 8, 16, bx + 8 + ox, 16 + oy, 4, 4); // bottom
        copy(bx + 0, 20, bx + 8 + ox, 20 + oy, 4, 12); // outer side → other side
        copy(bx + 4, 20, bx + 4 + ox, 20 + oy, 4, 12); // front
        copy(bx + 8, 20, bx + 0 + ox, 20 + oy, 4, 12); // inner side
        copy(bx + 12, 20, bx + 12 + ox, 20 + oy, 4, 12); // back
      }
      const hat = ctx.getImageData(32, 0, 32, 16);
      let opaque = true;
      for (let i = 3; i < hat.data.length; i += 4) if (hat.data[i] < 128) opaque = false;
      if (opaque) ctx.clearRect(32, 0, 32, 16);
    }
    const head = ctx.getImageData(0, 0, 32, 16);
    for (let i = 3; i < head.data.length; i += 4) head.data[i] = 255;
    ctx.putImageData(head, 0, 0);
    return cv.toDataURL("image/png");
  } catch {
    return null; // tainted canvas: no pixel access
  }
}

/** Check and normalise an uploaded skin file (PNG, 64×64 or classic 64×32). */
export async function readSkinFile(file: File): Promise<{ ok: true; dataUrl: string } | { ok: false; error: string }> {
  if (file.type && file.type !== "image/png") return { ok: false, error: "Skins are PNG files." };
  if (file.size > 512 * 1024) return { ok: false, error: "That file is too large for a skin." };
  const src = await new Promise<string>((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(String(fr.result));
    fr.onerror = () => reject(fr.error);
    fr.readAsDataURL(file);
  }).catch(() => null);
  if (!src) return { ok: false, error: "Couldn't read that file." };
  const img = await loadSkinImage(src).catch(() => null);
  if (!img) return { ok: false, error: "That isn't a readable PNG." };
  const w = img.naturalWidth, h = img.naturalHeight;
  if (w % 64 !== 0 || w > 512 || (h !== w && h !== w / 2)) return { ok: false, error: `Skins are 64×64 or 64×32 pixels (this one is ${w}×${h}).` };
  const dataUrl = normalizeSkin(img);
  return dataUrl ? { ok: true, dataUrl } : { ok: false, error: "Couldn't read that file." };
}

/** Short human label for a spec (lists, tooltips). */
export function skinLabel(spec: SkinSpec): string {
  if (spec.kind === "username") return `Minecraft skin · ${spec.username}`;
  if (spec.kind === "file") return "Uploaded skin";
  return SKIN_PRESETS.find((p) => sameHead(p.spec, spec))?.name ?? "Custom head";
}

/* ---------------------------------------------------------------- blinking */

/**
 * A copy of the skin with the eyes closed, for blinking. Finds the eye row(s)
 * on the front face (pixels that stand out from the face's main colour, with
 * a bright one among them) and paints a lid and lash line over them. Returns
 * null when the pixels can't be read or no clear eyes are found (visors,
 * masks, very busy faces).
 */
export function closedEyesSkin(img: HTMLImageElement): string | null {
  const px = skinPixels(img);
  if (!px || px.h < 16) return null;
  const at = (x: number, y: number): RGB => {
    const i = ((8 + y) * px.w + 8 + x) * 4;
    return [px.data[i], px.data[i + 1], px.data[i + 2]];
  };
  const counts = new Map<string, number>();
  for (let y = 2; y < 8; y++)
    for (let x = 0; x < 8; x++) {
      const [r, g, b] = at(x, y);
      const k = `${r >> 4},${g >> 4},${b >> 4}`;
      counts.set(k, (counts.get(k) ?? 0) + 1);
    }
  let best = "", n = 0;
  for (const [k, c] of counts) if (c > n) [best, n] = [k, c];
  // Average of the dominant bucket = the face colour.
  let sum: RGB = [0, 0, 0], m = 0;
  for (let y = 2; y < 8; y++)
    for (let x = 0; x < 8; x++) {
      const c = at(x, y);
      if (`${c[0] >> 4},${c[1] >> 4},${c[2] >> 4}` === best) {
        sum = [sum[0] + c[0], sum[1] + c[1], sum[2] + c[2]];
        m++;
      }
    }
  const base: RGB = [sum[0] / m, sum[1] / m, sum[2] / m];
  const far = (c: RGB) => Math.hypot(c[0] - base[0], c[1] - base[1], c[2] - base[2]) > 55;
  const lum = (c: RGB) => 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2];
  const rowCols = (y: number) => [0, 1, 2, 3, 4, 5, 6, 7].filter((x) => far(at(x, y)));
  const bright = (y: number) => rowCols(y).some((x) => lum(at(x, y)) > Math.max(170, lum(base) + 25));
  // Eye row: prefer row 4 (most skins), then 3, then 5.
  const eyeish = (y: number) => rowCols(y).length >= 2 && rowCols(y).length <= 6;
  const row = [4, 3, 5].find(eyeish);
  if (row === undefined) return null;
  const rows = [row];
  if (row > 2 && bright(row - 1) && eyeish(row - 1)) rows.unshift(row - 1);
  const cv = document.createElement("canvas");
  cv.width = 64;
  cv.height = px.h;
  const ctx = cv.getContext("2d")!;
  ctx.putImageData(new ImageData(new Uint8ClampedArray(px.data), 64, px.h), 0, 0);
  const lid = hex([base[0] * 0.93, base[1] * 0.93, base[2] * 0.93]);
  const lash = hex([base[0] * 0.6, base[1] * 0.58, base[2] * 0.58]);
  for (const y of rows)
    for (const x of rowCols(y)) {
      ctx.fillStyle = y === rows[rows.length - 1] ? lash : lid;
      ctx.fillRect(8 + x, 8 + y, 1, 1);
    }
  return cv.toDataURL("image/png");
}

/**
 * Same head as seen in the space: ignores the shirt (not on the head) and the
 * accessory colour while there is no accessory.
 */
export function sameHead(a: CustomSkin, b: CustomSkin): boolean {
  const key = (s: CustomSkin) => specSeed({ ...s, shirt: "", accessoryColor: s.accessory === "none" ? "" : s.accessoryColor.toLowerCase() });
  return key(a) === key(b);
}

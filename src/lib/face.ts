/**
 * 8x8 Minecraft-style faces, encoded the way the LAN lobby sends them: 64
 * six-digit hex colours, row by row, concatenated (384 chars, no "#").
 *
 * `faceFromHue` is a stand-in until real skins are wired: it draws a plausible
 * face (skin tone, hair, eyes, nose, mouth) from a hue and a seed, so the same
 * player always gets the same face.
 */
import { rng } from "./rng";

export const FACE_LEN = 384;

type Hsl = [number, number, number];

const SKIN: Hsl[] = [
  [28, 70, 80],
  [26, 60, 72],
  [24, 52, 62],
  [22, 45, 50],
  [20, 42, 38],
  [18, 40, 28],
];

const HAIR: Hsl[] = [
  [25, 35, 12],
  [24, 45, 20],
  [26, 50, 30],
  [30, 55, 42],
  [42, 60, 62],
  [0, 0, 9],
  [0, 0, 55],
  [12, 65, 36],
];

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

function hex([h, s, l]: Hsl): string {
  const S = clamp(s, 0, 100) / 100;
  const L = clamp(l, 0, 100) / 100;
  const k = (n: number) => (n + h / 30) % 12;
  const a = S * Math.min(L, 1 - L);
  const f = (n: number) => L - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [f(0), f(8), f(4)].map((v) => Math.round(v * 255).toString(16).padStart(2, "0")).join("");
}

const shade = ([h, s, l]: Hsl, dl: number): Hsl => [h, s, l + dl];

/** A procedurally drawn 8x8 face (384-char hex string). */
export function faceFromHue(hue: number, seed: string): string {
  const r = rng(`face:${seed}:${Math.round(hue)}`);
  const pick = <T,>(arr: readonly T[]): T => arr[Math.floor(r() * arr.length)];
  const skin = pick(SKIN);
  const dyed = r() < 0.3;
  const hair: Hsl = dyed ? [hue, 55, 38] : pick(HAIR);
  const iris: Hsl = r() < 0.6 ? [hue, 55, 42] : [25, 45, 22];
  const style = pick(["short", "fringe", "long", "cap", "buzz"] as const);
  const mouth = pick(["line", "smile", "beard", "open"] as const);
  const brows = r() < 0.55;
  const lookLeft = r() < 0.25;

  // Start with skin, slightly darker towards the edges and chin.
  const px: Hsl[][] = Array.from({ length: 8 }, (_, y) =>
    Array.from({ length: 8 }, (_, x) => shade(skin, (x === 0 || x === 7 ? -4 : 0) + (y === 7 ? -3 : 0))),
  );
  const set = (x: number, y: number, c: Hsl) => {
    if (x >= 0 && x < 8 && y >= 0 && y < 8) px[y][x] = c;
  };
  const row = (y: number, xs: number[], c: Hsl) => xs.forEach((x) => set(x, y, c));
  const all = [0, 1, 2, 3, 4, 5, 6, 7];

  // Hair
  switch (style) {
    case "short":
      row(0, all, hair);
      row(1, all, shade(hair, -3));
      row(2, [0, 7], hair);
      if (r() < 0.5) row(2, [1, 6], shade(hair, 4));
      break;
    case "fringe":
      row(0, all, hair);
      row(1, all, hair);
      row(2, [0, 1, 2, 7], shade(hair, -4));
      row(3, [0], hair);
      break;
    case "long":
      row(0, all, hair);
      row(1, all, shade(hair, 3));
      row(2, [0, 1, 6, 7], hair);
      for (let y = 3; y < 8; y++) row(y, [0, 7], shade(hair, -((y - 2) * 2)));
      break;
    case "cap": {
      const cap: Hsl = [(hue + 180) % 360, 55, 40];
      row(0, all, cap);
      row(1, all, shade(cap, -10));
      row(2, [0, 7], hair);
      set(3, 0, shade(cap, 14));
      set(4, 0, shade(cap, 14));
      break;
    }
    case "buzz":
      row(0, all, shade(hair, 6));
      row(1, [0, 1, 6, 7], shade(hair, 6));
      break;
  }

  // Brows, eyes, nose
  if (brows) {
    row(3, [1, 2], shade(hair, -6));
    row(3, [5, 6], shade(hair, -6));
  }
  const white: Hsl = [0, 0, 96];
  if (lookLeft) {
    row(4, [1, 5], iris);
    row(4, [2, 6], white);
  } else {
    row(4, [1, 6], white);
    row(4, [2, 5], iris);
  }
  row(5, [3, 4], shade(skin, -9));

  // Mouth
  const lip: Hsl = [skin[0] - 10, skin[1] + 8, skin[2] - 22];
  switch (mouth) {
    case "line":
      row(6, [3, 4], lip);
      break;
    case "smile":
      row(6, [2, 5], lip);
      row(7, [3, 4], lip);
      break;
    case "open":
      row(6, [2, 3, 4, 5], lip);
      row(6, [3, 4], [0, 0, 12]);
      break;
    case "beard":
      row(6, [1, 2, 5, 6], shade(hair, -2));
      row(6, [3, 4], lip);
      row(7, [1, 2, 3, 4, 5, 6], shade(hair, -5));
      break;
  }

  // Texture: a little per-pixel noise so flat areas read as pixels.
  return px.flatMap((line) => line.map((c) => hex([c[0], c[1], c[2] + (r() - 0.5) * 5]))).join("");
}

export const isFace = (face: string | undefined | null): face is string => !!face && face.length === FACE_LEN && /^[0-9a-f]+$/i.test(face);

/** The 64 colours as "#rrggbb", or null for a malformed face. */
export function facePixels(face: string): string[] | null {
  if (!isFace(face)) return null;
  const out: string[] = [];
  for (let i = 0; i < FACE_LEN; i += 6) out.push(`#${face.slice(i, i + 6)}`);
  return out;
}

const skinCache = new Map<string, string>();

/**
 * A 64×64 skin whose head is this face, so a LAN peer (who only shares the
 * 8×8 front) can stand on a plinth too: the top and back take the hair row,
 * the sides take the face's edge columns.
 */
export function skinFromFace(face: string): string | null {
  const px = facePixels(face);
  if (!px || typeof document === "undefined") return null;
  const hit = skinCache.get(face);
  if (hit) return hit;
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d");
  if (!g) return null;
  const at = (x: number, y: number) => px[y * 8 + x];
  for (let y = 0; y < 8; y++)
    for (let x = 0; x < 8; x++) {
      g.fillStyle = at(x, y);
      g.fillRect(8 + x, 8 + y, 1, 1); // front
      g.fillStyle = at(x, 0);
      g.fillRect(8 + x, y, 1, 1); // top: hair
      g.fillRect(24 + x, 8 + y, 1, 1); // back: hair
      g.fillStyle = at(0, y);
      g.fillRect(x, 8 + y, 1, 1); // right side
      g.fillStyle = at(7, y);
      g.fillRect(16 + x, 8 + y, 1, 1); // left side
      g.fillStyle = at(x, 7);
      g.fillRect(16 + x, y, 1, 1); // bottom: chin
    }
  const url = c.toDataURL("image/png");
  skinCache.set(face, url);
  return url;
}

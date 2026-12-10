/**
 * Demo data for the Gen3 UI. Everything the UI reads comes through the stores,
 * so swapping this file for the real sidecar/API later doesn't touch the pages.
 */
import type {
  Backup,
  Build,
  ChatMsg,
  ContentItem,
  ContentKind,
  DmThread,
  Friend,
  FriendRequest,
  Guild,
  GuildMember,
  GuildPost,
  GuildRelease,
  JavaRuntime,
  Job,
  Loader,
  Notice,
  ProjectKind,
  ReleaseRef,
  Server,
  Session,
  StoreProject,
  World,
} from "./types";
import { rng, shuffle } from "@/lib/rng";

export const NOW = Date.now();
const M = 60_000;
const H = 60 * M;
const D = 24 * H;

export const ME = { id: "u-me", name: "Nova", handle: "nova", hue: 18 };

/* ------------------------------------------------------------------ versions */

export const MC_RELEASES = [
  "1.21.4", "1.21.3", "1.21.1", "1.21", "1.20.6", "1.20.4", "1.20.1",
  "1.19.4", "1.19.2", "1.18.2", "1.16.5", "1.12.2",
];
export const MC_SNAPSHOTS = ["25w03a", "25w02a", "24w46a"];

function cmpVer(a: string, b: string): number {
  const pa = a.split(".").map(Number);
  const pb = b.split(".").map(Number);
  for (let i = 0; i < 3; i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d) return d;
  }
  return 0;
}

export function javaFor(mc: string): number {
  if (!/^\d/.test(mc) || mc.includes("w")) return 21;
  if (cmpVer(mc, "1.20.5") >= 0) return 21;
  if (cmpVer(mc, "1.18") >= 0) return 17;
  if (cmpVer(mc, "1.17") >= 0) return 16;
  return 8;
}

export function loaderVersions(loader: Loader, mc: string): { recommended: string; latest: string } {
  switch (loader) {
    case "vanilla":
      return { recommended: mc, latest: mc };
    case "fabric":
      return { recommended: "0.16.10", latest: "0.16.10" };
    case "quilt":
      return { recommended: "0.27.1", latest: "0.28.0-beta.2" };
    case "forge": {
      const map: Record<string, string> = { "1.21.4": "54.0.16", "1.21.1": "52.0.40", "1.20.1": "47.3.0", "1.19.2": "43.4.4", "1.18.2": "40.2.21" };
      const v = map[mc] ?? "47.3.0";
      return { recommended: v, latest: v.replace(/\.(\d+)$/, (_, n) => `.${Number(n) + 3}`) };
    }
    case "neoforge": {
      const [, minor = "0", patch = "0"] = mc.split(".");
      const base = `${minor}.${patch}`;
      return { recommended: `${base}.77`, latest: `${base}.86-beta` };
    }
  }
}

export const JAVA_RUNTIMES: JavaRuntime[] = [
  { major: 21, version: "21.0.5+11", path: "%APPDATA%\\CultForge\\runtimes\\java-21", managed: true },
  { major: 17, version: "17.0.13+11", path: "%APPDATA%\\CultForge\\runtimes\\java-17", managed: true },
  { major: 8, version: "1.8.0_431", path: "C:\\Program Files\\Java\\jre-1.8", managed: false },
];

/* -------------------------------------------------------------------- builds */

const OPTIONS = (fov: string, rd: string): Record<string, string> => ({
  fov,
  renderDistance: rd,
  simulationDistance: "10",
  guiScale: "3",
  maxFps: "260",
  enableVsync: "false",
  graphicsMode: "1",
  narrator: "0",
  lang: "en_us",
  autoJump: "false",
});

export const builds: Build[] = [
  {
    id: "b-sky", name: "Skyforge", mc: "1.21.4", loader: "fabric", loaderVersion: "0.16.10", kind: "local",
    status: "ready", hues: [18, 335], sizeMB: 2140, playtimeMin: 4380, lastPlayed: NOW - 2 * H, createdAt: NOW - 62 * D,
    memoryMB: 6144, java: 21, resolution: "1920x1080", fullscreen: false, jvmArgs: "-XX:+UseG1GC -XX:MaxGCPauseMillis=50",
    afterLaunch: "hide", favorite: true, tags: ["Survival", "Tech"],
    notes: "Sky islands run.\n\nNext up\n- Brass works on the east island\n- Automate the kelp farm\n- Nether hub is done",
    description: "Personal sky-islands survival with light tech.", options: OPTIONS("0.25", "16"),
  },
  {
    id: "b-iron", name: "Iron & Steam", mc: "1.20.1", loader: "forge", loaderVersion: "47.3.0", kind: "guild", guildId: "g-ash",
    status: "ready", hues: [32, 195], sizeMB: 6820, playtimeMin: 12960, lastPlayed: NOW - 26 * H, createdAt: NOW - 140 * D,
    memoryMB: 10240, java: 17, resolution: "2560x1440", fullscreen: true, jvmArgs: "-XX:+UseZGC",
    afterLaunch: "hide", favorite: true, tags: ["Guild", "Industry"], notes: "", releaseVersion: "4.1.3", guildSync: { missing: 3, changed: 1, checkedAt: NOW - 10 * 60_000 },
    description: "The Ashen Order's main industrial pack.", options: OPTIONS("0.3", "12"),
  },
  {
    id: "b-hard", name: "Hardcore S3", mc: "1.21.1", loader: "neoforge", loaderVersion: "21.1.77", kind: "guild", guildId: "g-ash",
    status: "syncing", hues: [355, 268], sizeMB: 3900, playtimeMin: 1840, lastPlayed: NOW - 5 * D, createdAt: NOW - 30 * D,
    memoryMB: 8192, java: 21, resolution: "1920x1080", fullscreen: true, jvmArgs: "-XX:+UseG1GC",
    afterLaunch: "hide", favorite: false, tags: ["Guild", "Hardcore"], notes: "", releaseVersion: "3.0.4",
    description: "One life. Season 3 of the Ashen hardcore server.", options: OPTIONS("0.25", "10"),
  },
  {
    id: "b-iron-dev", name: "Iron & Steam · next", mc: "1.20.1", loader: "forge", loaderVersion: "47.3.0", kind: "local",
    status: "ready", hues: [28, 205], sizeMB: 6910, playtimeMin: 340, lastPlayed: NOW - 4 * H, createdAt: NOW - 12 * D,
    memoryMB: 10240, java: 17, resolution: "2560x1440", fullscreen: false, jvmArgs: "-XX:+UseZGC",
    afterLaunch: "keep", favorite: false, tags: ["Testing"], notes: "Working copy for the next guild release.",
    description: "Where the next Iron & Steam release gets tested.", options: OPTIONS("0.3", "12"),
  },
  {
    id: "b-van", name: "Vanilla+ Weekend", mc: "1.21.4", loader: "vanilla", loaderVersion: "1.21.4", kind: "local",
    status: "ready", hues: [150, 190], sizeMB: 940, playtimeMin: 2210, lastPlayed: NOW - 3 * D, createdAt: NOW - 90 * D,
    memoryMB: 4096, java: 21, resolution: "1920x1080", fullscreen: false, jvmArgs: "",
    afterLaunch: "minimize", favorite: false, tags: ["Vanilla", "Friends"], notes: "Weekend realm with the crew.",
    description: "Vanilla with datapacks for the weekend crew.", options: OPTIONS("0.2", "14"),
  },
  {
    id: "b-shade", name: "Shaderbox", mc: "1.21.1", loader: "fabric", loaderVersion: "0.16.9", kind: "local",
    status: "update", hues: [255, 300], sizeMB: 1310, playtimeMin: 620, lastPlayed: NOW - 9 * D, createdAt: NOW - 45 * D,
    memoryMB: 6144, java: 21, resolution: "3440x1440", fullscreen: true, jvmArgs: "-XX:+UseG1GC",
    afterLaunch: "keep", favorite: false, tags: ["Screenshots"], notes: "Screenshot rig. Photon at night, Bliss for sunsets.",
    description: "Shader testing and screenshots.", options: OPTIONS("0.15", "24"),
  },
];

/* ------------------------------------------------------------------- content */

type Seed = [name: string, author: string, hue: number, projectId?: string];

const MOD_POOL: Seed[] = [
  ["Sodium", "CaffeineMC", 145, "p-sodium"], ["Lithium", "CaffeineMC", 160, "p-lithium"], ["Iris Shaders", "coderbot", 265, "p-iris"],
  ["Fabric API", "modmuss50", 40, "p-fabricapi"], ["Mod Menu", "Prospector", 200, "p-modmenu"], ["Xaero's Minimap", "xaero96", 120, "p-xaero"],
  ["Jade", "Snownee", 30, "p-jade"], ["AppleSkin", "squeek502", 90], ["Create", "simibubi", 45, "p-create"],
  ["Farmer's Delight", "vectorwing", 100, "p-farmers"], ["Supplementaries", "MehVahdJukaar", 280, "p-supp"], ["Waystones", "BlayTheNinth", 215, "p-waystones"],
  ["EMI", "emi", 190], ["Entity Culling", "tr7zw", 175, "p-entity"], ["FerriteCore", "malte0811", 300], ["ModernFix", "embeddedt", 330],
  ["Chunky", "pop4959", 60], ["Simple Voice Chat", "henkelmax", 20, "p-voice"], ["Sophisticated Backpacks", "P3pp3rF1y", 310],
  ["Immersive Engineering", "BluSunrize", 25], ["Mekanism", "bradyaidanc", 210], ["Applied Energistics 2", "AlgorithmX2", 185],
  ["Botania", "Vazkii", 130], ["Moonlight Lib", "MehVahdJukaar", 285, "p-moonlight"], ["Balm", "BlayTheNinth", 220, "p-balm"],
];
const PACK_POOL: Seed[] = [["Fresh Animations", "FreshLX", 95, "p-fresh"], ["Better Leaves", "Motschen", 120], ["Stay True", "Haubna", 40, "p-stay"]];
const SHADER_POOL: Seed[] = [["Complementary Reimagined", "EminGT", 210, "p-comp"], ["BSL Shaders", "CaptTatsu", 30, "p-bsl"], ["Photon", "SixthSurge", 260, "p-photon"], ["Bliss", "X0nk", 300]];
const DATA_POOL: Seed[] = [["Terralith", "Stardust Labs", 140, "p-terralith"], ["Incendium", "Stardust Labs", 15, "p-incendium"], ["Nullscape", "Stardust Labs", 260]];

const PLAN: Record<string, { mod: number; resourcepack: number; shader: number; datapack: number; updates: number }> = {
  "b-sky": { mod: 12, resourcepack: 2, shader: 2, datapack: 2, updates: 3 },
  "b-iron": { mod: 22, resourcepack: 1, shader: 1, datapack: 0, updates: 0 },
  "b-hard": { mod: 16, resourcepack: 1, shader: 0, datapack: 1, updates: 0 },
  "b-van": { mod: 0, resourcepack: 3, shader: 0, datapack: 3, updates: 0 },
  "b-shade": { mod: 6, resourcepack: 2, shader: 4, datapack: 0, updates: 2 },
};

function ver(r: () => number) {
  return `${1 + Math.floor(r() * 5)}.${Math.floor(r() * 12)}.${Math.floor(r() * 9)}`;
}

function bump(v: string) {
  const p = v.split(".").map(Number);
  p[2] = (p[2] ?? 0) + 1 + (p[2] % 3);
  return p.join(".");
}

function genContent(): ContentItem[] {
  const out: ContentItem[] = [];
  for (const b of builds) {
    const plan = PLAN[b.id];
    if (!plan) continue;
    const r = rng(b.id);
    const pools: [ContentKind, Seed[]][] = [["mod", MOD_POOL], ["resourcepack", PACK_POOL], ["shader", SHADER_POOL], ["datapack", DATA_POOL]];
    let updates = plan.updates;
    for (const [kind, pool] of pools) {
      const base = kind === "mod" && b.loader === "fabric" ? pool.slice(0, 5).concat(shuffle(pool.slice(5), r)) : shuffle(pool, r);
      base.slice(0, plan[kind]).forEach(([name, author, hue, projectId], i) => {
        const v = ver(r);
        const hasUpdate = updates > 0 && kind !== "datapack" && r() > 0.45;
        if (hasUpdate) updates--;
        out.push({
          id: `${b.id}-${kind}-${i}`,
          buildId: b.id,
          projectId,
          kind,
          name,
          author,
          version: v,
          enabled: kind === "shader" ? i === 0 : r() > 0.08,
          update: hasUpdate ? bump(v) : undefined,
          sizeKB: Math.round(80 + r() * (kind === "shader" ? 900 : kind === "mod" ? 6000 : 4000)),
          hue,
        });
      });
    }
  }
  return out;
}

/** The working copy starts as the guild build and drifts: a few updates, two new mods, one dropped. */
function devCopy(items: ContentItem[]): ContentItem[] {
  const base = items.filter((c) => c.buildId === "b-iron");
  const out: ContentItem[] = base
    .filter((_, i) => i !== 4)
    .map((c, i) => ({ ...c, id: c.id.replace("b-iron", "b-iron-dev"), buildId: "b-iron-dev", version: i % 6 === 1 ? bump(c.version) : c.version, update: undefined }));
  out.push(
    { id: "b-iron-dev-mod-x1", buildId: "b-iron-dev", projectId: "p-createdeco", kind: "mod", name: "Create Deco", author: "talrey", version: "2.0.2", enabled: true, sizeKB: 4200, hue: 40 },
    { id: "b-iron-dev-mod-x2", buildId: "b-iron-dev", kind: "mod", name: "steam-tweaks-local.jar", author: "", version: "0.1.0", enabled: true, sizeKB: 64, hue: 10 },
    { id: "b-iron-dev-shader-x3", buildId: "b-iron-dev", projectId: "p-photon", kind: "shader", name: "Photon", author: "SixthSurge", version: "1.1.0", enabled: false, sizeKB: 820, hue: 260 },
  );
  return out;
}

const generated = genContent();
export const content: ContentItem[] = [...generated, ...devCopy(generated)];

/** Stand-in for a server-hosted build icon or banner (an SVG data URL). */
function art(kind: "icon" | "banner", hues: [number, number], text: string): string {
  const [w, h] = kind === "icon" ? [96, 96] : [640, 200];
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">` +
    `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="hsl(${hues[0]} 80% 45%)"/><stop offset="1" stop-color="hsl(${hues[1]} 70% 18%)"/></linearGradient></defs>` +
    `<rect width="100%" height="100%" fill="url(#g)"/>` +
    (kind === "icon"
      ? `<path d="M48 14l28 16v32L48 78 20 62V30z" fill="none" stroke="rgba(255,255,255,.85)" stroke-width="5"/><text x="48" y="56" text-anchor="middle" font-family="Geist,Arial" font-weight="700" font-size="22" fill="#fff">${text}</text>`
      : Array.from({ length: 14 }, (_, i) => `<rect x="${40 + i * 44}" y="${120 - ((i * 37) % 70)}" width="30" height="${80 + ((i * 37) % 70)}" fill="rgba(0,0,0,${0.25 + (i % 3) * 0.12})"/>`).join("") +
        `<circle cx="520" cy="60" r="26" fill="rgba(255,220,160,.55)"/>`) +
    "</svg>";
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

/** What a release ships, as the server lists it (for the Release studio diff). */
export function releaseContentOf(buildId: string): ReleaseRef[] {
  return content
    .filter((c) => c.buildId === buildId && c.kind !== "datapack" && c.projectId && c.enabled)
    .map((c) => ({ kind: c.kind === "shader" ? "shader" : c.kind === "resourcepack" ? "resourcepack" : "mod", name: c.name, slug: c.projectId ?? c.name.toLowerCase().replace(/[^a-z0-9]+/g, "-"), projectId: c.projectId, version: c.version, versionId: `v-${c.projectId ?? c.name}-${c.version}`, sizeBytes: c.sizeKB * 1024 }));
}

export const worlds: World[] = [
  { id: "w-1", buildId: "b-sky", name: "Skyforge Isles", mode: "Survival", difficulty: "Hard", seed: "-4172093381208815720", sizeMB: 612, lastPlayed: NOW - 2 * H, version: "1.21.4", hue: 20 },
  { id: "w-2", buildId: "b-sky", name: "Redstone lab", mode: "Creative", difficulty: "Peaceful", seed: "88112093", sizeMB: 84, lastPlayed: NOW - 9 * D, version: "1.21.4", hue: 200 },
  { id: "w-3", buildId: "b-sky", name: "Old spawn", mode: "Survival", difficulty: "Normal", seed: "1337", sizeMB: 420, lastPlayed: NOW - 40 * D, version: "1.21.1", hue: 120 },
  { id: "w-4", buildId: "b-iron", name: "Factory sandbox", mode: "Creative", difficulty: "Peaceful", seed: "20240601", sizeMB: 230, lastPlayed: NOW - 6 * D, version: "1.20.1", hue: 35 },
  { id: "w-5", buildId: "b-van", name: "Weekend realm (copy)", mode: "Survival", difficulty: "Normal", seed: "-99120034", sizeMB: 880, lastPlayed: NOW - 3 * D, version: "1.21.4", hue: 150 },
  { id: "w-6", buildId: "b-van", name: "Hardcore attempt #4", mode: "Hardcore", difficulty: "Hard", seed: "4", sizeMB: 96, lastPlayed: NOW - 12 * D, version: "1.21.4", hue: 0 },
  { id: "w-7", buildId: "b-shade", name: "Screenshot spot", mode: "Creative", difficulty: "Peaceful", seed: "777", sizeMB: 140, lastPlayed: NOW - 9 * D, version: "1.21.1", hue: 270 },
];

export const backups: Backup[] = [
  { id: "bk-1", buildId: "b-sky", createdAt: NOW - 26 * H, sizeMB: 1980, scope: "full", label: "Before brass works" },
  { id: "bk-2", buildId: "b-sky", createdAt: NOW - 8 * D, sizeMB: 560, scope: "worlds", label: "Weekly" },
  { id: "bk-3", buildId: "b-sky", createdAt: NOW - 15 * D, sizeMB: 540, scope: "worlds", label: "Weekly" },
  { id: "bk-4", buildId: "b-van", createdAt: NOW - 4 * D, sizeMB: 860, scope: "worlds", label: "Pre-raid" },
  { id: "bk-5", buildId: "b-shade", createdAt: NOW - 20 * D, sizeMB: 1200, scope: "full", label: "Clean shader setup" },
];

function genSessions(): Session[] {
  const r = rng("sessions");
  const out: Session[] = [];
  const ids = ["b-sky", "b-iron", "b-sky", "b-van", "b-hard", "b-shade"];
  for (let day = 13; day >= 0; day--) {
    const count = day === 1 ? 0 : 1 + Math.floor(r() * 2);
    for (let i = 0; i < count; i++) {
      const start = NOW - day * D - (2 + r() * 8) * H;
      out.push({
        id: `s-${day}-${i}`,
        buildId: ids[Math.floor(r() * ids.length)],
        startedAt: start,
        minutes: Math.round(20 + r() * 110),
        server: r() > 0.5 ? "Ashen SMP" : undefined,
      });
    }
  }
  return out;
}

export const sessions: Session[] = genSessions();

/* ---------------------------------------------------------------------- jobs */

export const jobs: Job[] = [
  {
    id: "j-sync", kind: "sync", title: "Syncing Hardcore S3", detail: "Ashen Order release 3.0.4 · 154 files", progress: 0.42,
    state: "running", totalMB: 820, rate: 0.022, startedAt: NOW - 90_000, buildId: "b-hard",
    effect: { type: "build-ready", buildId: "b-hard" }, doneMsg: "Hardcore S3 is ready to play",
  },
  {
    id: "j-dh", kind: "install", title: "Distant Horizons 2.3.0", detail: "Into Skyforge", progress: 0.41, state: "failed",
    totalMB: 12, rate: 0.2, startedAt: NOW - 50 * M, finishedAt: NOW - 49 * M, buildId: "b-sky",
    error: "Hash check failed, so the file was rejected. Nothing was installed.",
    effect: { type: "content-installed", buildId: "b-sky", items: [{ projectId: "p-dh", kind: "mod", name: "Distant Horizons", author: "jeseibel", version: "2.3.0", sizeKB: 8400, hue: 200 }] }, doneMsg: "Distant Horizons installed into Skyforge",
  },
  {
    id: "j-java", kind: "java", title: "Java 21 runtime", detail: "Temurin 21.0.5 · managed", progress: 1, state: "done",
    totalMB: 190, rate: 0.1, startedAt: NOW - 3 * H, finishedAt: NOW - 3 * H + 40_000,
  },
  {
    id: "j-bk", kind: "backup", title: "Backup · Skyforge", detail: "Full backup · 1.9 GB", progress: 1, state: "done",
    totalMB: 1980, rate: 0.1, startedAt: NOW - 26 * H, finishedAt: NOW - 26 * H + 60_000, buildId: "b-sky",
  },
];

/* --------------------------------------------------------------------- store */

const MODERN = ["1.21.4", "1.21.3", "1.21.1", "1.21", "1.20.6", "1.20.4", "1.20.1"];
const ALL_LOADERS: Loader[] = ["fabric", "quilt", "forge", "neoforge"];

function proj(
  id: string,
  title: string,
  author: string,
  kind: ProjectKind,
  summary: string,
  downloads: number,
  loaders: Loader[],
  categories: string[],
  hue: number,
  opts: { deps?: string[]; mc?: string[]; featured?: boolean; body?: string[] } = {},
): StoreProject {
  const r = rng(id);
  const mc = opts.mc ?? MODERN;
  let v = ver(r);
  const versions = mc.slice(0, 6).map((m, i) => {
    v = i === 0 ? v : v.replace(/\.(\d+)$/, (_, n) => `.${Math.max(0, Number(n) - 1)}`);
    return {
      id: `${id}-v${i}`,
      name: `${v}+${m}`,
      mc: [m],
      loaders,
      date: NOW - (i * 9 + Math.floor(r() * 6) + 1) * D,
      channel: (i === 0 && r() > 0.7 ? "beta" : "release") as "beta" | "release",
      sizeKB: Math.round(200 + r() * 5000),
    };
  });
  return {
    id, title, author, kind, summary, loaders, categories, hue, mc, versions,
    downloads,
    follows: Math.round(downloads / (40 + r() * 60)),
    updatedAt: versions[0]?.date ?? NOW,
    deps: opts.deps ?? [],
    featured: opts.featured,
    body: opts.body ?? [
      summary,
      `${title} is maintained by ${author} and published on Modrinth. CultForge checks every file's hash before it is written to your build, so a tampered or broken download never reaches your game.`,
    ],
  };
}

export const projects: StoreProject[] = [
  proj("p-sodium", "Sodium", "CaffeineMC", "mod", "The fastest rendering optimization mod. Big FPS gains, fewer stutters.", 68_400_000, ["fabric", "quilt", "neoforge"], ["Optimization"], 145, { featured: true }),
  proj("p-iris", "Iris Shaders", "coderbot", "mod", "Shader packs, fully compatible with Sodium.", 52_100_000, ["fabric", "quilt", "neoforge"], ["Optimization", "Decoration"], 265, { deps: ["p-sodium"], featured: true }),
  proj("p-lithium", "Lithium", "CaffeineMC", "mod", "General-purpose optimization for game logic and AI.", 38_900_000, ["fabric", "quilt", "neoforge"], ["Optimization"], 160),
  proj("p-fabricapi", "Fabric API", "modmuss50", "mod", "The core library most Fabric mods depend on.", 121_000_000, ["fabric", "quilt"], ["Library"], 40),
  proj("p-modmenu", "Mod Menu", "Prospector", "mod", "Adds a mod list with search and config screens.", 44_300_000, ["fabric", "quilt"], ["Utility"], 200, { deps: ["p-fabricapi"] }),
  proj("p-create", "Create", "simibubi", "mod", "Rotational power, contraptions and beautiful automation.", 9_800_000, ["forge", "neoforge", "fabric"], ["Technology", "Decoration"], 45, { mc: ["1.21.1", "1.20.1", "1.19.2", "1.18.2"], featured: true }),
  proj("p-farmers", "Farmer's Delight", "vectorwing", "mod", "A gentle expansion to farming and cooking.", 14_200_000, ["forge", "neoforge", "fabric"], ["Food", "Adventure"], 100, { mc: ["1.21.1", "1.20.1", "1.19.2"] }),
  proj("p-supp", "Supplementaries", "MehVahdJukaar", "mod", "Vanilla-style blocks, gadgets and small delights.", 17_600_000, ["forge", "neoforge", "fabric"], ["Decoration", "Utility"], 280, { deps: ["p-moonlight"] }),
  proj("p-moonlight", "Moonlight Lib", "MehVahdJukaar", "mod", "Shared library for MehVahdJukaar's mods.", 19_300_000, ["forge", "neoforge", "fabric"], ["Library"], 285),
  proj("p-waystones", "Waystones", "BlayTheNinth", "mod", "Teleport between waystones you've discovered.", 22_800_000, ALL_LOADERS, ["Transportation"], 215, { deps: ["p-balm"] }),
  proj("p-balm", "Balm", "BlayTheNinth", "mod", "Abstraction layer used by BlayTheNinth's mods.", 24_000_000, ALL_LOADERS, ["Library"], 220),
  proj("p-jade", "Jade", "Snownee", "mod", "Shows what you're looking at, with mod-aware details.", 31_500_000, ALL_LOADERS, ["Utility"], 30),
  proj("p-xaero", "Xaero's Minimap", "xaero96", "mod", "A minimap that keeps the vanilla feel.", 28_700_000, ALL_LOADERS, ["Utility", "Adventure"], 120),
  proj("p-dh", "Distant Horizons", "jeseibel", "mod", "Level-of-detail rendering for enormous view distances.", 6_900_000, ["fabric", "forge", "neoforge"], ["Optimization", "Decoration"], 230),
  proj("p-voice", "Simple Voice Chat", "henkelmax", "mod", "Proximity voice chat for servers and LAN.", 26_100_000, ALL_LOADERS, ["Social"], 20),
  proj("p-entity", "Entity Culling", "tr7zw", "mod", "Skips rendering entities you can't see.", 21_400_000, ALL_LOADERS, ["Optimization"], 175),
  proj("p-comp", "Complementary Reimagined", "EminGT", "shader", "Balanced, fast shaders that keep the vanilla look.", 12_600_000, [], ["Realistic", "Vanilla-like"], 210, { featured: true }),
  proj("p-bsl", "BSL Shaders", "CaptTatsu", "shader", "Bright, colorful shaders with volumetric light.", 9_200_000, [], ["Fantasy"], 30),
  proj("p-photon", "Photon", "SixthSurge", "shader", "Cinematic lighting with a focus on sky and clouds.", 3_100_000, [], ["Realistic", "Cinematic"], 260),
  proj("p-fresh", "Fresh Animations", "FreshLX", "resourcepack", "Lively mob animations, no mods required.", 15_800_000, [], ["Animations"], 95),
  proj("p-stay", "Stay True", "Haubna", "resourcepack", "Vanilla textures, refined with care.", 4_400_000, [], ["Vanilla-like"], 40),
  proj("p-terralith", "Terralith", "Stardust Labs", "datapack", "Nearly 100 new biomes, all from vanilla blocks.", 9_900_000, [], ["Worldgen"], 140, { featured: true }),
  proj("p-incendium", "Incendium", "Stardust Labs", "datapack", "A complete overhaul of the Nether.", 3_800_000, [], ["Worldgen", "Adventure"], 15),
  proj("p-fo", "Fabulously Optimized", "robotkoer", "modpack", "Performance pack that still feels like vanilla.", 18_200_000, ["fabric"], ["Optimization", "Lightweight"], 150, { mc: ["1.21.4", "1.21.1", "1.20.1"], featured: true }),
  proj("p-skyb", "Skybound Odyssey", "Lumen Collective", "modpack", "Quest-driven sky islands with light tech and magic.", 410_000, ["neoforge"], ["Adventure", "Quests"], 330, { mc: ["1.21.1"] }),
  proj("p-steam", "Steamworks Frontier", "ironclad", "modpack", "Create-centered industry with trains and trade routes.", 920_000, ["forge"], ["Technology", "Multiplayer"], 35, { mc: ["1.20.1"] }),
];

/* ------------------------------------------------------------------ social */

export const friends: Friend[] = [
  { id: "f-kairo", name: "Kairo", handle: "kairo", presence: "playing", hue: 200, guildTag: "ASH", activity: { buildName: "Iron & Steam", server: "Ashen SMP", serverId: "s-ash", since: NOW - 42 * M } },
  { id: "f-mira", name: "Mira", handle: "mira.exe", presence: "playing", hue: 320, guildTag: "ASH", activity: { buildName: "Hardcore S3", server: "Hardcore S3", serverId: "s-hard", since: NOW - 100 * M } },
  { id: "f-sable", name: "Sable", handle: "sable", presence: "playing", hue: 160, activity: { buildName: "Fabulously Optimized", since: NOW - 18 * M } },
  { id: "f-juno", name: "Juno", handle: "junebug", presence: "online", hue: 50, guildTag: "TDE" },
  { id: "f-bram", name: "Bram", handle: "bramble", presence: "online", hue: 100, guildTag: "ASH" },
  { id: "f-quill", name: "Quill", handle: "quill", presence: "away", hue: 260 },
  { id: "f-orin", name: "Orin", handle: "orin", presence: "offline", hue: 10, lastSeen: NOW - 3 * H },
  { id: "f-pell", name: "Pell", handle: "pellet", presence: "offline", hue: 230, lastSeen: NOW - 2 * D },
  { id: "f-rook", name: "Rook", handle: "rook", presence: "offline", hue: 0, lastSeen: NOW - 6 * D, guildTag: "ASH" },
  { id: "f-lux", name: "Lux", handle: "luxe", presence: "offline", hue: 290, lastSeen: NOW - 13 * D },
];

export const requests: FriendRequest[] = [
  { id: "r-1", name: "Tamsin", handle: "tamsin", hue: 30, direction: "in", at: NOW - 3 * H, mutual: 3 },
  { id: "r-2", name: "Ezra", handle: "ezra.dev", hue: 180, direction: "in", at: NOW - 1 * D, mutual: 1 },
  { id: "r-3", name: "Wren", handle: "wren", hue: 120, direction: "out", at: NOW - 2 * D },
];

export const notices: Notice[] = [
  { id: "n-1", kind: "invite", title: "Lumen Collective invited you", body: "A 64-member building guild. Invited by Juno.", at: NOW - 25 * M, read: false, cta: { label: "Review", action: "open-guilds" } },
  { id: "n-2", kind: "update", title: "Iron & Steam 4.2 is out", body: "The Ashen Order published a new release. Your build is already up to date.", at: NOW - 5 * H, read: false, cta: { label: "Open build", action: "open-build", target: "b-iron" } },
  { id: "n-3", kind: "social", title: "Kairo is playing on Ashen SMP", body: "Iron & Steam · 42 minutes in", at: NOW - 42 * M, read: false, cta: { label: "Join", action: "join-friend", target: "f-kairo" } },
  { id: "n-4", kind: "system", title: "3 mod updates for Skyforge", body: "Sodium, Jade and one more have new versions.", at: NOW - 8 * H, read: true, cta: { label: "Review", action: "review-updates", target: "b-sky" } },
  { id: "n-5", kind: "system", title: "Java 21 runtime installed", body: "Builds on Minecraft 1.20.5 and newer will use it automatically.", at: NOW - 3 * H, read: true },
];

export const threads: DmThread[] = [
  {
    id: "t-kairo", friendId: "f-kairo", unread: 2, messages: [
      { id: "m1", from: "them", text: "you on tonight?", at: NOW - 70 * M },
      { id: "m2", from: "me", text: "after dinner, need to finish the brass line first", at: NOW - 66 * M },
      { id: "m3", from: "them", text: "bring diamonds, raid is at 8", at: NOW - 12 * M },
      { id: "m4", from: "them", text: "also sync hardcore, 3.0.4 dropped", at: NOW - 11 * M },
    ],
  },
  {
    id: "t-mira", friendId: "f-mira", unread: 0, messages: [
      { id: "m5", from: "them", text: "day 41 and still alive 😤", at: NOW - 5 * H },
      { id: "m6", from: "me", text: "don't jinx it", at: NOW - 5 * H + 60_000 },
    ],
  },
  {
    id: "t-juno", friendId: "f-juno", unread: 0, messages: [
      { id: "m7", from: "them", text: "sent you a Lumen invite, they're doing a cathedral build", at: NOW - 30 * M },
    ],
  },
];

/* -------------------------------------------------------------------- guilds */

export const guilds: Guild[] = [
  {
    id: "g-ash", name: "Ashen Order", tag: "ASH", motto: "Build loud. Raid louder.", level: 14, xp: 68_400, xpNext: 80_000,
    members: 128, online: 23, hues: [16, 270], role: "Officer", founded: NOW - 410 * D, channels: ["general", "builds", "raids", "trading", "screenshots"],
    canPublish: true, canPublishPublic: false,
    discordSource: "112233445566778899",
    topics: { general: "Say hi, plan raids, share wins.", builds: "Show off what you made. Screenshots welcome.", raids: "Friday 20:00 UTC. Sign up in the event.", trading: "Diamonds for brass. No scams." },
  },
  {
    id: "g-tide", name: "Tidewardens", tag: "TDE", motto: "Ocean monuments, one sponge at a time.", level: 6, xp: 9_100, xpNext: 15_000,
    members: 41, online: 6, hues: [190, 230], role: "Member", founded: NOW - 120 * D, channels: ["general", "expeditions"],
  },
];

export const posts: GuildPost[] = [
  { id: "gp-1", guildId: "g-ash", kind: "news", title: "Iron & Steam 4.2 is live", body: "New brass tier, faster belts and a fix for the train desync. Sync before tonight's raid; it takes about two minutes.", author: "Vex", at: NOW - 5 * H, pinned: true, tag: "Release" },
  { id: "gp-2", guildId: "g-ash", kind: "event", title: "Raid: Nether Fortress", body: "Bring fire resistance and a backup set. Meet at the east portal.", author: "Kairo", at: NOW - 20 * H, startsAt: NOW + 6 * H + 20 * M, going: 18, rsvp: false, tag: "Raid" },
  { id: "gp-3", guildId: "g-ash", kind: "event", title: "Season 3 kickoff", body: "New world, new map, one life. Opening ceremony at spawn.", author: "Vex", at: NOW - 2 * D, startsAt: NOW + 2 * D + 3 * H, going: 47, rsvp: true, tag: "Season" },
  { id: "gp-4", guildId: "g-ash", kind: "news", title: "Build contest results", body: "Mira's floating cathedral takes first. Screenshots are up in #screenshots.", author: "Vex", at: NOW - 2 * D - 4 * H, tag: "Community" },
  { id: "gp-5", guildId: "g-ash", kind: "news", title: "Maintenance on Sunday", body: "Ashen SMP restarts at 10:00 UTC for about 20 minutes.", author: "Kairo", at: NOW - 3 * D, tag: "Server" },
  { id: "gp-6", guildId: "g-tide", kind: "news", title: "Monument sweep this weekend", body: "We're clearing the three monuments near the reef. Sponges are shared.", author: "Marin", at: NOW - 1 * D, pinned: true, tag: "Expedition" },
  { id: "gp-7", guildId: "g-tide", kind: "event", title: "Reef expedition", body: "Boats leave from the lighthouse.", author: "Marin", at: NOW - 1 * D, startsAt: NOW + 1 * D + 2 * H, going: 9, rsvp: false, tag: "Expedition" },
];

const MEMBER_NAMES: [string, number, GuildMember["role"]][] = [
  ["Vex", 15, "Leader"], ["Kairo", 200, "Officer"], ["Nova", 18, "Officer"], ["Mira", 320, "Member"], ["Bram", 100, "Member"],
  ["Rook", 0, "Member"], ["Juniper", 80, "Member"], ["Nyx", 280, "Member"], ["Orla", 40, "Member"], ["Pike", 210, "Member"],
  ["Quinn", 140, "Member"], ["Sorrel", 60, "Member"], ["Thane", 240, "Member"], ["Ives", 190, "Member"],
];

function genMembers(): GuildMember[] {
  const r = rng("members");
  const presence: GuildMember["presence"][] = ["playing", "online", "online", "away", "offline", "offline"];
  const ash = MEMBER_NAMES.map(([name, hue, role], i) => ({
    id: `gm-${i}`,
    guildId: "g-ash",
    name,
    hue,
    role,
    presence: name === "Kairo" || name === "Mira" ? "playing" : name === "Nova" ? "online" : presence[Math.floor(r() * presence.length)],
    xp: Math.round(1200 + r() * 9800 + (role === "Leader" ? 4000 : 0)),
    joinedAt: NOW - Math.round((20 + r() * 380) * D),
    me: name === "Nova",
  })) as GuildMember[];
  const tide = ["Marin", "Nova", "Juno", "Coral", "Fen", "Skerry"].map((name, i) => ({
    id: `gt-${i}`,
    guildId: "g-tide",
    name,
    hue: (i * 47 + 180) % 360,
    role: (i === 0 ? "Leader" : "Member") as GuildMember["role"],
    presence: (["online", "online", "online", "offline", "away", "offline"] as const)[i],
    xp: Math.round(400 + r() * 3000),
    joinedAt: NOW - Math.round((10 + r() * 100) * D),
    me: name === "Nova",
  }));
  return [...ash, ...tide];
}

export const members: GuildMember[] = genMembers();

export const chat: ChatMsg[] = [
  { id: "c1", guildId: "g-ash", channel: "general", author: "Vex", hue: 15, text: "4.2 is up, please sync before the raid", at: NOW - 5 * H },
  { id: "c2", guildId: "g-ash", channel: "general", author: "Bram", hue: 100, text: "synced, belts are so much faster now", at: NOW - 4 * H },
  { id: "c3", guildId: "g-ash", channel: "general", author: "Mira", hue: 320, text: "day 41 on hardcore. nobody talk to me about creepers", at: NOW - 3 * H },
  { id: "c4", guildId: "g-ash", channel: "general", author: "Kairo", hue: 200, text: "@Nova you coming to the fortress tonight?", at: NOW - 40 * M },
  { id: "c5", guildId: "g-ash", channel: "general", author: "Rook", hue: 0, text: "I'll bring the fire res potions", at: NOW - 35 * M },
  { id: "c6", guildId: "g-ash", channel: "general", author: "Kairo", hue: 200, text: "perfect. east portal, 8pm", at: NOW - 34 * M },
  { id: "c7", guildId: "g-ash", channel: "raids", author: "Kairo", hue: 200, text: "Fortress raid roster is pinned. 18 confirmed.", at: NOW - 20 * H },
  { id: "c8", guildId: "g-ash", channel: "builds", author: "Vex", hue: 15, text: "Hardcore S3 3.0.4: Nether rebalance + new grave mod", at: NOW - 2 * H },
  { id: "c9", guildId: "g-ash", channel: "trading", author: "Nyx", hue: 280, text: "WTS 4 stacks brass, DM me", at: NOW - 6 * H },
  { id: "c10", guildId: "g-tide", channel: "general", author: "Marin", hue: 180, text: "Boats at the lighthouse tomorrow!", at: NOW - 1 * D },
  { id: "c11", guildId: "g-tide", channel: "general", author: "Juno", hue: 50, text: "bringing 3 stacks of prismarine", at: NOW - 20 * H },
];

export const releases: GuildRelease[] = [
  { id: "gr-iron", guildId: "g-ash", buildId: "b-iron", name: "Iron & Steam", version: "4.2.0", mc: "1.20.1", loader: "forge", sizeMB: 6820, publishedAt: NOW - 5 * H, mods: 214, files: 236, hues: [32, 195], changelog: ["New brass tier with faster belts", "Fixed train desync on chunk borders", "Updated Create to 0.5.1j"], icon: art("icon", [32, 195], "IS"), banner: art("banner", [32, 195], ""), tagline: "The Ashen Order's industrial pack", content: releaseContentOf("b-iron") },
  { id: "gr-hard", guildId: "g-ash", buildId: "b-hard", name: "Hardcore S3", version: "3.0.4", mc: "1.21.1", loader: "neoforge", sizeMB: 3900, publishedAt: NOW - 2 * H, mods: 154, files: 171, hues: [355, 268], changelog: ["Nether difficulty rebalance", "Added a graves mod", "Removed two client-side lag sources"], icon: art("icon", [355, 268], "H3"), banner: art("banner", [355, 268], ""), content: releaseContentOf("b-hard") },
  { id: "gr-sky", guildId: "g-ash", name: "Skyblock Trials", version: "1.1.0", mc: "1.21.1", loader: "fabric", sizeMB: 640, publishedAt: NOW - 12 * D, mods: 48, files: 55, hues: [190, 40], changelog: ["Trial chambers in the void", "New quest book"], icon: art("icon", [190, 40], "ST") },
  { id: "gr-tide", guildId: "g-tide", name: "Tidewarden Pack", version: "2.0.0", mc: "1.21.4", loader: "fabric", sizeMB: 1120, publishedAt: NOW - 6 * D, mods: 61, files: 70, hues: [190, 230], changelog: ["Ocean worldgen overhaul", "Boats with storage"], icon: "https://cdn.invalid/tidewarden/icon.png" },
];

/* ------------------------------------------------------------------- servers */

function hist(seed: string, base: number) {
  const r = rng(seed);
  return Array.from({ length: 24 }, () => Math.max(1, Math.round(base * (0.5 + r()))));
}

export const servers: Server[] = [
  { id: "s-ash", name: "Ashen SMP", address: "smp.ashenorder.gg", scope: "guild", guildId: "g-ash", region: "EU West", ping: 38, players: 21, max: 80, status: "online", buildId: "b-iron", releaseId: "gr-iron", mc: "1.20.1", loader: "forge", tags: ["Create", "Economy"], motd: "Season 2 · the trains are back", favorite: true, history: hist("s-ash", 20), hue: 20 },
  { id: "s-hard", name: "Hardcore S3", address: "hc.ashenorder.gg", scope: "guild", guildId: "g-ash", region: "EU West", ping: 41, players: 9, max: 40, status: "online", buildId: "b-hard", releaseId: "gr-hard", mc: "1.21.1", loader: "neoforge", tags: ["Hardcore", "One life"], motd: "Day 41 · 12 survivors left", favorite: false, history: hist("s-hard", 10), hue: 350 },
  { id: "s-trial", name: "Skyblock Trials", address: "trials.ashenorder.gg", scope: "guild", guildId: "g-ash", region: "EU West", ping: 44, players: 3, max: 24, status: "online", releaseId: "gr-sky", mc: "1.21.1", loader: "fabric", tags: ["Skyblock"], motd: "Void trials · weekly reset", favorite: false, history: hist("s-trial", 4), hue: 190 },
  { id: "s-tide", name: "Tidewardens Reef", address: "reef.tidewardens.net", scope: "guild", guildId: "g-tide", region: "US East", ping: 112, players: 4, max: 30, status: "online", releaseId: "gr-tide", mc: "1.21.4", loader: "fabric", tags: ["Ocean"], motd: "Expedition tomorrow", favorite: false, history: hist("s-tide", 5), hue: 200 },
  { id: "s-coop", name: "Skyforge Co-op", address: "nova.cultforge.link", scope: "personal", region: "Tunnel", ping: 24, players: 2, max: 6, status: "starting", buildId: "b-sky", mc: "1.21.4", loader: "fabric", tags: ["Co-op"], motd: "Nova's sky islands", favorite: true, history: hist("s-coop", 2), hue: 18 },
  { id: "s-week", name: "Weekend Realm", address: "192.168.1.40:25565", scope: "personal", region: "LAN", ping: 2, players: 0, max: 8, status: "offline", buildId: "b-van", mc: "1.21.4", loader: "vanilla", tags: ["LAN"], motd: "Back on Saturday", favorite: false, history: hist("s-week", 1), hue: 150 },
  { id: "s-lumen", name: "Lumen Survival", address: "play.lumen.gg", scope: "public", region: "EU Central", ping: 52, players: 318, max: 500, status: "online", buildId: "b-van", mc: "1.21.4", loader: "vanilla", tags: ["Survival", "Towns"], motd: "Cathedral build event this week", favorite: false, history: hist("s-lumen", 300), hue: 45 },
  { id: "s-drift", name: "Driftwood Skyblock", address: "mc.driftwood.net", scope: "public", region: "US West", ping: 148, players: 96, max: 200, status: "online", mc: "1.21.1", loader: "fabric", tags: ["Skyblock", "Economy"], motd: "New island tier unlocked", favorite: false, history: hist("s-drift", 90), hue: 30 },
];

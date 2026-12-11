#!/usr/bin/env node
/**
 * Build latest.json (the Tauri updater feed) from a GitHub release's signed
 * assets and upload it to that release. Ported from v2.
 *
 *   node scripts/publish-latest-json.mjs --tag v3.0.0 [--notes "..."] [--dry-run]
 *
 * Needs `gh` signed in (GH_TOKEN in CI). Repo: CULTFORGE_GITHUB_REPO, default
 * cultforge/launcher (the repo the app's GitHub endpoint reads).
 *
 * Windows: the MSI stays the default artifact (`windows-x86_64`, what v2's feed
 * served, so MSI installs upgrade in place); installs made with the NSIS
 * setup.exe get the NSIS build via `windows-x86_64-nsis`.
 */
import { execFileSync } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const REPO = process.env.CULTFORGE_GITHUB_REPO || "cultforge/launcher";

const argv = process.argv.slice(2);
const opt = (name) => {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : null;
};
const rawTag = String(opt("--tag") || "").trim();
if (!rawTag) throw new Error("--tag is required (e.g. v3.0.0)");
const tag = rawTag.startsWith("v") ? rawTag : `v${rawTag}`;
const version = tag.slice(1);
const dryRun = argv.includes("--dry-run");

const gh = (args, opts = {}) => execFileSync("gh", args, { encoding: "utf8", maxBuffer: 4 * 1024 * 1024, stdio: ["ignore", "pipe", "inherit"], ...opts });
const release = JSON.parse(gh(["release", "view", tag, "--repo", REPO, "--json", "assets,name"]));
const assets = release.assets ?? [];
const byName = new Map(assets.map((a) => [a.name, a]));
const signed = (re) => assets.find((a) => re.test(a.name) && !a.name.endsWith(".sig") && byName.has(`${a.name}.sig`));

const msi = signed(/\.msi$/i);
const nsis = signed(/-setup\.exe$/i);
const appImage = signed(/\.AppImage$/i);
const mac = signed(/\.app\.tar\.gz$/i);
if (!msi) throw new Error(`No signed Windows MSI (.msi + .msi.sig) on ${tag}. Refusing to publish latest.json.`);

const picks = [
  ["windows-x86_64", msi],
  ["windows-x86_64-msi", msi],
  ["windows-x86_64-nsis", nsis],
  ["linux-x86_64", appImage],
  [/x64|x86_64|amd64/i.test(mac?.name ?? "") ? "darwin-x86_64" : "darwin-aarch64", mac],
].filter(([, a]) => a);

const platforms = {};
for (const [platform, asset] of picks) {
  const sig = byName.get(`${asset.name}.sig`);
  const signature = gh(["api", "-H", "Accept: application/octet-stream", sig.apiUrl.replace(/^https:\/\/api\.github\.com\//, "")]).trim();
  platforms[platform] = { signature, url: `https://github.com/${REPO}/releases/download/${tag}/${asset.name}` };
}

const latest = {
  version,
  notes: opt("--notes") || release.name || `CultForge ${version}`,
  pub_date: new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
  platforms,
};
const outDir = path.join(ROOT, "dist-release");
await mkdir(outDir, { recursive: true });
const outPath = path.join(outDir, "latest.json");
await writeFile(outPath, `${JSON.stringify(latest, null, 2)}\n`, "utf8");
console.log(`Wrote ${outPath} (${Object.keys(platforms).join(", ")})`);

if (dryRun) {
  console.log("Dry run, not uploading.");
} else {
  gh(["release", "upload", tag, outPath, "--repo", REPO, "--clobber"], { stdio: "inherit" });
  console.log(`Uploaded https://github.com/${REPO}/releases/download/${tag}/latest.json`);
}

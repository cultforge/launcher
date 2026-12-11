#!/usr/bin/env node
/**
 * Download the pinned companion binaries into src-tauri/resources/ and check
 * their SHA-256 (same release assets v2 ships). Windows helpers are switched
 * from the console to the GUI subsystem so they never flash a console window.
 *
 *   node scripts/fetch-companions.mjs [--platform windows-x86_64|linux-x86_64|macos-arm64]
 *
 * The helper itself (client.exe / client) is built from sidecar/ by
 * scripts/freeze-sidecar.py, not downloaded.
 */
import { createHash } from "node:crypto";
import { chmod, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const RES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "src-tauri", "resources");
const SCANNER = "https://github.com/cultforge/mc-scanner/releases/download/v0.1.0";
const BROKER = "https://github.com/cultforge/launcher/releases/download/broker-v0.1.0";

const PINS = {
  "windows-x86_64": [
    { url: `${SCANNER}/scanner.exe`, name: "scanner.exe", sha256: "6f2270951d819b836e485a88710ab6a52cf99410326c4829d07151f930d442d8" },
    { url: `${BROKER}/ctfgbroker.exe`, name: "ctfgbroker.exe", sha256: "e67f157a998eb0e763e70d05622d0e5ef8be747a8e1d328efbb331535604035b" },
  ],
  "linux-x86_64": [{ url: `${SCANNER}/scanner-linux-x86_64`, name: "scanner", sha256: "2475976ecfc61220800c9358c0f7fe352a682042209e4b3f5d6d496cc0e14783" }],
  "macos-arm64": [{ url: `${SCANNER}/scanner-macos-arm64`, name: "scanner", sha256: "d62a720ffccebe74605fd26b370b3e914f42a623b16e6f02cead80a51ad08f96" }],
};

/** PE OptionalHeader.Subsystem (PE header + 0x5C): console (3) -> GUI (2). */
function guiSubsystem(buf) {
  const pe = buf.readUInt32LE(0x3c);
  if (buf.toString("latin1", 0, 2) !== "MZ" || buf.toString("latin1", pe, pe + 4) !== "PE\0\0") throw new Error("not a PE file");
  if (buf.readUInt16LE(pe + 0x5c) === 3) buf.writeUInt16LE(2, pe + 0x5c);
}

const arg = process.argv.indexOf("--platform");
const platform =
  arg > 0 ? process.argv[arg + 1] : process.platform === "win32" ? "windows-x86_64" : process.platform === "linux" ? "linux-x86_64" : `macos-${process.arch === "arm64" ? "arm64" : "x86_64"}`;
const pins = PINS[platform];
if (!pins) throw new Error(`No pinned companions for ${platform}`);

await mkdir(RES, { recursive: true });
for (const { url, name, sha256 } of pins) {
  const res = await fetch(url, { headers: { "User-Agent": "CultForge-Companions-Fetch" } });
  if (!res.ok) throw new Error(`GET ${url} -> ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  const got = createHash("sha256").update(buf).digest("hex");
  if (got !== sha256) throw new Error(`${name}: SHA-256 ${got} does not match the pinned ${sha256}`);
  if (name.endsWith(".exe")) guiSubsystem(buf);
  const dest = path.join(RES, name);
  await writeFile(dest, buf);
  if (!name.endsWith(".exe")) await chmod(dest, 0o755);
  console.log(`${name} <- ${url} (sha256 ok)`);
}

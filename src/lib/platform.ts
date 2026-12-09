/** Desktop platform, from the webview's user agent (same answer in the browser preview). */
const ua = typeof navigator === "undefined" ? "" : `${navigator.userAgent} ${navigator.platform ?? ""}`;

export const isMac = /Mac|iPhone|iPad/i.test(ua);
export const isLinux = !isMac && /Linux|X11/i.test(ua);
export const isWindows = !isMac && !isLinux;
export const platformName = isMac ? "macOS" : isLinux ? "Linux" : "Windows";

/** Where CultForge keeps its data on this platform (display only). */
export const dataDirLabel = isMac ? "~/Library/Application Support/CultForge" : isLinux ? "~/.local/share/CultForge" : "%APPDATA%\\CultForge";

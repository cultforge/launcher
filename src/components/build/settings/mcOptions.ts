/**
 * What we know about vanilla options.txt: labels, groups, controls and the
 * vanilla defaults (1.20–1.21). Keys the file doesn't have aren't shown, so
 * older and newer versions only see what they actually use.
 */

export type OptControl =
  | { kind: "toggle" }
  | { kind: "choice"; options: { value: string; label: string }[] }
  | {
      kind: "slider";
      /** Slider range in display units. */
      min: number;
      max: number;
      step: number;
      /** File value → display units, and back. Identity when omitted. */
      toDisplay?: (file: number) => number;
      toFile?: (display: number) => string;
      format?: (display: number) => string;
    };

export interface McOption {
  key: string;
  label: string;
  group: McGroup;
  /** Vanilla default as written in options.txt (unquoted). */
  def: string;
  hint?: string;
  control: OptControl;
}

export type McGroup = "video" | "quality" | "controls" | "sound" | "chat" | "access" | "other";

export const MC_GROUPS: { id: McGroup; label: string }[] = [
  { id: "video", label: "Video" },
  { id: "quality", label: "Quality and effects" },
  { id: "controls", label: "Mouse and movement" },
  { id: "sound", label: "Sound" },
  { id: "chat", label: "Chat" },
  { id: "access", label: "Accessibility" },
  { id: "other", label: "Other" },
];

const pct = (v: number) => `${Math.round(v)}%`;
const unit = (scale: number, digits = 2) => ({
  toDisplay: (f: number) => f * scale,
  toFile: (d: number) => (d / scale).toFixed(digits),
  format: pct,
});
const percent = (min = 0, max = 100, step = 1) => ({ kind: "slider" as const, min, max, step, ...unit(100) });
const toggle = { kind: "toggle" as const };
const choice = (...options: [string, string][]) => ({ kind: "choice" as const, options: options.map(([value, label]) => ({ value, label })) });

const opt = (key: string, label: string, group: McGroup, def: string, control: OptControl, hint?: string): McOption => ({ key, label, group, def, control, hint });

export const MC_OPTIONS: McOption[] = [
  /* video */
  opt("renderDistance", "Render distance", "video", "12", { kind: "slider", min: 2, max: 32, step: 1, format: (v) => `${v} chunks` }, "How far you can see. The biggest hit on FPS."),
  opt("simulationDistance", "Simulation distance", "video", "12", { kind: "slider", min: 5, max: 32, step: 1, format: (v) => `${v} chunks` }, "How far away mobs and machines keep running."),
  opt("maxFps", "Max framerate", "video", "120", { kind: "slider", min: 10, max: 260, step: 10, format: (v) => (v >= 260 ? "Unlimited" : `${v} fps`) }),
  opt("enableVsync", "VSync", "video", "true", toggle, "Locks FPS to the monitor's refresh rate."),
  opt("fov", "Field of view", "video", "0.0", {
    kind: "slider",
    min: 30,
    max: 110,
    step: 1,
    toDisplay: (f) => Math.round(70 + f * 40),
    toFile: (d) => String((d - 70) / 40),
    format: (v) => (v === 70 ? "Normal" : v === 110 ? "Quake Pro" : `${v}°`),
  }),
  opt("guiScale", "GUI scale", "video", "0", { kind: "slider", min: 0, max: 6, step: 1, format: (v) => (v === 0 ? "Auto" : `${v}×`) }),
  opt("gamma", "Brightness", "video", "0.5", { kind: "slider", min: 0, max: 100, step: 1, ...unit(100), format: (v) => (v === 0 ? "Moody" : v === 100 ? "Bright" : pct(v)) }),
  opt("fullscreen", "Fullscreen (in game)", "video", "false", toggle),
  opt("bobView", "View bobbing", "video", "true", toggle),
  opt("attackIndicator", "Attack indicator", "video", "1", choice(["0", "Off"], ["1", "Crosshair"], ["2", "Hotbar"])),
  opt("showAutosaveIndicator", "Autosave indicator", "video", "true", toggle),
  opt("menuBackgroundBlurriness", "Menu background blur", "video", "5", { kind: "slider", min: 0, max: 10, step: 1 }),

  /* quality */
  opt("graphicsMode", "Graphics", "quality", "1", choice(["0", "Fast"], ["1", "Fancy"], ["2", "Fabulous!"])),
  opt("fancyGraphics", "Fancy graphics", "quality", "true", toggle),
  opt("renderClouds", "Clouds", "quality", "true", choice(["true", "Fancy"], ["fast", "Fast"], ["false", "Off"])),
  opt("cloudRange", "Cloud distance", "quality", "128", { kind: "slider", min: 2, max: 128, step: 1, format: (v) => `${v} chunks` }),
  opt("particles", "Particles", "quality", "0", choice(["0", "All"], ["1", "Decreased"], ["2", "Minimal"])),
  opt("ao", "Smooth lighting", "quality", "true", toggle),
  opt("prioritizeChunkUpdates", "Chunk builder", "quality", "0", choice(["0", "Threaded"], ["1", "Semi blocking"], ["2", "Fully blocking"])),
  opt("biomeBlendRadius", "Biome blend", "quality", "2", { kind: "slider", min: 0, max: 7, step: 1, format: (v) => (v === 0 ? "Off" : `${v * 2 + 1}×${v * 2 + 1}`) }),
  opt("entityShadows", "Entity shadows", "quality", "true", toggle),
  opt("entityDistanceScaling", "Entity distance", "quality", "1.0", percent(50, 500, 25)),
  opt("mipmapLevels", "Mipmap levels", "quality", "4", { kind: "slider", min: 0, max: 4, step: 1 }),
  opt("fovEffectScale", "FOV effects", "quality", "1.0", percent()),
  opt("screenEffectScale", "Distortion effects", "quality", "1.0", percent()),
  opt("darknessEffectScale", "Darkness pulsing", "quality", "1.0", percent()),
  opt("damageTiltStrength", "Damage tilt", "quality", "1.0", percent()),
  opt("glintSpeed", "Glint speed", "quality", "0.5", percent()),
  opt("glintStrength", "Glint strength", "quality", "0.75", percent()),

  /* controls */
  opt("mouseSensitivity", "Mouse sensitivity", "controls", "0.5", { kind: "slider", min: 0, max: 200, step: 1, ...unit(200, 4), format: (v) => (v === 0 ? "*yawn*" : v === 200 ? "HYPERSPEED!!!" : pct(v)) }),
  opt("rawMouseInput", "Raw input", "controls", "true", toggle),
  opt("invertYMouse", "Invert mouse", "controls", "false", toggle),
  opt("mouseWheelSensitivity", "Scroll sensitivity", "controls", "1.0", { kind: "slider", min: 0.01, max: 10, step: 0.01, format: (v) => v.toFixed(2) }),
  opt("discrete_mouse_scroll", "Discrete scrolling", "controls", "false", toggle),
  opt("autoJump", "Auto-jump", "controls", "false", toggle),
  opt("toggleCrouch", "Sneak", "controls", "false", choice(["false", "Hold"], ["true", "Toggle"])),
  opt("toggleSprint", "Sprint", "controls", "false", choice(["false", "Hold"], ["true", "Toggle"])),
  opt("operatorItemsTab", "Operator items tab", "controls", "false", toggle),
  opt("mainHand", "Main hand", "controls", "right", choice(["left", "Left"], ["right", "Right"])),

  /* sound */
  opt("soundCategory_master", "Master volume", "sound", "1.0", percent()),
  opt("soundCategory_music", "Music", "sound", "1.0", percent()),
  opt("soundCategory_record", "Jukebox / note blocks", "sound", "1.0", percent()),
  opt("soundCategory_weather", "Weather", "sound", "1.0", percent()),
  opt("soundCategory_block", "Blocks", "sound", "1.0", percent()),
  opt("soundCategory_hostile", "Hostile creatures", "sound", "1.0", percent()),
  opt("soundCategory_neutral", "Friendly creatures", "sound", "1.0", percent()),
  opt("soundCategory_player", "Players", "sound", "1.0", percent()),
  opt("soundCategory_ambient", "Ambient / environment", "sound", "1.0", percent()),
  opt("soundCategory_voice", "Voice / speech", "sound", "1.0", percent()),
  opt("showSubtitles", "Show subtitles", "sound", "false", toggle),
  opt("directionalAudio", "Directional audio", "sound", "false", toggle),

  /* chat */
  opt("chatVisibility", "Chat", "chat", "0", choice(["0", "Shown"], ["1", "Commands only"], ["2", "Hidden"])),
  opt("chatColors", "Colors", "chat", "true", toggle),
  opt("chatLinks", "Web links", "chat", "true", toggle),
  opt("chatLinksPrompt", "Prompt on links", "chat", "true", toggle),
  opt("chatOpacity", "Text opacity", "chat", "1.0", percent(10)),
  opt("textBackgroundOpacity", "Text background opacity", "chat", "0.5", percent()),
  opt("chatScale", "Text size", "chat", "1.0", percent()),
  opt("chatLineSpacing", "Line spacing", "chat", "0.0", percent()),
  opt("chatDelay", "Chat delay", "chat", "0.0", { kind: "slider", min: 0, max: 6, step: 0.1, format: (v) => (v === 0 ? "None" : `${v.toFixed(1)} s`) }),
  opt("chatWidth", "Width", "chat", "1.0", percent()),
  opt("chatHeightFocused", "Focused height", "chat", "1.0", percent()),
  opt("chatHeightUnfocused", "Unfocused height", "chat", "0.4375", percent()),
  opt("onlyShowSecureChat", "Only show secure chat", "chat", "false", toggle),
  opt("hideMatchedNames", "Hide matched names", "chat", "true", toggle),

  /* accessibility */
  opt("narrator", "Narrator", "access", "0", choice(["0", "Off"], ["1", "All"], ["2", "Chat"], ["3", "System"])),
  opt("highContrast", "High contrast", "access", "false", toggle),
  opt("darkMojangStudiosBackground", "Monochrome logo", "access", "false", toggle),
  opt("hideLightningFlashes", "Hide lightning flashes", "access", "false", toggle),
  opt("panoramaScrollSpeed", "Panorama speed", "access", "1.0", percent(0, 100)),
  opt("notificationDisplayTime", "Notification time", "access", "1.0", { kind: "slider", min: 0.5, max: 10, step: 0.5, format: (v) => `${v}×` }),

  /* other */
  opt("pauseOnLostFocus", "Pause when unfocused", "other", "true", toggle),
  opt("advancedItemTooltips", "Advanced tooltips", "other", "false", toggle, "Same as F3 + H."),
  opt("heldItemTooltips", "Held item names", "other", "true", toggle),
  opt("reducedDebugInfo", "Reduced debug info", "other", "false", toggle),
  opt("hideServerAddress", "Hide server address", "other", "false", toggle),
  opt("skipMultiplayerWarning", "Skip multiplayer warning", "other", "false", toggle),
  opt("realmsNotifications", "Realms notifications", "other", "true", toggle),
  opt("allowServerListing", "Allow server listings", "other", "true", toggle),
  opt("useNativeTransport", "Native network transport", "other", "true", toggle),
  opt("syncChunkWrites", "Sync chunk writes", "other", "true", toggle, "Safer saves, slower on some disks."),
];

export const MC_OPTION = new Map(MC_OPTIONS.map((o) => [o.key, o]));

/** Keys stored as quoted strings in options.txt. */
export const QUOTED_KEYS = new Set(["renderClouds", "mainHand", "lang", "soundDevice", "tutorialStep", "fullscreenResolution"]);

/* ------------------------------------------------------------------ keybinds */

export const VANILLA_KEYS: Record<string, string> = {
  "key.attack": "key.mouse.left",
  "key.use": "key.mouse.right",
  "key.forward": "key.keyboard.w",
  "key.left": "key.keyboard.a",
  "key.back": "key.keyboard.s",
  "key.right": "key.keyboard.d",
  "key.jump": "key.keyboard.space",
  "key.sneak": "key.keyboard.left.shift",
  "key.sprint": "key.keyboard.left.control",
  "key.drop": "key.keyboard.q",
  "key.inventory": "key.keyboard.e",
  "key.chat": "key.keyboard.t",
  "key.playerlist": "key.keyboard.tab",
  "key.pickItem": "key.mouse.middle",
  "key.command": "key.keyboard.slash",
  "key.socialInteractions": "key.keyboard.p",
  "key.screenshot": "key.keyboard.f2",
  "key.togglePerspective": "key.keyboard.f5",
  "key.smoothCamera": "key.keyboard.unknown",
  "key.fullscreen": "key.keyboard.f11",
  "key.spectatorOutlines": "key.keyboard.unknown",
  "key.swapOffhand": "key.keyboard.f",
  "key.saveToolbarActivator": "key.keyboard.c",
  "key.loadToolbarActivator": "key.keyboard.x",
  "key.advancements": "key.keyboard.l",
  ...Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`key.hotbar.${i + 1}`, `key.keyboard.${i + 1}`])),
};

const KEY_LABELS: Record<string, string> = {
  "key.attack": "Attack / destroy",
  "key.use": "Use item / place block",
  "key.forward": "Walk forwards",
  "key.left": "Strafe left",
  "key.back": "Walk backwards",
  "key.right": "Strafe right",
  "key.jump": "Jump",
  "key.sneak": "Sneak",
  "key.sprint": "Sprint",
  "key.drop": "Drop selected item",
  "key.inventory": "Open / close inventory",
  "key.chat": "Open chat",
  "key.playerlist": "List players",
  "key.pickItem": "Pick block",
  "key.command": "Open command",
  "key.socialInteractions": "Social interactions",
  "key.screenshot": "Take screenshot",
  "key.togglePerspective": "Toggle perspective",
  "key.smoothCamera": "Cinematic camera",
  "key.fullscreen": "Toggle fullscreen",
  "key.spectatorOutlines": "Highlight players (spectators)",
  "key.swapOffhand": "Swap item with offhand",
  "key.saveToolbarActivator": "Save hotbar activator",
  "key.loadToolbarActivator": "Load hotbar activator",
  "key.advancements": "Advancements",
};

const words = (s: string) =>
  s
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/[_.-]+/g, " ")
    .trim()
    .toLowerCase()
    .replace(/^./, (c) => c.toUpperCase());

/** "key_key.attack" → { id: "key.attack", label: "Attack / destroy", mod: null }. */
export function keybindInfo(optionKey: string): { id: string; label: string; mod: string | null } {
  const id = optionKey.replace(/^key_/, "");
  if (KEY_LABELS[id]) return { id, label: KEY_LABELS[id], mod: null };
  const hot = id.match(/^key\.hotbar\.(\d)$/);
  if (hot) return { id, label: `Hotbar slot ${hot[1]}`, mod: null };
  const parts = id.replace(/^key\./, "").split(".");
  if (parts.length > 1) return { id, label: words(parts.slice(1).join(" ")), mod: words(parts[0]) };
  return { id, label: words(parts[0]), mod: null };
}

const KEY_NAMES: Record<string, string> = {
  "left.shift": "Left Shift",
  "right.shift": "Right Shift",
  "left.control": "Left Ctrl",
  "right.control": "Right Ctrl",
  "left.alt": "Left Alt",
  "right.alt": "Right Alt",
  "left.win": "Left Win",
  "right.win": "Right Win",
  space: "Space",
  tab: "Tab",
  enter: "Enter",
  escape: "Esc",
  backspace: "Backspace",
  "caps.lock": "Caps Lock",
  "grave.accent": "`",
  "left.bracket": "[",
  "right.bracket": "]",
  backslash: "\\",
  semicolon: ";",
  apostrophe: "'",
  comma: ",",
  period: ".",
  slash: "/",
  minus: "-",
  equal: "=",
  up: "↑",
  down: "↓",
  left: "←",
  right: "→",
  "page.up": "Page Up",
  "page.down": "Page Down",
  "print.screen": "Print Screen",
  "scroll.lock": "Scroll Lock",
  "num.lock": "Num Lock",
};

/** "key.keyboard.left.shift" → "Left Shift"; Forge modifiers ("…:SHIFT") become a prefix. */
export function keyLabel(value: string): string {
  const [key, modifier] = value.split(":");
  let label: string;
  if (!key || key === "key.keyboard.unknown") label = "Not bound";
  else if (key.startsWith("key.mouse.")) {
    const b = key.slice(10);
    label = b === "left" ? "Left click" : b === "right" ? "Right click" : b === "middle" ? "Middle click" : `Mouse ${b}`;
  } else if (key.startsWith("key.keyboard.keypad.")) label = `Num ${key.slice(20)}`;
  else if (key.startsWith("key.keyboard.")) {
    const k = key.slice(13);
    label = KEY_NAMES[k] ?? k.toUpperCase();
  } else label = key;
  return modifier && modifier !== "NONE" ? `${words(modifier)} + ${label}` : label;
}

const CODE_MAP: Record<string, string> = {
  Space: "space",
  Enter: "enter",
  Tab: "tab",
  Backspace: "backspace",
  Insert: "insert",
  Delete: "delete",
  Home: "home",
  End: "end",
  PageUp: "page.up",
  PageDown: "page.down",
  ArrowUp: "up",
  ArrowDown: "down",
  ArrowLeft: "left",
  ArrowRight: "right",
  ShiftLeft: "left.shift",
  ShiftRight: "right.shift",
  ControlLeft: "left.control",
  ControlRight: "right.control",
  AltLeft: "left.alt",
  AltRight: "right.alt",
  MetaLeft: "left.win",
  MetaRight: "right.win",
  CapsLock: "caps.lock",
  Backquote: "grave.accent",
  Minus: "minus",
  Equal: "equal",
  BracketLeft: "left.bracket",
  BracketRight: "right.bracket",
  Backslash: "backslash",
  Semicolon: "semicolon",
  Quote: "apostrophe",
  Comma: "comma",
  Period: "period",
  Slash: "slash",
  PrintScreen: "print.screen",
  ScrollLock: "scroll.lock",
  Pause: "pause",
  NumLock: "num.lock",
  ContextMenu: "menu",
  NumpadAdd: "keypad.add",
  NumpadSubtract: "keypad.subtract",
  NumpadMultiply: "keypad.multiply",
  NumpadDivide: "keypad.divide",
  NumpadDecimal: "keypad.decimal",
  NumpadEnter: "keypad.enter",
  NumpadEqual: "keypad.equal",
};

/** Browser KeyboardEvent.code → Minecraft key name, or null if unknown. */
export function keyFromCode(code: string): string | null {
  let k: string | undefined = CODE_MAP[code];
  if (!k) {
    const m = code.match(/^Key([A-Z])$|^Digit(\d)$|^(F\d{1,2})$|^Numpad(\d)$/);
    if (m) k = m[1] ? m[1].toLowerCase() : m[2] ? m[2] : m[3] ? m[3].toLowerCase() : `keypad.${m[4]}`;
  }
  return k ? `key.keyboard.${k}` : null;
}

/** Pointer button → Minecraft mouse key. */
export function keyFromMouse(button: number): string {
  return ["key.mouse.left", "key.mouse.middle", "key.mouse.right"][button] ?? `key.mouse.${button + 1}`;
}

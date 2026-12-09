import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { AnimatePresence, motion } from "motion/react";
import { KeyRound, Search, X } from "lucide-react";
import { gifs, type Gif } from "@/backend/tenor";
import { Button } from "@/components/ui/Button";
import { Portal, useFloating } from "@/components/ui/Float";
import { Input } from "@/components/ui/kit";
import { cn } from "@/lib/cn";
import { useUi } from "@/stores/ui";
import { GifTag, openLink } from "./RichText";

/** Popover anchored to a composer button; closes on outside click and Esc. */
function Popover({ open, onClose, anchor, children, width }: { open: boolean; onClose: () => void; anchor: RefObject<HTMLElement | null>; children: ReactNode; width: number }) {
  const panel = useRef<HTMLDivElement>(null);
  const { style } = useFloating(open, anchor, panel, { side: "top", align: "end", offset: 10 });
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!panel.current?.contains(t) && !anchor.current?.contains(t)) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey, true);
    };
  }, [open, onClose, anchor]);
  return (
    <Portal>
      <AnimatePresence>
        {open && (
          <motion.div
            ref={panel}
            initial={{ opacity: 0, y: 8, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.98 }}
            transition={{ type: "spring", bounce: 0.15, duration: 0.3 }}
            style={{ ...style, width }}
            className="z-[200] overflow-hidden rounded-2xl border border-line-2 bg-ink-2/95 shadow-[0_30px_80px_-10px_rgb(0_0_0/0.95)] backdrop-blur-xl"
          >
            {children}
          </motion.div>
        )}
      </AnimatePresence>
    </Portal>
  );
}

/* -------------------------------------------------------------------- emoji */

const EMOJI: [string, string[]][] = [
  ["Mood", "😀 😁 😂 🤣 😊 😍 🥰 😎 🤩 🥳 😏 😴 🤔 🫡 🤯 😱 😭 😤 😡 🥶 🥵 🤡 💀 👻 🙃 😇 🤝 🫠".split(" ")],
  ["Hands", "👍 👎 👏 🙌 🙏 💪 👋 🤙 ✌️ 🤞 🫶 👀 🤘 👊 ✋ 👌".split(" ")],
  ["Blocky", "⛏️ 🪓 🗡️ ⚔️ 🏹 🛡️ 🪵 🧱 🪨 💎 🟩 🟫 🔥 💧 🌋 🌲 🌳 🍄 🌾 🐷 🐔 🐄 🐑 🐺 🐝 🐟 🦇 🧟 🕷️ 🐉 🏰 🏠 🛏️ 🧭 🗺️ 🍖 🥕 🍎 🍞 🎣 🪣 🧪 ⚗️ 🔮 📦 🚂 ⚙️ 🔴".split(" ")],
  ["Hype", "🎉 🎊 🏆 🥇 ⭐ 🌟 ✨ ⚡ 💥 💯 🚀 🎯 🎮 🕹️ 🎲 🎵 📢 ❤️ 🧡 💛 💚 💙 💜 🖤 🤍 ✅ ❌ ❓ ❗ 🔁".split(" ")],
];

const RECENT_KEY = "cf-gen3-recent-emoji";

export function EmojiPicker({ open, onClose, anchor, onPick }: { open: boolean; onClose: () => void; anchor: RefObject<HTMLElement | null>; onPick: (e: string) => void }) {
  const [recent, setRecent] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]");
    } catch {
      return [];
    }
  });
  const [tab, setTab] = useState(recent.length ? "Recent" : EMOJI[0][0]);
  const groups: [string, string[]][] = recent.length ? [["Recent", recent], ...EMOJI] : EMOJI;
  const list = groups.find((g) => g[0] === tab)?.[1] ?? [];
  const pick = (e: string) => {
    const next = [e, ...recent.filter((x) => x !== e)].slice(0, 24);
    setRecent(next);
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
    onPick(e);
  };
  return (
    <Popover open={open} onClose={onClose} anchor={anchor} width={340}>
      <div className="flex gap-1 border-b border-line p-1.5">
        {groups.map(([name, items]) => (
          <button
            key={name}
            type="button"
            onClick={() => setTab(name)}
            className={cn("flex h-8 items-center gap-1.5 rounded-lg px-2 text-[12px]", tab === name ? "bg-white/[0.08] text-fg" : "text-fg-3 hover:text-fg-2")}
          >
            <span className="text-[15px]">{items[0]}</span>
            {name}
          </button>
        ))}
      </div>
      <div className="grid max-h-[240px] grid-cols-8 gap-0.5 overflow-y-auto p-2">
        {list.map((e) => (
          <button key={e} type="button" onClick={() => pick(e)} className="grid size-9 place-items-center rounded-lg text-[20px] transition-transform hover:scale-125 hover:bg-white/[0.06]">
            {e}
          </button>
        ))}
      </div>
    </Popover>
  );
}

/* ---------------------------------------------------------------------- gif */

export function GifPicker({ open, onClose, anchor, onPick }: { open: boolean; onClose: () => void; anchor: RefObject<HTMLElement | null>; onPick: (g: Gif) => void }) {
  const key = useUi((s) => s.prefs.tenorKey);
  const setPref = useUi((s) => s.setPref);
  const [q, setQ] = useState("");
  const [items, setItems] = useState<Gif[]>([]);
  const [state, setState] = useState<"idle" | "loading" | "error">("idle");
  const [error, setError] = useState("");
  const [draftKey, setDraftKey] = useState("");

  useEffect(() => {
    if (!open || !key) return;
    const ctl = new AbortController();
    const t = window.setTimeout(async () => {
      setState("loading");
      try {
        setItems(await gifs(key, q, ctl.signal));
        setState("idle");
      } catch (e) {
        if (ctl.signal.aborted) return;
        setError(e instanceof Error ? e.message : String(e));
        setState("error");
      }
    }, q ? 300 : 0);
    return () => {
      ctl.abort();
      window.clearTimeout(t);
    };
  }, [open, key, q]);

  const cols: Gif[][] = [[], []];
  const heights = [0, 0];
  for (const g of items) {
    const c = heights[0] <= heights[1] ? 0 : 1;
    cols[c].push(g);
    heights[c] += g.height / Math.max(1, g.width);
  }

  return (
    <Popover open={open} onClose={onClose} anchor={anchor} width={400}>
      {!key ? (
        <div className="p-4">
          <div className="flex items-center gap-2 text-[13px] font-semibold">
            <KeyRound className="size-4 text-accent" /> Turn on GIF search
          </div>
          <p className="mt-1.5 text-[12px] leading-relaxed text-fg-3">
            GIF search uses Tenor, which needs a free API key from Google Cloud. Paste it once and it stays on this PC. You can always paste any GIF link into a message too.
          </p>
          <form
            className="mt-3 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (draftKey.trim()) setPref("tenorKey", draftKey.trim());
            }}
          >
            <Input placeholder="Tenor API key" value={draftKey} onChange={(e) => setDraftKey(e.target.value)} wrapClassName="flex-1 h-8" className="font-mono text-[12px]" />
            <Button size="sm" variant="primary" type="submit" disabled={!draftKey.trim()}>
              Save
            </Button>
          </form>
          <button type="button" onClick={() => openLink("https://developers.google.com/tenor/guides/quickstart")} className="mt-2 text-[11.5px] text-info hover:underline">
            How to get a key
          </button>
        </div>
      ) : (
        <>
          <div className="flex items-center gap-2 border-b border-line p-2">
            <Input autoFocus icon={<Search className="size-3.5" />} placeholder="Search Tenor" value={q} onChange={(e) => setQ(e.target.value)} wrapClassName="flex-1 h-8" />
            <button type="button" onClick={onClose} aria-label="Close" className="grid size-8 place-items-center rounded-lg text-fg-3 hover:bg-white/[0.06]">
              <X className="size-4" />
            </button>
          </div>
          <div className="h-[340px] overflow-y-auto p-2">
            {state === "error" ? (
              <div className="p-4 text-center text-[12.5px] text-fg-3">
                {error}
                <div className="mt-2">
                  <Button size="xs" variant="ghost" onClick={() => setPref("tenorKey", "")}>
                    Change key
                  </Button>
                </div>
              </div>
            ) : (
              <div className="flex gap-2">
                {cols.map((col, ci) => (
                  <div key={ci} className="flex flex-1 flex-col gap-2">
                    {col.map((g) => (
                      <button key={g.id} type="button" title={g.title} onClick={() => onPick(g)} className="group relative overflow-hidden rounded-lg bg-ink-3" style={{ aspectRatio: `${g.width} / ${g.height}` }}>
                        <img src={g.preview} alt={g.title} loading="lazy" draggable={false} className="size-full object-cover transition-transform duration-300 group-hover:scale-105" />
                        <GifTag />
                      </button>
                    ))}
                  </div>
                ))}
              </div>
            )}
            {state === "loading" && !items.length && (
              <div className="grid grid-cols-2 gap-2">
                {Array.from({ length: 8 }, (_, i) => (
                  <div key={i} className="h-24 animate-pulse rounded-lg bg-white/[0.04]" />
                ))}
              </div>
            )}
          </div>
          <div className="border-t border-line px-3 py-1.5 text-right text-[10.5px] text-fg-4">Powered by Tenor</div>
        </>
      )}
    </Popover>
  );
}

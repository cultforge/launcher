import { Fragment, useState, type ReactNode } from "react";
import { ExternalLink, Play } from "lucide-react";
import * as sc from "@/backend/sidecar";
import { native } from "@/backend/tauri";
import { cn } from "@/lib/cn";

const URL_RE = /(https?:\/\/[^\s<>"')\]]+)/g;
const IMAGE_RE = /\.(gif|png|jpe?g|webp|avif)(\?[^\s]*)?$/i;
const VIDEO_RE = /\.(mp4|webm)(\?[^\s]*)?$/i;
/** GIF hosts whose media links play inline (page links can't be resolved without their API). */
const GIF_MEDIA_RE = /^https?:\/\/(media\d*\.tenor\.com|c\.tenor\.com|media\d*\.giphy\.com|i\.giphy\.com|i\.imgur\.com|cdn\.discordapp\.com|media\.discordapp\.net)\//i;
const EMOJI_ONLY_RE = /^(?:\p{Extended_Pictographic}|\p{Emoji_Component}|‍|️|\s){1,12}$/u;

export function openLink(url: string) {
  if (native) void sc.openExternal(url).catch(() => window.open(url, "_blank"));
  else window.open(url, "_blank", "noopener");
}

/** Media URLs in a message (shown as embeds under the text). */
export function mediaIn(text: string): { url: string; kind: "image" | "video" }[] {
  const out: { url: string; kind: "image" | "video" }[] = [];
  for (const m of text.matchAll(URL_RE)) {
    const url = m[1];
    if (VIDEO_RE.test(url)) out.push({ url, kind: "video" });
    else if (IMAGE_RE.test(url) || GIF_MEDIA_RE.test(url)) out.push({ url, kind: "image" });
  }
  return out.slice(0, 4);
}

/** A message that is only one or a few emoji renders big. */
export const isEmojiOnly = (text: string) => !!text.trim() && EMOJI_ONLY_RE.test(text.trim()) && !/^\d+$/.test(text.trim());

/** Inline markdown: **bold**, *italic*, `code`, ~~strike~~, @mentions, links. */
function inline(text: string, me: string, keyBase: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /(\*\*[^*]+\*\*|\*[^*\s][^*]*\*|`[^`]+`|~~[^~]+~~|@[\w.-]+|https?:\/\/[^\s<>"')\]]+)/g;
  let last = 0;
  let i = 0;
  for (const m of text.matchAll(re)) {
    const tok = m[0];
    const at = m.index ?? 0;
    if (at > last) out.push(text.slice(last, at));
    const k = `${keyBase}-${i++}`;
    if (tok.startsWith("**")) out.push(<strong key={k} className="font-semibold text-fg">{tok.slice(2, -2)}</strong>);
    else if (tok.startsWith("~~")) out.push(<s key={k}>{tok.slice(2, -2)}</s>);
    else if (tok.startsWith("`")) out.push(<code key={k} className="rounded bg-ink-3 px-1 py-px font-mono text-[12px] text-fg">{tok.slice(1, -1)}</code>);
    else if (tok.startsWith("*")) out.push(<em key={k}>{tok.slice(1, -1)}</em>);
    else if (tok.startsWith("@")) {
      const mine = me && tok.slice(1).toLowerCase() === me.toLowerCase();
      out.push(
        <span key={k} className={cn("rounded px-1 font-medium", mine ? "bg-accent/25 text-accent" : "bg-info/15 text-info")}>
          {tok}
        </span>,
      );
    } else
      out.push(
        <button key={k} type="button" onClick={() => openLink(tok)} className="break-all text-info hover:underline">
          {tok}
        </button>,
      );
    last = at + tok.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

/** Message body: quotes ("> "), inline markdown, big emoji. Media-only links are hidden (the embed shows them). */
export function RichText({ text, me, className }: { text: string; me: string; className?: string }) {
  if (isEmojiOnly(text)) return <div className={cn("animate-pop text-[40px] leading-tight", className)}>{text}</div>;
  const media = new Set(mediaIn(text).map((m) => m.url));
  const lines = text.split("\n");
  return (
    <div className={cn("whitespace-pre-wrap break-words text-[13.5px] leading-relaxed text-fg-2", className)}>
      {lines.map((line, i) => {
        const trimmed = line.trim();
        if (media.has(trimmed)) return null;
        if (line.startsWith("> "))
          return (
            <div key={i} className="my-0.5 border-l-2 border-line-2 pl-2.5 text-fg-3">
              {inline(line.slice(2), me, `q${i}`)}
            </div>
          );
        return (
          <Fragment key={i}>
            {inline(line, me, `l${i}`)}
            {i < lines.length - 1 && "\n"}
          </Fragment>
        );
      })}
    </div>
  );
}

/** GIFs, images and short videos from a message, playing inline like Discord. */
export function MediaEmbeds({ text }: { text: string }) {
  const media = mediaIn(text);
  const [failed, setFailed] = useState<Set<string>>(new Set());
  if (!media.length) return null;
  return (
    <div className="mt-1.5 flex flex-wrap gap-2">
      {media.map((m) =>
        failed.has(m.url) ? (
          <button key={m.url} type="button" onClick={() => openLink(m.url)} className="flex items-center gap-1.5 rounded-lg border border-line bg-ink-2 px-2.5 py-1.5 text-[12px] text-info">
            <ExternalLink className="size-3.5" /> Open media
          </button>
        ) : m.kind === "video" ? (
          <video
            key={m.url}
            src={m.url}
            autoPlay
            loop
            muted
            playsInline
            onError={() => setFailed((f) => new Set(f).add(m.url))}
            className="max-h-[280px] max-w-[min(420px,100%)] rounded-xl border border-line bg-black"
          />
        ) : (
          <img
            key={m.url}
            src={m.url}
            alt=""
            loading="lazy"
            draggable={false}
            onClick={() => openLink(m.url)}
            onError={() => setFailed((f) => new Set(f).add(m.url))}
            className="max-h-[280px] max-w-[min(420px,100%)] cursor-zoom-in rounded-xl border border-line bg-ink-2 object-contain"
          />
        ),
      )}
    </div>
  );
}

/** Small play glyph for GIF tiles. */
export function GifTag() {
  return (
    <span className="absolute left-1.5 top-1.5 flex items-center gap-0.5 rounded bg-black/70 px-1 text-[9.5px] font-bold text-white">
      <Play className="size-2 fill-current" /> GIF
    </span>
  );
}

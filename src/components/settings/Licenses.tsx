import { useEffect, useRef, useState, type ReactNode } from "react";
import Markdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { openLink } from "@/components/guilds/RichText";
import { LICENSES_ONLINE } from "./licensesLink";

const textOf = (n: ReactNode): string =>
  typeof n === "string" || typeof n === "number" ? String(n) : Array.isArray(n) ? n.map(textOf).join("") : n && typeof n === "object" && "props" in n ? textOf((n.props as { children?: ReactNode }).children) : "";

/** GitHub's heading anchors, so the file's own table of contents works. */
export const slug = (s: string) =>
  s.toLowerCase().trim().replace(/[^\p{L}\p{N}\s-]/gu, "").replace(/\s/g, "-");

const heading =
  (Tag: "h1" | "h2" | "h3" | "h4", cls: string) =>
  ({ children }: { children?: ReactNode }) => (
    <Tag id={slug(textOf(children))} className={cls}>
      {children}
    </Tag>
  );

export default function Licenses() {
  const [body, setBody] = useState<string | null>(null);
  const [error, setError] = useState("");
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let live = true;
    fetch("/licenses.md")
      .then((r) => (r.ok ? r.text() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((t) => live && setBody(t))
      .catch((e: unknown) => live && setError(e instanceof Error ? e.message : String(e)));
    return () => {
      live = false;
    };
  }, []);

  const components: Components = {
    h1: heading("h1", "mb-3 mt-2 text-[20px] font-semibold tracking-tight"),
    h2: heading("h2", "mb-2 mt-8 border-t border-white/[0.06] pt-6 text-[16px] font-semibold"),
    h3: heading("h3", "mb-1.5 mt-5 text-[14px] font-semibold"),
    h4: heading("h4", "mb-1 mt-4 text-[13px] font-semibold"),
    p: ({ children }) => <p className="my-2 leading-relaxed">{children}</p>,
    ul: ({ children }) => <ul className="my-2 list-disc space-y-1 pl-5">{children}</ul>,
    ol: ({ children }) => <ol className="my-2 list-decimal space-y-1 pl-5">{children}</ol>,
    hr: () => <hr className="my-6 border-white/[0.06]" />,
    code: ({ children }) => <code className="rounded bg-white/[0.06] px-1 py-0.5 font-mono text-[12px]">{children}</code>,
    blockquote: ({ children }) => <blockquote className="my-3 border-l-2 border-white/15 pl-3 text-fg-3">{children}</blockquote>,
    table: ({ children }) => (
      <div className="my-3 overflow-x-auto rounded-lg border border-white/[0.08]">
        <table className="w-full text-left text-[12.5px]">{children}</table>
      </div>
    ),
    th: ({ children }) => <th className="empty:hidden border-b border-white/[0.08] bg-white/[0.03] px-3 py-2 font-medium">{children}</th>,
    td: ({ children }) => <td className="border-b border-white/[0.05] px-3 py-2 align-top">{children}</td>,
    a: ({ href = "", children }) => (
      <a
        href={href}
        className="text-accent underline-offset-2 hover:underline"
        onClick={(e) => {
          e.preventDefault();
          if (href.startsWith("#")) root.current?.querySelector(`[id="${CSS.escape(decodeURIComponent(href.slice(1)))}"]`)?.scrollIntoView({ block: "start" });
          // Relative links (licenses.txt) point into the launcher repo.
          else openLink(/^https?:/i.test(href) ? href : new URL(href, LICENSES_ONLINE).href);
        }}
      >
        {children}
      </a>
    ),
  };

  if (error) return <p className="px-6 py-8 text-[13px] text-fg-3">Couldn't open the bundled licenses file ({error}). The current version is on GitHub.</p>;
  if (body == null) return <p className="px-6 py-8 text-[13px] text-fg-3">Loading…</p>;
  return (
    <div ref={root} className="px-6 pb-6 text-[13px] text-fg-2">
      <Markdown remarkPlugins={[remarkGfm]} components={components}>
        {body}
      </Markdown>
    </div>
  );
}

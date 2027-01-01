import { useRef, useState, type KeyboardEvent } from "react";
import { AnimatePresence, motion, Reorder, useDragControls } from "motion/react";
import { ArrowDown, ArrowUp, ChevronDown, CircleAlert, GripVertical, Plus, RotateCcw, Sparkles, TriangleAlert, Wand, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card, Chip, Empty, Segmented } from "@/components/ui/kit";
import { Menu } from "@/components/ui/Overlay";
import type { Build } from "@/data/types";
import { cn } from "@/lib/cn";
import { useApp } from "@/stores/app";
import { Heading, Hi } from "./controls";
import { matches } from "./logic";
import { analyse, DEFAULT_JVM_ARGS, JVM_PRESETS, KIND_LABEL, mergeArgs, tokenKind, tokenize, unlockFirst, type ArgIssue } from "./jvm";

interface Tok {
  id: number;
  text: string;
}

export function ArgsSection({ build, q }: { build: Build; q: string }) {
  const patch = useApp((s) => s.patchBuild);
  const nextId = useRef(1);
  const make = (texts: string[]): Tok[] => texts.map((text) => ({ id: nextId.current++, text }));
  const [items, setItems] = useState<Tok[]>(() => tokenize(build.jvmArgs).map((text, i) => ({ id: -1 - i, text })));
  const [synced, setSynced] = useState(build.jvmArgs);
  const [gen, setGen] = useState(1);
  const [mode, setMode] = useState<"merge" | "replace">("replace");
  const [view, setView] = useState<"list" | "text">("list");
  const [draft, setDraft] = useState("");
  const [editing, setEditing] = useState<number | null>(null);

  // Someone else changed the args (import, another window): take theirs.
  if (synced !== build.jvmArgs) {
    setSynced(build.jvmArgs);
    if (items.map((t) => t.text).join(" ") !== tokenize(build.jvmArgs).join(" ")) {
      setGen(gen + 1);
      setItems(tokenize(build.jvmArgs).map((text, i) => ({ id: -(gen + 1) * 100_000 - i, text })));
    }
  }

  const commit = (order: Tok[]) => {
    const next = unlockFirst(order, (t) => t.text);
    setItems(next);
    const s = next.map((t) => t.text).join(" ");
    setSynced(s);
    patch(build.id, { jvmArgs: s });
  };
  const commitTexts = (texts: string[]) => commit(make(texts));
  const texts = items.map((t) => t.text);
  const issues = analyse(texts, { java: build.java, memoryMB: build.memoryMB });
  const issueAt = (i: number) => issues.filter((x) => x.at.includes(i)).sort((a, b) => (a.tone === b.tone ? 0 : a.tone === "bad" ? -1 : 1))[0];
  const isDefault = texts.join(" ") === DEFAULT_JVM_ARGS;

  const add = () => {
    const toks = tokenize(draft);
    if (!toks.length) return;
    commit([...items, ...make(toks)]);
    setDraft("");
  };
  const move = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= items.length) return;
    const next = [...items];
    [next[i], next[j]] = [next[j], next[i]];
    commit(next);
  };
  const remove = (id: number) => commit(items.filter((t) => t.id !== id));
  const replaceAt = (id: number, value: string) => {
    const toks = tokenize(value);
    const i = items.findIndex((t) => t.id === id);
    if (i === -1) return;
    commit([...items.slice(0, i), ...make(toks), ...items.slice(i + 1)]);
  };
  const applyPreset = (args: string) => {
    const p = tokenize(args);
    commitTexts(mode === "replace" ? p : mergeArgs(texts, p));
  };

  const filtered = q ? items.filter((t) => matches(q, t.text, KIND_LABEL[tokenKind(t.text)])) : items;

  return (
    <div className="space-y-4">
      <Heading
        title="Launch arguments"
        hint="Extra JVM flags, passed in this order after the memory flags."
        action={
          <>
            <Segmented
              size="sm"
              value={view}
              onChange={setView}
              options={[
                { value: "list", label: "List" },
                { value: "text", label: "Text" },
              ]}
            />
            <Button size="sm" variant="ghost" icon={<RotateCcw className="size-3.5" />} disabled={isDefault} onClick={() => commitTexts(tokenize(DEFAULT_JVM_ARGS))}>
              Reset to default
            </Button>
          </>
        }
      />

      <Card className="p-4">
        <div className="flex flex-wrap items-center gap-2">
          <Menu
            width={300}
            align="start"
            trigger={({ toggle }) => (
              <Button size="sm" variant="secondary" icon={<Sparkles className="size-3.5" />} iconRight={<ChevronDown className="size-3.5" />} onClick={toggle}>
                Presets
              </Button>
            )}
            items={JVM_PRESETS.map((p) => ({
              label: p.label,
              hint: p.minJava && build.java < p.minJava ? `Needs Java ${p.minJava}. This build uses ${build.java}` : p.hint,
              disabled: !!p.minJava && build.java < p.minJava,
              icon: <Wand />,
              onSelect: () => applyPreset(p.args),
            }))}
          />
          <Segmented
            size="sm"
            value={mode}
            onChange={setMode}
            options={[
              { value: "replace", label: "Replace" },
              { value: "merge", label: "Merge" },
            ]}
          />
          <span className="text-[11.5px] text-fg-3">{mode === "replace" ? "A preset replaces your list." : "A preset updates matching flags and keeps the rest."}</span>
        </div>
      </Card>

      <AnimatePresence initial={false}>
        {issues.length > 0 && (
          <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
            <div className="space-y-1.5">
              {issues.map((x, i) => (
                <IssueRow key={`${x.text}-${i}`} issue={x} onFix={(tokens) => commitTexts(tokens)} />
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {view === "text" ? (
        <TextArgs value={texts.join(" ")} onCommit={(v) => commitTexts(tokenize(v))} />
      ) : (
        <Card className="overflow-hidden">
          {items.length === 0 ? (
            <Empty title="No extra arguments" body="The game starts with just the memory flags. Add a flag below or pick a preset." className="py-10" />
          ) : q ? (
            filtered.length ? (
              <div className="divide-y divide-line">
                {filtered.map((t) => (
                  <div key={t.id} className="flex items-center gap-3 px-4 py-2">
                    <KindChip text={t.text} />
                    <span className="font-mono text-[12px] text-fg">
                      <Hi text={t.text} q={q} />
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <Empty title="No arguments match" className="py-8" />
            )
          ) : (
            <Reorder.Group axis="y" values={items} onReorder={commit} className="divide-y divide-line">
              {items.map((t, i) => (
                <ArgRow
                  key={t.id}
                  tok={t}
                  index={i}
                  count={items.length}
                  issue={issueAt(i)}
                  editing={editing === t.id}
                  onEdit={(on) => setEditing(on ? t.id : null)}
                  onChange={(v) => replaceAt(t.id, v)}
                  onRemove={() => remove(t.id)}
                  onMove={(d) => move(i, d)}
                />
              ))}
            </Reorder.Group>
          )}
          <div className="flex items-center gap-2 border-t border-line bg-ink-2/40 px-4 py-2.5">
            <input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && add()}
              placeholder="Add a flag, e.g. -XX:+UseStringDeduplication"
              spellCheck={false}
              aria-label="New JVM argument"
              className="h-8 min-w-0 flex-1 rounded-lg border border-line bg-ink-2 px-2.5 font-mono text-[12px] text-fg outline-none placeholder:font-sans placeholder:text-fg-4 focus:border-accent/60"
            />
            <Button size="sm" variant="secondary" icon={<Plus className="size-3.5" />} disabled={!draft.trim()} onClick={add}>
              Add
            </Button>
          </div>
        </Card>
      )}
      {view === "list" && !q && items.length > 1 && (
        <p className="px-1 text-[12px] text-fg-3">Drag the handle to reorder, or focus a row and press Alt+↑ / Alt+↓. Enter edits, Delete removes.</p>
      )}
    </div>
  );
}

function KindChip({ text }: { text: string }) {
  return <span className="w-[62px] shrink-0 text-[10.5px] font-semibold uppercase tracking-[0.06em] text-fg-4">{KIND_LABEL[tokenKind(text)]}</span>;
}

function IssueRow({ issue, onFix }: { issue: ArgIssue; onFix: (tokens: string[]) => void }) {
  const bad = issue.tone === "bad";
  return (
    <div className={cn("flex items-center gap-2.5 rounded-xl border px-3 py-2 text-[12.5px]", bad ? "border-bad/25 bg-bad/10 text-bad" : "border-warn/25 bg-warn/10 text-warn")}>
      {bad ? <CircleAlert className="size-3.5 shrink-0" /> : <TriangleAlert className="size-3.5 shrink-0" />}
      <span className="min-w-0 flex-1">{issue.text}</span>
      {issue.fix && (
        <Button size="xs" variant="outline" className="text-fg" onClick={() => onFix(issue.fix!.tokens)}>
          {issue.fix.label}
        </Button>
      )}
    </div>
  );
}

function ArgRow({
  tok,
  index,
  count,
  issue,
  editing,
  onEdit,
  onChange,
  onRemove,
  onMove,
}: {
  tok: Tok;
  index: number;
  count: number;
  issue?: ArgIssue;
  editing: boolean;
  onEdit: (on: boolean) => void;
  onChange: (v: string) => void;
  onRemove: () => void;
  onMove: (d: -1 | 1) => void;
}) {
  const controls = useDragControls();
  const rowRef = useRef<HTMLLIElement>(null);
  const [value, setValue] = useState(tok.text);
  const onKey = (e: KeyboardEvent) => {
    if (editing || e.target !== e.currentTarget) return;
    if (e.altKey && e.key === "ArrowUp") {
      e.preventDefault();
      onMove(-1);
      requestAnimationFrame(() => rowRef.current?.focus());
    } else if (e.altKey && e.key === "ArrowDown") {
      e.preventDefault();
      onMove(1);
      requestAnimationFrame(() => rowRef.current?.focus());
    } else if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      const next = (e.currentTarget.nextElementSibling ?? e.currentTarget.previousElementSibling) as HTMLElement | null;
      onRemove();
      next?.focus();
    } else if (e.key === "Enter") {
      e.preventDefault();
      setValue(tok.text);
      onEdit(true);
    }
  };
  const save = () => {
    onEdit(false);
    if (value.trim() && value !== tok.text) onChange(value);
    else if (!value.trim()) onRemove();
  };
  return (
    <Reorder.Item
      ref={rowRef}
      value={tok}
      dragListener={false}
      dragControls={controls}
      tabIndex={0}
      onKeyDown={onKey}
      aria-label={`${tok.text}, ${index + 1} of ${count}`}
      className="group relative flex items-center gap-3 bg-ink-1 px-2 py-1.5 outline-none focus-visible:bg-white/[0.03] focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-accent/50"
      whileDrag={{ scale: 1.01, boxShadow: "0 12px 40px -12px rgb(0 0 0 / 0.9)", zIndex: 10 }}
    >
      <span
        onPointerDown={(e) => controls.start(e)}
        className="grid size-7 shrink-0 cursor-grab touch-none place-items-center rounded-md text-fg-4 hover:text-fg-2 active:cursor-grabbing"
        aria-hidden
      >
        <GripVertical className="size-4" />
      </span>
      <span className="w-6 shrink-0 text-right text-[11px] text-fg-4 tabular">{index + 1}</span>
      <KindChip text={tok.text} />
      {editing ? (
        <input
          autoFocus
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onBlur={save}
          onKeyDown={(e) => {
            if (e.key === "Enter") save();
            if (e.key === "Escape") {
              setValue(tok.text);
              onEdit(false);
            }
          }}
          spellCheck={false}
          aria-label="Edit argument"
          className="h-7 min-w-0 flex-1 rounded-md border border-accent/50 bg-ink-2 px-2 font-mono text-[12px] text-fg outline-none"
        />
      ) : (
        <button
          type="button"
          onClick={() => {
            setValue(tok.text);
            onEdit(true);
          }}
          className={cn(
            "min-w-0 flex-1 truncate rounded-md px-2 py-1 text-left font-mono text-[12px] transition-colors hover:bg-white/[0.04]",
            issue?.tone === "bad" ? "text-bad" : issue ? "text-warn" : "text-fg",
          )}
          title={issue?.text ?? "Click to edit"}
        >
          {tok.text}
        </button>
      )}
      {issue && !editing && <Chip tone={issue.tone} className="h-5 px-1.5 text-[10.5px]">{issue.tone === "bad" ? "Problem" : "Check"}</Chip>}
      <div className="flex items-center opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100">
        <button type="button" aria-label="Move up" disabled={index === 0} onClick={() => onMove(-1)} className="grid size-7 place-items-center rounded-md text-fg-3 hover:bg-white/[0.06] hover:text-fg disabled:opacity-30">
          <ArrowUp className="size-3.5" />
        </button>
        <button type="button" aria-label="Move down" disabled={index === count - 1} onClick={() => onMove(1)} className="grid size-7 place-items-center rounded-md text-fg-3 hover:bg-white/[0.06] hover:text-fg disabled:opacity-30">
          <ArrowDown className="size-3.5" />
        </button>
        <button type="button" aria-label={`Remove ${tok.text}`} onClick={onRemove} className="grid size-7 place-items-center rounded-md text-fg-3 hover:bg-bad/10 hover:text-bad">
          <X className="size-3.5" />
        </button>
      </div>
    </Reorder.Item>
  );
}

function TextArgs({ value, onCommit }: { value: string; onCommit: (v: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <textarea
      value={draft ?? value}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => {
        if (draft !== null && draft !== value) onCommit(draft);
        setDraft(null);
      }}
      rows={5}
      spellCheck={false}
      aria-label="JVM arguments"
      className="w-full resize-y rounded-2xl border border-line bg-ink-1 p-4 font-mono text-[12px] leading-relaxed text-fg outline-none focus:border-accent/50"
    />
  );
}

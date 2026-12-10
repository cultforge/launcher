import { useEffect, useState } from "react";
import { ArrowDown, ArrowUp, Check, ClipboardList, Flame, Inbox, Plus, Siren, SquarePen, Trash, Wrench } from "lucide-react";
import { Button, Spinner } from "@/components/ui/Button";
import { Card, Chip, Empty, Input, Segmented, SectionTitle, Switch } from "@/components/ui/kit";
import { Modal, ModalHeader } from "@/components/ui/Overlay";
import type { Guild } from "@/data/types";
import { cn } from "@/lib/cn";
import { ago } from "@/lib/format";
import {
  getForm,
  loadForms,
  loadHotfixes,
  loadSubmissions,
  saveForm,
  saveHotfix,
  submitForm,
  useManage,
  type FormField,
  type FormSubmission,
  type GuildForm,
  type Hotfix,
} from "@/stores/guildsManage";
import { TEXTAREA } from "./EventTools";

/* -------------------------------------------------------------- fill a form */

function FieldInput({ f, value, onChange }: { f: FormField; value: unknown; onChange: (v: unknown) => void }) {
  if (f.type === "textarea") return <textarea rows={4} value={String(value ?? "")} onChange={(e) => onChange(e.target.value)} className={TEXTAREA} />;
  if (f.type === "checkbox")
    return (
      <label className="flex items-center gap-2.5 text-[13px] text-fg-2">
        <Switch checked={value === true} onChange={onChange} label={f.label} /> Yes
      </label>
    );
  if (f.type === "select")
    return (
      <div className="flex flex-wrap gap-1.5">
        {(f.options ?? []).map((o) => (
          <button
            key={o}
            type="button"
            onClick={() => onChange(o)}
            className={cn("h-8 rounded-lg border px-3 text-[12.5px] transition-colors", value === o ? "border-accent/60 bg-accent/10 text-fg" : "border-line text-fg-2 hover:border-line-2")}
          >
            {o}
          </button>
        ))}
      </div>
    );
  return <Input type={f.type === "number" ? "number" : "text"} value={String(value ?? "")} onChange={(e) => onChange(f.type === "number" ? (e.target.value === "" ? "" : Number(e.target.value)) : e.target.value)} wrapClassName="h-10" />;
}

export function FormFillModal({ form, onClose }: { form: GuildForm | null; onClose: () => void }) {
  const [fresh, setFresh] = useState<GuildForm | null>(null);
  const [answers, setAnswers] = useState<Record<string, unknown>>({});
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!form) return;
    setFresh(null);
    setAnswers({});
    let alive = true;
    void getForm(form).then((f) => alive && setFresh(f));
    return () => {
      alive = false;
    };
  }, [form]);
  const f = fresh ?? form;
  const missing = f?.fields.filter((x) => x.required && (answers[x.id] === undefined || answers[x.id] === "" || answers[x.id] === false)) ?? [];
  return (
    <Modal open={!!form} onClose={onClose} label={form?.title ?? "Form"} className="max-w-xl">
      <ModalHeader title={f?.title ?? ""} sub={f?.description} onClose={onClose} />
      <div className="max-h-[62vh] space-y-4 overflow-y-auto px-6 pb-2 pt-2">
        {!fresh && (
          <div className="flex items-center gap-2 text-[12px] text-fg-3">
            <Spinner className="size-3" /> Checking for changes…
          </div>
        )}
        {f?.mine && <p className="rounded-lg border border-info/25 bg-info/[0.07] px-3 py-2 text-[12px] text-info">You've answered this before. Sending again replaces your answers.</p>}
        {f?.fields.map((x) => (
          <div key={x.id}>
            <div className="mb-1.5 text-[12.5px] font-medium">
              {x.label}
              {x.required && <span className="text-accent"> *</span>}
            </div>
            <FieldInput f={x} value={answers[x.id]} onChange={(v) => setAnswers((a) => ({ ...a, [x.id]: v }))} />
          </div>
        ))}
      </div>
      <div className="flex items-center justify-end gap-2 px-6 py-5">
        {missing.length > 0 && <span className="mr-auto text-[11.5px] text-fg-4">{missing.length} required left</span>}
        <Button variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        <Button
          variant="primary"
          loading={busy}
          disabled={!f?.open || missing.length > 0}
          onClick={async () => {
            if (!f) return;
            setBusy(true);
            const ok = await submitForm(f, answers);
            setBusy(false);
            if (ok) onClose();
          }}
        >
          {f?.open === false ? "Closed" : f?.mine ? "Send again" : "Send"}
        </Button>
      </div>
    </Modal>
  );
}

/** Open forms for members (sign-ups, applications, feedback). */
export function FormsCard({ guild }: { guild: Guild }) {
  const forms = useManage((s) => s.forms[guild.id]);
  const [open, setOpen] = useState<GuildForm | null>(null);
  useEffect(() => {
    void loadForms(guild.id);
  }, [guild.id]);
  const list = (forms ?? []).filter((f) => f.open);
  if (!list.length) return null;
  return (
    <Card className="p-4">
      <div className="mb-2 flex items-center gap-2 text-[12px] font-semibold uppercase tracking-[0.08em] text-fg-3">
        <ClipboardList className="size-3.5" /> Forms
      </div>
      <div className="space-y-1">
        {list.map((f) => (
          <button key={f.id} type="button" onClick={() => setOpen(f)} className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left hover:bg-white/[0.04]">
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px] font-medium">{f.title}</span>
              {f.description && <span className="block truncate text-[11.5px] text-fg-3">{f.description}</span>}
            </span>
            {f.mine ? (
              <Chip tone="ok" className="h-5" icon={<Check className="size-3" />}>
                Sent
              </Chip>
            ) : (
              <Chip tone="accent" className="h-5">
                Fill in
              </Chip>
            )}
          </button>
        ))}
      </div>
      <FormFillModal form={open} onClose={() => setOpen(null)} />
    </Card>
  );
}

/* ---------------------------------------------------------------- hotfixes */

const SEVERITY: Record<Hotfix["severity"], { label: string; tone: "info" | "ok" | "bad"; icon: React.ReactNode }> = {
  info: { label: "Info", tone: "info", icon: <Wrench className="size-3" /> },
  fix: { label: "Fix", tone: "ok", icon: <Wrench className="size-3" /> },
  critical: { label: "Critical", tone: "bad", icon: <Siren className="size-3" /> },
};

function HotfixRow({ h, onEdit }: { h: Hotfix; onEdit?: () => void }) {
  const sev = SEVERITY[h.severity];
  return (
    <div className={cn("flex gap-3 rounded-xl border px-3.5 py-3", h.severity === "critical" ? "border-bad/30 bg-bad/[0.05]" : "border-line bg-ink-1")}>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <Chip tone={sev.tone} className="h-5" icon={sev.icon}>
            {sev.label}
          </Chip>
          <span className="truncate text-[13.5px] font-semibold">{h.title}</span>
          {!h.published && (
            <Chip className="h-5" tone="warn">
              Hidden
            </Chip>
          )}
          <span className="ml-auto text-[11px] text-fg-4">{ago(h.at)}</span>
        </div>
        <p className="mt-1 line-clamp-3 whitespace-pre-line text-[12.5px] leading-relaxed text-fg-3">{h.body}</p>
        {(h.versionMin || h.versionMax) && (
          <div className="mt-1 font-mono text-[11px] text-fg-4">
            affects {h.versionMin ?? "…"} – {h.versionMax ?? "…"}
          </div>
        )}
      </div>
      {onEdit && (
        <Button size="xs" variant="ghost" icon={<SquarePen className="size-3" />} onClick={onEdit}>
          Edit
        </Button>
      )}
    </div>
  );
}

/** Latest guild hotfixes, above the guild's builds. */
export function HotfixStrip({ guild }: { guild: Guild }) {
  const list = useManage((s) => s.hotfixes[guild.id]);
  useEffect(() => {
    void loadHotfixes(guild.id);
  }, [guild.id]);
  const shown = (list ?? []).filter((h) => h.published).slice(0, 3);
  if (!shown.length) return null;
  return (
    <div className="mb-5 space-y-2">
      <div className="flex items-center gap-2 text-[12px] font-semibold uppercase tracking-[0.08em] text-fg-3">
        <Flame className="size-3.5" /> Hotfixes
      </div>
      {shown.map((h) => (
        <HotfixRow key={h.id} h={h} />
      ))}
    </div>
  );
}

function HotfixEditor({ guild, h, onClose }: { guild: Guild; h: Hotfix | "new" | null; onClose: () => void }) {
  const [d, setD] = useState({ title: "", body: "", severity: "fix" as Hotfix["severity"], channel: "hotfix" as Hotfix["channel"], versionMin: "", versionMax: "", published: true });
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!h) return;
    setD(h === "new" ? { title: "", body: "", severity: "fix", channel: "hotfix", versionMin: "", versionMax: "", published: true } : { title: h.title, body: h.body, severity: h.severity, channel: h.channel, versionMin: h.versionMin ?? "", versionMax: h.versionMax ?? "", published: h.published });
  }, [h]);
  return (
    <Modal open={!!h} onClose={onClose} label="Hotfix" className="max-w-xl">
      <ModalHeader title={h === "new" ? "Publish a hotfix" : "Edit hotfix"} sub="Members see it above the guild's builds." onClose={onClose} />
      <div className="space-y-3 px-6 pb-6 pt-2">
        <Input placeholder="What's fixed or what to watch out for" value={d.title} onChange={(e) => setD({ ...d, title: e.target.value })} wrapClassName="h-10" maxLength={200} />
        <textarea rows={5} placeholder="Details (markdown)" value={d.body} onChange={(e) => setD({ ...d, body: e.target.value })} className={TEXTAREA} />
        <div className="flex flex-wrap items-center gap-3">
          <Segmented size="sm" value={d.severity} onChange={(v) => setD({ ...d, severity: v })} options={[{ value: "info", label: "Info" }, { value: "fix", label: "Fix" }, { value: "critical", label: "Critical" }]} />
          <Segmented size="sm" value={d.channel} onChange={(v) => setD({ ...d, channel: v })} options={[{ value: "hotfix", label: "Hotfix" }, { value: "update", label: "Update" }, { value: "announcement", label: "Announcement" }]} />
        </div>
        <div className="flex items-center gap-2 text-[12px] text-fg-3">
          Affects versions
          <Input placeholder="from" value={d.versionMin} onChange={(e) => setD({ ...d, versionMin: e.target.value })} wrapClassName="h-8 w-28" maxLength={64} />
          to
          <Input placeholder="to" value={d.versionMax} onChange={(e) => setD({ ...d, versionMax: e.target.value })} wrapClassName="h-8 w-28" maxLength={64} />
        </div>
        <label className="flex items-center gap-2.5 text-[12.5px] text-fg-2">
          <Switch checked={d.published} onChange={(v) => setD({ ...d, published: v })} label="Visible to members" /> Visible to members
        </label>
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            loading={busy}
            disabled={!d.title.trim() || !d.body.trim()}
            onClick={async () => {
              setBusy(true);
              const ok = await saveHotfix(guild.id, { ...d, id: h && h !== "new" ? h.id : undefined });
              setBusy(false);
              if (ok) onClose();
            }}
          >
            {h === "new" ? "Publish" : "Save"}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

export function HotfixManager({ guild }: { guild: Guild }) {
  const list = useManage((s) => s.hotfixes[guild.id]);
  const [edit, setEdit] = useState<Hotfix | "new" | null>(null);
  useEffect(() => {
    void loadHotfixes(guild.id);
  }, [guild.id]);
  return (
    <div>
      <SectionTitle
        title="Hotfixes"
        hint="Short notes about fixes and known problems, shown above the guild's builds."
        action={
          <Button size="sm" variant="primary" icon={<Plus className="size-3.5" />} onClick={() => setEdit("new")}>
            Publish a hotfix
          </Button>
        }
      />
      <div className="space-y-2">
        {(list ?? []).map((h) => (
          <HotfixRow key={h.id} h={h} onEdit={() => setEdit(h)} />
        ))}
        {!list?.length && <Empty icon={<Flame className="size-5" />} title="No hotfixes" body="Ones you publish here show up for every member." />}
      </div>
      <HotfixEditor guild={guild} h={edit} onClose={() => setEdit(null)} />
    </div>
  );
}

/* ------------------------------------------------------------ manage forms */

const FIELD_TYPES: { value: FormField["type"]; label: string }[] = [
  { value: "text", label: "Short" },
  { value: "textarea", label: "Long" },
  { value: "select", label: "Choice" },
  { value: "checkbox", label: "Yes/no" },
  { value: "number", label: "Number" },
];

function FormEditor({ guild, form, onClose }: { guild: Guild; form: GuildForm | "new" | null; onClose: () => void }) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [fields, setFields] = useState<FormField[]>([]);
  const [open, setOpen] = useState(true);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!form) return;
    setTitle(form === "new" ? "" : form.title);
    setDescription(form === "new" ? "" : form.description);
    setFields(form === "new" ? [{ id: "q1", label: "", type: "text", required: true }] : form.fields);
    setOpen(form === "new" ? true : form.open);
  }, [form]);
  const patch = (i: number, p: Partial<FormField>) => setFields((fs) => fs.map((f, j) => (j === i ? { ...f, ...p } : f)));
  const move = (i: number, by: number) => setFields((fs) => {
    const next = [...fs];
    const [x] = next.splice(i, 1);
    next.splice(Math.max(0, Math.min(next.length, i + by)), 0, x);
    return next;
  });
  const valid = title.trim() && fields.length > 0 && fields.every((f) => f.label.trim() && (f.type !== "select" || (f.options ?? []).filter(Boolean).length >= 2));
  return (
    <Modal open={!!form} onClose={onClose} label="Form" className="max-w-2xl">
      <ModalHeader title={form === "new" ? "New form" : "Edit form"} sub="Members fill it in from the guild hall; you read the answers here." onClose={onClose} />
      <div className="max-h-[64vh] space-y-3 overflow-y-auto px-6 pb-2 pt-2">
        <Input placeholder="Title" value={title} onChange={(e) => setTitle(e.target.value)} wrapClassName="h-10" maxLength={200} />
        <textarea rows={2} placeholder="What it's for (optional)" value={description} onChange={(e) => setDescription(e.target.value)} className={TEXTAREA} maxLength={5000} />
        <div className="space-y-2">
          {fields.map((f, i) => (
            <div key={i} className="rounded-xl border border-line bg-ink-2/50 p-3">
              <div className="flex items-center gap-2">
                <Input placeholder={`Question ${i + 1}`} value={f.label} onChange={(e) => patch(i, { label: e.target.value })} wrapClassName="h-8 flex-1" maxLength={200} />
                <Segmented size="sm" value={f.type} onChange={(v) => patch(i, { type: v, options: v === "select" ? (f.options ?? ["", ""]) : undefined })} options={FIELD_TYPES} />
              </div>
              {f.type === "select" && (
                <Input
                  placeholder="Choices, separated by commas"
                  value={(f.options ?? []).join(", ")}
                  onChange={(e) => patch(i, { options: e.target.value.split(",").map((s) => s.trimStart()) })}
                  wrapClassName="mt-2 h-8"
                />
              )}
              <div className="mt-2 flex items-center gap-3 text-[12px] text-fg-3">
                <label className="flex items-center gap-2">
                  <Switch checked={f.required} onChange={(v) => patch(i, { required: v })} label="Required" /> Required
                </label>
                <div className="flex-1" />
                <Button size="xs" variant="ghost" icon={<ArrowUp className="size-3" />} disabled={i === 0} onClick={() => move(i, -1)} aria-label="Move up" />
                <Button size="xs" variant="ghost" icon={<ArrowDown className="size-3" />} disabled={i === fields.length - 1} onClick={() => move(i, 1)} aria-label="Move down" />
                <Button size="xs" variant="ghost" icon={<Trash className="size-3" />} onClick={() => setFields((fs) => fs.filter((_, j) => j !== i))} aria-label="Remove question" />
              </div>
            </div>
          ))}
          <Button size="sm" variant="ghost" icon={<Plus className="size-3.5" />} disabled={fields.length >= 40} onClick={() => setFields((fs) => [...fs, { id: `q${Date.now().toString(36)}`, label: "", type: "text", required: false }])}>
            Add a question
          </Button>
        </div>
      </div>
      <div className="flex items-center gap-3 px-6 py-5">
        <label className="flex items-center gap-2 text-[12.5px] text-fg-2">
          <Switch checked={open} onChange={setOpen} label="Open for answers" /> Open for answers
        </label>
        <div className="flex-1" />
        <Button variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        <Button
          variant="primary"
          loading={busy}
          disabled={!valid}
          onClick={async () => {
            setBusy(true);
            const ok = await saveForm(guild.id, { id: form && form !== "new" ? form.id : undefined, title, description, open, fields: fields.map((f) => ({ ...f, label: f.label.trim(), options: f.type === "select" ? (f.options ?? []).map((o) => o.trim()).filter(Boolean) : undefined })) });
            setBusy(false);
            if (ok) onClose();
          }}
        >
          {form === "new" ? "Publish form" : "Save form"}
        </Button>
      </div>
    </Modal>
  );
}

function SubmissionsModal({ form, onClose }: { form: GuildForm | null; onClose: () => void }) {
  const [rows, setRows] = useState<FormSubmission[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!form) return;
    let alive = true;
    setRows(null);
    setError("");
    loadSubmissions(form)
      .then((r) => alive && setRows(r))
      .catch((e) => alive && setError(e instanceof Error ? e.message : String(e)));
    return () => {
      alive = false;
    };
  }, [form]);
  const show = (v: unknown) => (v === true ? "Yes" : v === false ? "No" : v === undefined || v === null || v === "" ? "—" : String(v));
  return (
    <Modal open={!!form} onClose={onClose} label="Answers" className="max-w-3xl">
      <ModalHeader title={form?.title ?? ""} sub={rows ? `${rows.length} ${rows.length === 1 ? "answer" : "answers"}` : undefined} onClose={onClose} />
      <div className="max-h-[66vh] overflow-y-auto px-6 pb-6 pt-1">
        {error ? (
          <p className="py-6 text-center text-[12.5px] text-fg-3">{error}</p>
        ) : !rows ? (
          <div className="flex items-center justify-center gap-2 py-8 text-[12.5px] text-fg-3">
            <Spinner className="size-3.5" /> Loading…
          </div>
        ) : !rows.length ? (
          <p className="py-6 text-center text-[12.5px] text-fg-3">No answers yet.</p>
        ) : (
          <div className="space-y-2">
            {rows.map((r) => (
              <div key={r.id} className="rounded-xl border border-line bg-ink-2/50 p-3">
                <div className="mb-1.5 flex items-baseline gap-2">
                  <span className="text-[13px] font-semibold">{r.name}</span>
                  <span className="text-[11px] text-fg-4">{ago(r.at)}</span>
                </div>
                <dl className="grid grid-cols-[minmax(0,180px)_1fr] gap-x-4 gap-y-1 text-[12.5px]">
                  {(form?.fields ?? []).map((f) => (
                    <div key={f.id} className="contents">
                      <dt className="truncate text-fg-3">{f.label}</dt>
                      <dd className="selectable whitespace-pre-line text-fg-2">{show(r.answers[f.id])}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            ))}
          </div>
        )}
      </div>
    </Modal>
  );
}

export function FormsManager({ guild }: { guild: Guild }) {
  const forms = useManage((s) => s.forms[guild.id]);
  const [edit, setEdit] = useState<GuildForm | "new" | null>(null);
  const [answers, setAnswers] = useState<GuildForm | null>(null);
  useEffect(() => {
    void loadForms(guild.id);
  }, [guild.id]);
  return (
    <div>
      <SectionTitle
        title="Forms"
        hint="Sign-ups, applications and feedback. Members answer once; sending again replaces their answers."
        action={
          <Button size="sm" variant="primary" icon={<Plus className="size-3.5" />} onClick={() => setEdit("new")}>
            New form
          </Button>
        }
      />
      <div className="space-y-2">
        {(forms ?? []).map((f) => (
          <div key={f.id} className="flex items-center gap-3 rounded-xl border border-line bg-ink-1 px-3.5 py-3">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="truncate text-[13.5px] font-semibold">{f.title}</span>
                <Chip className="h-5" tone={f.open ? "ok" : "neutral"}>
                  {f.open ? "Open" : "Closed"}
                </Chip>
              </div>
              <div className="mt-0.5 text-[11.5px] text-fg-3">
                {f.fields.length} questions · {f.submissions} answers · {ago(f.at)}
              </div>
            </div>
            <Switch checked={f.open} onChange={(v) => void saveForm(guild.id, { ...f, open: v })} label={f.open ? "Close form" : "Open form"} />
            <Button size="sm" variant="secondary" icon={<Inbox className="size-3.5" />} onClick={() => setAnswers(f)}>
              Answers
            </Button>
            <Button size="sm" variant="ghost" icon={<SquarePen className="size-3.5" />} onClick={() => setEdit(f)}>
              Edit
            </Button>
          </div>
        ))}
        {!forms?.length && <Empty icon={<ClipboardList className="size-5" />} title="No forms yet" body="Make a sign-up sheet for the next season or an application for new members." />}
      </div>
      <FormEditor guild={guild} form={edit} onClose={() => setEdit(null)} />
      <SubmissionsModal form={answers} onClose={() => setAnswers(null)} />
    </div>
  );
}

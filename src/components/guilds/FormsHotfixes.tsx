import { useEffect, useState } from "react";
import { ArrowDown, ArrowUp, Check, ClipboardList, Eye, EyeOff, Flame, Inbox, Lock, LockOpen, Plus, Siren, SquarePen, Trash, Wrench } from "lucide-react";
import { Button, Spinner } from "@/components/ui/Button";
import { Card, Chip, Input, Switch } from "@/components/ui/kit";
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
import { Mono, RelTime, StatusPill } from "@/components/adminkit/bits";
import { DetailDrawer, EntityHeader, SubHeading } from "@/components/adminkit/detail";
import { Field, Select, TextArea, TextInput, ToggleRow } from "@/components/adminkit/forms";
import { PageBody, PageHeader } from "@/components/adminkit/shell";
import { DataTable, EntityCell, FilterChip, SearchField, Toolbar } from "@/components/adminkit/table";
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


/* ------------------------------------------------------- manage: hotfixes */

const HOTFIX_BLANK = { title: "", body: "", severity: "fix" as Hotfix["severity"], channel: "hotfix" as Hotfix["channel"], versionMin: "", versionMax: "", published: true };

function HotfixDrawer({ guild, h, onClose }: { guild: Guild; h: Hotfix | "new" | null; onClose: () => void }) {
  const [d, setD] = useState(HOTFIX_BLANK);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!h) return;
    setD(h === "new" ? HOTFIX_BLANK : { title: h.title, body: h.body, severity: h.severity, channel: h.channel, versionMin: h.versionMin ?? "", versionMax: h.versionMax ?? "", published: h.published });
  }, [h]);
  const missing = !d.title.trim() ? "Add a title" : !d.body.trim() ? "Add the details" : null;
  return (
    <DetailDrawer
      open={!!h}
      onClose={onClose}
      label="Hotfix"
      header={<EntityHeader title={h === "new" ? "Publish a hotfix" : "Edit hotfix"} id={h && h !== "new" ? h.id : undefined} sub="Members see it above the guild's builds." />}
      footer={
        <>
          {missing && <span className="text-[11.5px] text-fg-4">{missing}</span>}
          <div className="flex-1" />
          <Button size="sm" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            size="sm"
            variant="primary"
            loading={busy}
            disabled={!!missing}
            onClick={async () => {
              setBusy(true);
              const ok = await saveHotfix(guild.id, { ...d, id: h && h !== "new" ? h.id : undefined });
              setBusy(false);
              if (ok) onClose();
            }}
          >
            {h === "new" ? "Publish" : "Save"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Title" aside={`${d.title.length}/200`}>
          <TextInput placeholder="What's fixed or what to watch out for" value={d.title} onChange={(e) => setD({ ...d, title: e.target.value })} maxLength={200} />
        </Field>
        <Field label="Details" hint="Markdown.">
          <TextArea rows={6} value={d.body} onChange={(e) => setD({ ...d, body: e.target.value })} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Severity">
            <Select value={d.severity} onChange={(e) => setD({ ...d, severity: e.target.value as Hotfix["severity"] })}>
              <option value="info">Info</option>
              <option value="fix">Fix</option>
              <option value="critical">Critical</option>
            </Select>
          </Field>
          <Field label="Channel">
            <Select value={d.channel} onChange={(e) => setD({ ...d, channel: e.target.value as Hotfix["channel"] })}>
              <option value="hotfix">Hotfix</option>
              <option value="update">Update</option>
              <option value="announcement">Announcement</option>
            </Select>
          </Field>
        </div>
        <Field label="Affects versions" hint="Optional range, e.g. 4.1.0 to 4.1.9.">
          <div className="flex items-center gap-2">
            <TextInput placeholder="from" value={d.versionMin} onChange={(e) => setD({ ...d, versionMin: e.target.value })} maxLength={64} className="font-mono" />
            <span className="text-[12px] text-fg-3">to</span>
            <TextInput placeholder="to" value={d.versionMax} onChange={(e) => setD({ ...d, versionMax: e.target.value })} maxLength={64} className="font-mono" />
          </div>
        </Field>
        <ToggleRow label="Visible to members" hint="Hidden hotfixes stay here as drafts.">
          <Switch checked={d.published} onChange={(v) => setD({ ...d, published: v })} label="Visible to members" />
        </ToggleRow>
      </div>
    </DetailDrawer>
  );
}

const SEV_TONE: Record<Hotfix["severity"], "info" | "ok" | "bad"> = { info: "info", fix: "ok", critical: "bad" };

export function HotfixManager({ guild }: { guild: Guild }) {
  const list = useManage((s) => s.hotfixes[guild.id]);
  const [edit, setEdit] = useState<Hotfix | "new" | null>(null);
  const [q, setQ] = useState("");
  useEffect(() => {
    void loadHotfixes(guild.id);
  }, [guild.id]);
  const rows = (list ?? []).filter((h) => `${h.title} ${h.body}`.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <div>
      <PageHeader
        title="Hotfixes"
        meta={list ? <span className="font-mono text-[12px] text-fg-3">{list.length}</span> : undefined}
        desc="Short notes about fixes and known problems, shown above the guild's builds."
        actions={
          <Button size="sm" variant="primary" icon={<Plus className="size-3.5" />} onClick={() => setEdit("new")}>
            Publish a hotfix
          </Button>
        }
      />
      <PageBody className="space-y-3">
        <Toolbar>
          <SearchField value={q} onChange={setQ} placeholder="Search hotfixes" />
        </Toolbar>
        <DataTable
          label="Hotfixes"
          rows={rows}
          rowKey={(h) => h.id}
          loading={!list}
          activeKey={edit && edit !== "new" ? edit.id : null}
          onRowClick={(h) => setEdit(h)}
          rowTone={(h) => (h.severity === "critical" ? "bad" : undefined)}
          defaultSort={{ id: "at", dir: "asc" }}
          empty={{ title: q ? `No hotfixes match "${q}"` : "No hotfixes", body: q ? undefined : "Ones you publish here show up for every member." }}
          columns={[
            { id: "title", header: "Title", sort: (h) => h.title.toLowerCase(), cell: (h) => <EntityCell title={h.title} sub={h.body.split("\n")[0]} /> },
            { id: "sev", header: "Severity", width: 110, sort: (h) => ["critical", "fix", "info"].indexOf(h.severity), cell: (h) => <StatusPill tone={SEV_TONE[h.severity]}>{h.severity === "critical" ? "Critical" : h.severity === "fix" ? "Fix" : "Info"}</StatusPill> },
            { id: "channel", header: "Channel", width: 120, sort: (h) => h.channel, cell: (h) => <span className="capitalize">{h.channel}</span> },
            { id: "versions", header: "Versions", width: 150, cell: (h) => (h.versionMin || h.versionMax ? <Mono className="text-fg-3">{`${h.versionMin ?? "…"} – ${h.versionMax ?? "…"}`}</Mono> : <span className="text-fg-4">All</span>) },
            { id: "vis", header: "Visibility", width: 110, sort: (h) => Number(!h.published), cell: (h) => (h.published ? <StatusPill tone="ok">Published</StatusPill> : <StatusPill tone="warn">Hidden</StatusPill>) },
            { id: "at", header: "Published", width: 120, sort: (h) => -h.at, cell: (h) => <RelTime at={h.at} /> },
          ]}
          rowMenu={(h) => [
            { label: "Edit", icon: <SquarePen />, onSelect: () => setEdit(h) },
            { label: h.published ? "Hide from members" : "Publish", icon: h.published ? <EyeOff /> : <Eye />, onSelect: () => void saveHotfix(guild.id, { ...h, published: !h.published }) },
          ]}
        />
      </PageBody>
      <HotfixDrawer guild={guild} h={edit} onClose={() => setEdit(null)} />
    </div>
  );
}

/* ---------------------------------------------------------- manage: forms */

const FIELD_TYPES: { value: FormField["type"]; label: string }[] = [
  { value: "text", label: "Short answer" },
  { value: "textarea", label: "Long answer" },
  { value: "select", label: "Choice" },
  { value: "checkbox", label: "Yes / no" },
  { value: "number", label: "Number" },
];

function FormDrawer({ guild, form, onClose }: { guild: Guild; form: GuildForm | "new" | null; onClose: () => void }) {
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
  const move = (i: number, by: number) =>
    setFields((fs) => {
      const next = [...fs];
      const [x] = next.splice(i, 1);
      next.splice(Math.max(0, Math.min(next.length, i + by)), 0, x);
      return next;
    });
  const badField = (f: FormField) => (!f.label.trim() ? "Write the question" : f.type === "select" && (f.options ?? []).filter(Boolean).length < 2 ? "Give at least two choices" : null);
  const problem = !title.trim() ? "Add a title" : !fields.length ? "Add a question" : fields.some(badField) ? "Finish every question" : null;
  return (
    <DetailDrawer
      open={!!form}
      onClose={onClose}
      width={560}
      label="Form"
      header={<EntityHeader title={form === "new" ? "New form" : "Edit form"} id={form && form !== "new" ? form.id : undefined} sub="Members fill it in from the guild hall; you read the answers here." />}
      footer={
        <>
          {problem && <span className="text-[11.5px] text-fg-4">{problem}</span>}
          <div className="flex-1" />
          <Button size="sm" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            size="sm"
            variant="primary"
            loading={busy}
            disabled={!!problem}
            onClick={async () => {
              setBusy(true);
              const ok = await saveForm(guild.id, { id: form && form !== "new" ? form.id : undefined, title, description, open, fields: fields.map((f) => ({ ...f, label: f.label.trim(), options: f.type === "select" ? (f.options ?? []).map((o) => o.trim()).filter(Boolean) : undefined })) });
              setBusy(false);
              if (ok) onClose();
            }}
          >
            {form === "new" ? "Publish form" : "Save form"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Title" aside={`${title.length}/200`}>
          <TextInput value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} />
        </Field>
        <Field label="Description" hint="What it's for. Optional.">
          <TextArea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={5000} />
        </Field>
        <ToggleRow label="Open for answers" hint="Closed forms stay visible here but members can't send them.">
          <Switch checked={open} onChange={setOpen} label="Open for answers" />
        </ToggleRow>
        <SubHeading right={<span className="text-[11px] text-fg-4 tabular">{fields.length}/40</span>}>Questions</SubHeading>
        <ol className="divide-y divide-line rounded-md border border-line">
          {fields.map((f, i) => {
            const bad = badField(f);
            return (
              <li key={i} className="space-y-2 px-3 py-3">
                <div className="flex items-center gap-2">
                  <span className="w-5 shrink-0 font-mono text-[11px] text-fg-4">{i + 1}</span>
                  <TextInput placeholder={`Question ${i + 1}`} value={f.label} onChange={(e) => patch(i, { label: e.target.value })} maxLength={200} className="flex-1" />
                  <Select value={f.type} onChange={(e) => patch(i, { type: e.target.value as FormField["type"], options: e.target.value === "select" ? (f.options ?? ["", ""]) : undefined })} className="w-36">
                    {FIELD_TYPES.map((t) => (
                      <option key={t.value} value={t.value}>
                        {t.label}
                      </option>
                    ))}
                  </Select>
                </div>
                {f.type === "select" && (
                  <div className="pl-7">
                    <TextInput placeholder="Choices, separated by commas" value={(f.options ?? []).join(", ")} onChange={(e) => patch(i, { options: e.target.value.split(",").map((s) => s.trimStart()) })} />
                  </div>
                )}
                <div className="flex items-center gap-2 pl-7 text-[12px] text-fg-3">
                  <Switch checked={f.required} onChange={(v) => patch(i, { required: v })} label="Required" /> Required
                  {bad && <span className="ml-2 text-bad">{bad}</span>}
                  <div className="flex-1" />
                  <Button size="xs" variant="ghost" icon={<ArrowUp className="size-3" />} disabled={i === 0} onClick={() => move(i, -1)} aria-label="Move up" />
                  <Button size="xs" variant="ghost" icon={<ArrowDown className="size-3" />} disabled={i === fields.length - 1} onClick={() => move(i, 1)} aria-label="Move down" />
                  <Button size="xs" variant="ghost" icon={<Trash className="size-3" />} onClick={() => setFields((fs) => fs.filter((_, j) => j !== i))} aria-label="Remove question" />
                </div>
              </li>
            );
          })}
        </ol>
        <Button size="sm" variant="secondary" icon={<Plus className="size-3.5" />} disabled={fields.length >= 40} onClick={() => setFields((fs) => [...fs, { id: `q${Date.now().toString(36)}`, label: "", type: "text", required: false }])}>
          Add a question
        </Button>
      </div>
    </DetailDrawer>
  );
}

function AnswersDrawer({ form, onClose }: { form: GuildForm | null; onClose: () => void }) {
  const [rows, setRows] = useState<FormSubmission[] | null>(null);
  const [error, setError] = useState("");
  const [seq, setSeq] = useState(0);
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
  }, [form, seq]);
  const show = (v: unknown) => (v === true ? "Yes" : v === false ? "No" : v === undefined || v === null || v === "" ? "—" : String(v));
  const fields = form?.fields ?? [];
  return (
    <DetailDrawer open={!!form} onClose={onClose} width={720} label="Answers" header={<EntityHeader title={form?.title ?? ""} id={form?.id} sub={rows ? `${rows.length} ${rows.length === 1 ? "answer" : "answers"}` : "Answers"} />}>
      <DataTable
        label="Answers"
        rows={rows ?? []}
        rowKey={(r) => r.id}
        loading={!rows && !error}
        error={error || null}
        onRetry={() => setSeq((n) => n + 1)}
        empty={{ title: "No answers yet" }}
        pageSize={25}
        defaultSort={{ id: "at", dir: "asc" }}
        columns={[
          { id: "name", header: "Member", width: 150, sort: (r) => r.name.toLowerCase(), cell: (r) => <span className="block truncate font-medium text-fg">{r.name}</span> },
          ...fields.slice(0, 4).map((f) => ({ id: `f-${f.id}`, header: f.label, sort: (r: FormSubmission) => show(r.answers[f.id]), cell: (r: FormSubmission) => <span className="selectable block truncate" title={show(r.answers[f.id])}>{show(r.answers[f.id])}</span> })),
          { id: "at", header: "Sent", width: 100, sort: (r) => -r.at, cell: (r) => <RelTime at={r.at} /> },
        ]}
      />
      {fields.length > 4 && <p className="mt-2 text-[11.5px] text-fg-4">Showing the first 4 of {fields.length} questions; hover a cell for the full answer.</p>}
    </DetailDrawer>
  );
}

export function FormsManager({ guild }: { guild: Guild }) {
  const forms = useManage((s) => s.forms[guild.id]);
  const [edit, setEdit] = useState<GuildForm | "new" | null>(null);
  const [answers, setAnswers] = useState<GuildForm | null>(null);
  const [view, setView] = useState<"all" | "open" | "closed">("all");
  useEffect(() => {
    void loadForms(guild.id);
  }, [guild.id]);
  const all = forms ?? [];
  const rows = all.filter((f) => (view === "open" ? f.open : view === "closed" ? !f.open : true));
  return (
    <div>
      <PageHeader
        title="Forms"
        meta={forms ? <span className="font-mono text-[12px] text-fg-3">{all.length}</span> : undefined}
        desc="Sign-ups, applications and feedback. Members answer once; sending again replaces their answers."
        actions={
          <Button size="sm" variant="primary" icon={<Plus className="size-3.5" />} onClick={() => (setAnswers(null), setEdit("new"))}>
            New form
          </Button>
        }
      />
      <PageBody className="space-y-3">
        <Toolbar>
          <FilterChip on={view === "all"} onClick={() => setView("all")} count={all.length}>
            All
          </FilterChip>
          <FilterChip on={view === "open"} onClick={() => setView("open")} count={all.filter((f) => f.open).length}>
            Open
          </FilterChip>
          <FilterChip on={view === "closed"} onClick={() => setView("closed")} count={all.filter((f) => !f.open).length}>
            Closed
          </FilterChip>
        </Toolbar>
        <DataTable
          label="Forms"
          rows={rows}
          rowKey={(f) => f.id}
          loading={!forms}
          onRowClick={(f) => (setEdit(null), setAnswers(f))}
          activeKey={answers?.id ?? (edit && edit !== "new" ? edit.id : null)}
          empty={{ title: "No forms yet", body: "Make a sign-up sheet for the next season or an application for new members." }}
          columns={[
            { id: "title", header: "Form", sort: (f) => f.title.toLowerCase(), cell: (f) => <EntityCell title={f.title} sub={f.description || undefined} /> },
            { id: "state", header: "Status", width: 100, sort: (f) => Number(!f.open), cell: (f) => (f.open ? <StatusPill tone="ok">Open</StatusPill> : <StatusPill>Closed</StatusPill>) },
            { id: "q", header: "Questions", width: 100, align: "right", sort: (f) => f.fields.length, cell: (f) => <span className="tabular">{f.fields.length}</span> },
            { id: "n", header: "Answers", width: 100, align: "right", sort: (f) => f.submissions, cell: (f) => <span className="tabular">{f.submissions}</span> },
            { id: "at", header: "Created", width: 120, sort: (f) => -f.at, cell: (f) => <RelTime at={f.at} /> },
          ]}
          rowMenu={(f) => [
            { label: "Read answers", icon: <Inbox />, onSelect: () => (setEdit(null), setAnswers(f)) },
            { label: "Edit form", icon: <SquarePen />, onSelect: () => (setAnswers(null), setEdit(f)) },
            { label: f.open ? "Close form" : "Reopen form", icon: f.open ? <Lock /> : <LockOpen />, onSelect: () => void saveForm(guild.id, { ...f, open: !f.open }) },
          ]}
        />
      </PageBody>
      <FormDrawer guild={guild} form={edit} onClose={() => setEdit(null)} />
      <AnswersDrawer form={answers} onClose={() => setAnswers(null)} />
    </div>
  );
}

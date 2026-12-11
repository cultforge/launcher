/** Broadcasts: compose an in-app notice or an email (settings-style form with a preview) and the sent history as a table. */
import { useEffect, useState } from "react";
import { Bell, Globe, Mail, Send, Users, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { adminApi } from "@/lib/adminApi";
import { pickAdminString, rowId, toTime, type Rec } from "@/lib/adminParse";
import { cn } from "@/lib/cn";
import { RelTime, StatusPill } from "@/components/adminkit/bits";
import { Field, SettingsSection, TextArea, TextInput } from "@/components/adminkit/forms";
import { PageBody, PageHeader, Tabs } from "@/components/adminkit/shell";
import { DataTable, type Column } from "@/components/adminkit/table";
import { listNames, userTarget } from "../actions";
import { askConfirm } from "../confirmStore";
import { useAuthOverview, useNotices, useUsers } from "../feeds";
import { useIntent, type Recipient } from "../intent";
import { UserPicker } from "../UserPicker";

type Channel = "notice" | "mail" | "sent";

export function BroadcastsSection() {
  const intent = useIntent((s) => s.recipients);
  const [channel, setChannel] = useState<Channel>("notice");
  const [audience, setAudience] = useState<"everyone" | "people">("people");
  const [to, setTo] = useState<Recipient[]>([]);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [mailTo, setMailTo] = useState("");
  const [subject, setSubject] = useState("");
  const [mailBody, setMailBody] = useState("");
  const recent = useNotices();
  const auth = useAuthOverview();
  const people = useUsers();
  const nameOf = (id: string) => {
    const u = people.data?.rows.find((r) => rowId(r, "user_id") === id);
    return u ? userTarget(u) : id;
  };

  // "Notify…" from People or a profile lands here with the recipients filled in.
  useEffect(() => {
    if (!intent) return;
    setChannel("notice");
    setAudience("people");
    setTo(intent);
    useIntent.setState({ recipients: null });
  }, [intent]);

  const reach = auth.data?.accounts ?? null;
  const canSend = !!title.trim() && (audience === "everyone" || to.length > 0);
  const mailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mailTo.trim());

  const sendNotice = () => {
    const everyone = audience === "everyone";
    askConfirm({
      title: everyone ? "Broadcast to everyone" : `Notify ${to.length} ${to.length === 1 ? "person" : "people"}`,
      target: everyone ? "Every active user" : listNames(to.map((r) => r.label)),
      risk: everyone ? "high" : "medium",
      effects: everyone
        ? [`Lands in the notification panel of every active account${reach ? ` (about ${reach.toLocaleString()})` : ""}.`, "It can't be recalled once sent."]
        : ["Lands in their notification panel.", "It can't be recalled once sent."],
      body: (
        <div className="rounded-md border border-line bg-ink-2 px-3 py-2">
          <div className="font-medium text-fg">{title.trim()}</div>
          {body.trim() && <div className="mt-0.5 line-clamp-3 whitespace-pre-wrap text-[12px] text-fg-3">{body.trim()}</div>}
        </div>
      ),
      confirmLabel: everyone ? "Broadcast" : "Send",
      run: () => adminApi.sendNotification({ title: title.trim(), kind: "admin.notice", body: body.trim(), ...(everyone ? { all_active: true } : { user_ids: to.map((r) => r.id) }) }),
      success: everyone ? "Broadcast sent" : "Notification sent",
      invalidates: ["notices"],
      after: () => {
        setTitle("");
        setBody("");
        setTo([]);
      },
    });
  };

  const sendMail = () =>
    askConfirm({
      title: "Send email",
      target: mailTo.trim(),
      risk: "medium",
      effects: ["Sent from CultForge's support address.", "Email can't be recalled."],
      body: (
        <div className="rounded-md border border-line bg-ink-2 px-3 py-2">
          <div className="font-medium text-fg">{subject.trim()}</div>
          {mailBody && <div className="mt-0.5 line-clamp-4 whitespace-pre-wrap text-[12px] text-fg-3">{mailBody}</div>}
        </div>
      ),
      confirmLabel: "Send email",
      run: () => adminApi.sendMail({ to: mailTo.trim(), subject: subject.trim(), body_text: mailBody }),
      success: "Email queued",
      after: () => {
        setMailTo("");
        setSubject("");
        setMailBody("");
      },
    });


  const sent = recent.data ?? [];
  const sentCols: Column<Rec>[] = [
    { id: "when", header: "Sent", width: 110, sort: (r) => -(toTime(r.created_at ?? r.ts) ?? 0), cell: (r) => <RelTime at={toTime(r.created_at ?? r.ts)} /> },
    {
      id: "title",
      header: "Title",
      sort: (r) => pickAdminString(r, ["title", "subject"], ""),
      cell: (r) => (
        <div className="min-w-0 leading-tight">
          <div className="truncate font-medium text-fg">{pickAdminString(r, ["title", "subject"])}</div>
          {pickAdminString(r, ["body", "message"], "") && <div className="truncate text-[11px] text-fg-3">{pickAdminString(r, ["body", "message"])}</div>}
        </div>
      ),
    },
    {
      id: "to",
      header: "Audience",
      width: "20%",
      sort: (r) => pickAdminString(r, ["user_id", "user_handle"], ""),
      cell: (r) => {
        const user = pickAdminString(r, ["user_id", "user_handle"], "");
        return user ? <span className="block truncate">{nameOf(user)}</span> : <StatusPill tone="accent">Everyone</StatusPill>;
      },
    },
    { id: "by", header: "Sent by", width: "16%", sort: (r) => pickAdminString(r, ["sent_by", "actor_name", "actor_id"], ""), cell: (r) => <span className="block truncate text-fg-3">{pickAdminString(r, ["sent_by", "actor_name", "actor_id"])}</span> },
  ];

  return (
    <div>
      <PageHeader
        title="Broadcasts"
        desc="Talk to players: an in-app notification to some people or everyone, or a single email. Everything here needs write access and asks before sending."
        tabs={
          <Tabs<Channel>
            value={channel}
            onChange={setChannel}
            tabs={[
              { id: "notice", label: "Notification" },
              { id: "mail", label: "Email" },
              { id: "sent", label: "Sent", count: recent.data ? sent.length : null },
            ]}
          />
        }
      />
      <PageBody>
        {channel === "notice" && (
          <form
            className="max-w-[1000px]"
            onSubmit={(e) => {
              e.preventDefault();
              if (canSend) sendNotice();
            }}
          >
            <SettingsSection title="Audience" desc="Specific people, or every active account. Broadcasting to everyone is high risk: hold to send.">
              <div role="radiogroup" aria-label="Audience" className="grid grid-cols-2 gap-2">
                {(
                  [
                    ["people", Users, "Specific people", "Search and add recipients"],
                    ["everyone", Globe, "Everyone", reach ? `About ${reach.toLocaleString()} accounts` : "Every active account"],
                  ] as const
                ).map(([v, Icon, label, sub]) => (
                  <button
                    key={v}
                    type="button"
                    role="radio"
                    onClick={() => setAudience(v)}
                    aria-checked={audience === v}
                    className={cn("flex items-start gap-2.5 rounded-md border px-3 py-2.5 text-left transition-colors", audience === v ? (v === "everyone" ? "border-bad/50 bg-bad/[0.04]" : "border-accent/50 bg-accent/[0.04]") : "border-line hover:border-line-2")}
                  >
                    <Icon className={cn("mt-0.5 size-4", audience === v ? (v === "everyone" ? "text-bad" : "text-accent") : "text-fg-3")} />
                    <span>
                      <span className="block text-[12.5px] font-medium text-fg">{label}</span>
                      <span className="block text-[11.5px] text-fg-3">{sub}</span>
                    </span>
                  </button>
                ))}
              </div>
              {audience === "people" && (
                <Field label="Recipients" hint="Name, handle, email, or paste an id." aside={to.length ? `${to.length} added` : undefined}>
                  {to.length > 0 && (
                    <div className="mb-1.5 flex flex-wrap gap-1.5">
                      {to.map((r) => (
                        <span key={r.id} className="inline-flex h-6 items-center gap-1 rounded-[5px] border border-line-2 bg-ink-3 pl-2 pr-0.5 text-[12px] text-fg">
                          {r.label}
                          <button type="button" aria-label={`Remove ${r.label}`} onClick={() => setTo(to.filter((x) => x.id !== r.id))} className="grid size-5 place-items-center rounded text-fg-3 hover:bg-white/[0.08] hover:text-fg">
                            <X className="size-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                  <UserPicker onPick={(r) => setTo((t) => (t.some((x) => x.id === r.id) ? t : [...t, r]))} exclude={to.map((r) => r.id)} placeholder="Add a person" />
                </Field>
              )}
            </SettingsSection>
            <SettingsSection title="Message" desc="Shown in the launcher's notification panel, from CultForge staff.">
              <Field label="Title" aside={`${title.length} / 120`}>
                <TextInput value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Scheduled maintenance tonight" maxLength={120} />
              </Field>
              <Field label="Message" aside={`${body.length} / 500`}>
                <TextArea value={body} onChange={(e) => setBody(e.target.value.slice(0, 500))} rows={4} placeholder="What should people know, and what should they do?" />
              </Field>
            </SettingsSection>
            <SettingsSection title="Preview" desc="As it lands in the launcher.">
              <div className="flex gap-3 rounded-md border border-line bg-ink-1 p-3">
                <Bell className="mt-0.5 size-4 shrink-0 text-fg-3" />
                <div className="min-w-0">
                  <div className="text-[13px] font-semibold text-fg">{title.trim() || <span className="text-fg-4">Your title</span>}</div>
                  <div className="mt-0.5 whitespace-pre-wrap text-[12px] leading-relaxed text-fg-2">{body.trim() || <span className="text-fg-4">Your message appears here.</span>}</div>
                  <div className="mt-1.5 text-[11px] text-fg-4">From CultForge staff · now</div>
                </div>
              </div>
              <div className="flex items-center justify-end gap-3">
                {!canSend && <span className="text-[11.5px] text-fg-3">{!title.trim() ? "Add a title to send." : "Add at least one recipient."}</span>}
                <Button type="submit" size="sm" variant={audience === "everyone" ? "danger" : "primary"} icon={<Send className="size-3.5" />} disabled={!canSend}>
                  {audience === "everyone" ? "Broadcast to everyone…" : to.length ? `Send to ${to.length}…` : "Send…"}
                </Button>
              </div>
            </SettingsSection>
          </form>
        )}

        {channel === "mail" && (
          <form
            className="max-w-[1000px]"
            onSubmit={(e) => {
              e.preventDefault();
              if (mailOk && subject.trim()) sendMail();
            }}
          >
            <SettingsSection title="Recipient" desc="One address, sent from CultForge's support address. Use notifications for groups.">
              <Field label="To" error={mailTo.trim() && !mailOk ? "That doesn't look like an email address" : null}>
                <TextInput value={mailTo} onChange={(e) => setMailTo(e.target.value)} placeholder="player@example.com" invalid={!!mailTo.trim() && !mailOk} />
              </Field>
            </SettingsSection>
            <SettingsSection title="Message" desc="Plain text. Email can't be recalled.">
              <Field label="Subject">
                <TextInput value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="About your account" />
              </Field>
              <Field label="Body">
                <TextArea value={mailBody} onChange={(e) => setMailBody(e.target.value)} rows={8} />
              </Field>
              <div className="flex justify-end">
                <Button type="submit" size="sm" variant="primary" icon={<Mail className="size-3.5" />} disabled={!mailOk || !subject.trim()}>
                  Send email…
                </Button>
              </div>
            </SettingsSection>
          </form>
        )}

        {channel === "sent" && (
          <DataTable
            label="Sent notifications"
            rows={sent}
            columns={sentCols}
            rowKey={(r) => pickAdminString(r, ["id"], `${pickAdminString(r, ["title"], "")}-${pickAdminString(r, ["created_at", "ts"], "")}`)}
            loading={recent.loading}
            error={recent.error}
            onRetry={() => void recent.reload()}
            empty={{ title: "Nothing sent yet", body: "Notifications you send show up here." }}
          />
        )}
      </PageBody>
    </div>
  );
}

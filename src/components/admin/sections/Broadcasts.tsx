/** Broadcasts: compose an in-app notice or an email with a live preview, and see what went out. */
import { useEffect, useState } from "react";
import { Bell, Globe, Mail, Megaphone, Send, Users, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input, Segmented } from "@/components/ui/kit";
import { adminApi } from "@/lib/adminApi";
import { fullTime, pickAdminString, relTime, rowId } from "@/lib/adminParse";
import { cn } from "@/lib/cn";
import { listNames, userTarget } from "../actions";
import { askConfirm } from "../confirmStore";
import { useAuthOverview, useNotices, useUsers } from "../feeds";
import { useIntent, type Recipient } from "../intent";
import { Field, Gate, PageHead, TextArea, Widget } from "../ui";
import { UserPicker } from "../UserPicker";

type Channel = "notice" | "mail";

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
  const canSend = title.trim() && (audience === "everyone" || to.length > 0);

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
        <div className="rounded-lg border border-line bg-ink-2 px-3 py-2">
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
        <div className="rounded-lg border border-line bg-ink-2 px-3 py-2">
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

  return (
    <div>
      <PageHead title="Broadcasts" desc="Talk to players: an in-app notification to some people or everyone, or a single email. Everything here needs write access and asks before sending." />
      <div className="grid gap-3 xl:grid-cols-[minmax(0,1.25fr)_minmax(360px,1fr)]">
        <Widget
          title="Compose"
          icon={<Megaphone />}
          action={
            <Segmented<Channel>
              size="sm"
              value={channel}
              onChange={setChannel}
              options={[
                { value: "notice", label: "Notification" },
                { value: "mail", label: "Email" },
              ]}
            />
          }
        >
          {channel === "notice" ? (
            <form
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                if (canSend) sendNotice();
              }}
            >
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    ["people", Users, "Specific people", "Search and add recipients"],
                    ["everyone", Globe, "Everyone", reach ? `About ${reach.toLocaleString()} accounts · hold to send` : "Every active account · hold to send"],
                  ] as const
                ).map(([v, Icon, label, sub]) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => setAudience(v)}
                    aria-pressed={audience === v}
                    className={cn("flex items-start gap-3 rounded-xl border px-3.5 py-3 text-left transition-colors", audience === v ? (v === "everyone" ? "border-bad/40 bg-bad/[0.05]" : "border-accent/40 bg-accent/[0.05]") : "border-line hover:border-line-2")}
                  >
                    <Icon className={cn("mt-0.5 size-4", audience === v ? (v === "everyone" ? "text-bad" : "text-accent") : "text-fg-3")} />
                    <span>
                      <span className="block text-[12.5px] font-medium text-fg">{label}</span>
                      <span className="block text-[11px] text-fg-3">{sub}</span>
                    </span>
                  </button>
                ))}
              </div>
              {audience === "people" && (
                <Field label="Recipients" hint="Name, handle, email, or paste an id.">
                  {to.length > 0 && (
                    <div className="mb-1 flex flex-wrap gap-1.5">
                      {to.map((r) => (
                        <span key={r.id} className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-line-2 bg-ink-3 pl-2.5 pr-1 text-[12px] text-fg">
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
              <Field label="Title">
                <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Scheduled maintenance tonight" maxLength={120} />
              </Field>
              <Field label="Message" hint={`${body.length} / 500`}>
                <TextArea value={body} onChange={(e) => setBody(e.target.value.slice(0, 500))} rows={4} placeholder="What should people know, and what should they do?" />
              </Field>
              <div className="flex items-center justify-end gap-2 border-t border-line pt-4">
                <Button type="submit" variant={audience === "everyone" ? "danger" : "primary"} icon={<Send className="size-3.5" />} disabled={!canSend}>
                  {audience === "everyone" ? "Broadcast to everyone…" : to.length ? `Send to ${to.length}…` : "Send…"}
                </Button>
              </div>
            </form>
          ) : (
            <form
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                if (mailTo.trim() && subject.trim()) sendMail();
              }}
            >
              <Field label="To" hint="One address. Use notifications for groups.">
                <Input value={mailTo} onChange={(e) => setMailTo(e.target.value)} placeholder="player@example.com" />
              </Field>
              <Field label="Subject">
                <Input value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="About your account" />
              </Field>
              <Field label="Body">
                <TextArea value={mailBody} onChange={(e) => setMailBody(e.target.value)} rows={7} />
              </Field>
              <div className="flex justify-end border-t border-line pt-4">
                <Button type="submit" variant="primary" icon={<Mail className="size-3.5" />} disabled={!mailTo.trim() || !subject.trim()}>
                  Send email…
                </Button>
              </div>
            </form>
          )}
        </Widget>

        <div className="space-y-3">
          <Widget title="Preview" meta={channel === "notice" ? "as it lands in the launcher" : "as the mail reads"}>
            {channel === "notice" ? (
              <div className="rounded-2xl border border-line-2 bg-ink-2 p-3">
                <div className="mb-2 flex items-center justify-between text-[11px] text-fg-3">
                  <span className="flex items-center gap-1.5">
                    <Bell className="size-3.5" /> Notifications
                  </span>
                  <span>now</span>
                </div>
                <div className="flex gap-3 rounded-xl bg-ink-3 p-3">
                  <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-accent/15 text-accent">
                    <Megaphone className="size-4" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-[13px] font-semibold text-fg">{title.trim() || <span className="text-fg-4">Your title</span>}</div>
                    <div className="mt-0.5 whitespace-pre-wrap text-[12px] leading-relaxed text-fg-2">{body.trim() || <span className="text-fg-4">Your message appears here.</span>}</div>
                    <div className="mt-1.5 text-[10.5px] text-fg-4">From CultForge staff</div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="rounded-2xl border border-line-2 bg-ink-2 p-4">
                <div className="border-b border-line pb-2 text-[11.5px] text-fg-3">
                  <div>
                    To <span className="text-fg-2">{mailTo || "…"}</span>
                  </div>
                  <div className="mt-0.5 text-[13px] font-semibold text-fg">{subject || <span className="text-fg-4">Subject</span>}</div>
                </div>
                <div className="mt-3 min-h-[80px] whitespace-pre-wrap text-[12.5px] leading-relaxed text-fg-2">{mailBody || <span className="text-fg-4">Body</span>}</div>
              </div>
            )}
          </Widget>

          <Widget title="Recently sent" icon={<Send />} meta={recent.data ? `${recent.data.length}` : undefined} bodyClassName="p-2">
            <Gate loading={recent.loading} error={recent.error} empty={!recent.data?.length} onRetry={() => void recent.reload()} emptyTitle="Nothing sent yet" skeleton={4}>
              <ul className="space-y-px">
                {(recent.data ?? []).map((r, i) => {
                  const user = pickAdminString(r, ["user_id", "user_handle"], "");
                  return (
                    <li key={pickAdminString(r, ["id"], String(i))} className="flex gap-3 rounded-lg px-2 py-2">
                      <span className={cn("mt-1 w-[3px] shrink-0 self-stretch rounded-full", user ? "bg-fg-4" : "bg-accent/70")} />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[12.5px] font-medium text-fg">{pickAdminString(r, ["title", "subject"])}</div>
                        {pickAdminString(r, ["body", "message"], "") && <div className="truncate text-[11.5px] text-fg-3">{pickAdminString(r, ["body", "message"])}</div>}
                        <div className="mt-0.5 text-[11px] text-fg-4">
                          {user ? `To ${nameOf(user)}` : "Everyone"} · by {pickAdminString(r, ["sent_by", "actor_name", "actor_id"])}
                        </div>
                      </div>
                      <span className="shrink-0 text-[11px] text-fg-3" title={fullTime(r.created_at)}>
                        {relTime(r.created_at ?? r.ts)}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </Gate>
          </Widget>
        </div>
      </div>
    </div>
  );
}

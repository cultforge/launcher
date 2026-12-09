import { useState } from "react";
import { Bell, Mail } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/kit";
import { adminApi } from "@/lib/adminApi";
import { extractAdminRows, fullTime, pickAdminString, relTime, type Rec } from "@/lib/adminParse";
import { AdminPage, DataTable, Field, Panel, ReloadButton, StatusChip, TextArea, useAdminConfirm, type Column } from "../ui";
import { useAdminLoad } from "../hooks";

export function CommsSection() {
  const { ask, dialog } = useAdminConfirm();
  const recent = useAdminLoad(async () => extractAdminRows(await adminApi.listNotificationsRecent()), "recent");

  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [to, setTo] = useState("");
  const [mailTo, setMailTo] = useState("");
  const [subject, setSubject] = useState("");
  const [mailBody, setMailBody] = useState("");

  const sendNotice = () => {
    const user = to.trim();
    ask({
      title: user ? "Send notification" : "Broadcast notification",
      target: user ? user : "Every active user",
      body: (
        <>
          <div className="font-medium text-fg">{title}</div>
          {body && <div className="mt-1 whitespace-pre-wrap text-fg-3">{body}</div>}
        </>
      ),
      confirmLabel: user ? "Send" : "Broadcast",
      danger: !user,
      run: () => adminApi.sendNotification({ title: title.trim(), kind: "admin.notice", body: body.trim(), ...(user ? { user_ids: [user] } : { all_active: true }) }),
      success: user ? "Notification sent" : "Broadcast sent",
      after: () => {
        setTitle("");
        setBody("");
        void recent.reload();
      },
    });
  };

  const sendMail = () =>
    ask({
      title: "Send mail",
      target: mailTo.trim(),
      body: (
        <>
          <div className="font-medium text-fg">{subject}</div>
          {mailBody && <div className="mt-1 line-clamp-4 whitespace-pre-wrap text-fg-3">{mailBody}</div>}
        </>
      ),
      confirmLabel: "Send mail",
      run: () => adminApi.sendMail({ to: mailTo.trim(), subject: subject.trim(), body_text: mailBody }),
      success: "Mail queued",
      after: () => {
        setMailTo("");
        setSubject("");
        setMailBody("");
      },
    });

  const columns: Column<Rec>[] = [
    { key: "when", header: "When", className: "whitespace-nowrap", render: (r) => <span title={fullTime(r.created_at ?? r.ts)}>{relTime(r.created_at ?? r.ts)}</span> },
    {
      key: "title",
      header: "Notification",
      render: (r) => (
        <div className="min-w-0">
          <div className="truncate text-fg">{pickAdminString(r, ["title", "subject"])}</div>
          {pickAdminString(r, ["body", "message"], "") && <div className="truncate text-[11.5px] text-fg-3">{pickAdminString(r, ["body", "message"])}</div>}
        </div>
      ),
    },
    {
      key: "target",
      header: "To",
      render: (r) => {
        const user = pickAdminString(r, ["user_id", "user_handle"], "");
        return user ? <span className="font-mono text-[11.5px]">{user}</span> : <StatusChip tone="info">Broadcast</StatusChip>;
      },
    },
    { key: "by", header: "Sent by", render: (r) => pickAdminString(r, ["sent_by", "actor_name", "actor_id"]) },
  ];

  return (
    <AdminPage title="Comms" hint="Send an in-app notification or an email. Both need a step-up, and broadcasts reach every active user.">
      <div className="grid gap-3 lg:grid-cols-2">
        <Panel title={<span className="flex items-center gap-2"><Bell className="size-4 text-fg-3" />Notification</span>} hint="Leave the recipient empty to broadcast.">
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (title.trim()) sendNotice();
            }}
          >
            <Field label="Title">
              <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Scheduled maintenance tonight" />
            </Field>
            <Field label="Recipient" hint="A user id or username. Empty = all active users.">
              <Input value={to} onChange={(e) => setTo(e.target.value)} placeholder="usr_… (optional)" className="font-mono text-[12px]" />
            </Field>
            <Field label="Message">
              <TextArea value={body} onChange={(e) => setBody(e.target.value)} rows={4} placeholder="What should people know?" />
            </Field>
            <Button type="submit" variant="primary" size="sm" disabled={!title.trim()}>
              {to.trim() ? "Send notification" : "Broadcast…"}
            </Button>
          </form>
        </Panel>
        <Panel title={<span className="flex items-center gap-2"><Mail className="size-4 text-fg-3" />Email</span>} hint="Sent from CultForge's support address.">
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (mailTo.trim() && subject.trim()) sendMail();
            }}
          >
            <Field label="To">
              <Input value={mailTo} onChange={(e) => setMailTo(e.target.value)} placeholder="player@example.com" />
            </Field>
            <Field label="Subject">
              <Input value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="About your account" />
            </Field>
            <Field label="Body">
              <TextArea value={mailBody} onChange={(e) => setMailBody(e.target.value)} rows={4} />
            </Field>
            <Button type="submit" variant="primary" size="sm" disabled={!mailTo.trim() || !subject.trim()}>
              Send mail…
            </Button>
          </form>
        </Panel>
      </div>

      <div className="mb-3 mt-7 flex items-center justify-between">
        <h3 className="text-[13px] font-semibold text-fg">Recent notifications</h3>
        <ReloadButton onClick={() => void recent.reload()} loading={recent.loading} />
      </div>
      <DataTable
        columns={columns}
        rows={recent.data ?? []}
        rowKey={(r, i) => pickAdminString(r, ["id"], String(i))}
        loading={recent.loading}
        error={recent.error}
        onRetry={() => void recent.reload()}
        empty="No recent notifications"
      />
      {dialog}
    </AdminPage>
  );
}

import { useState } from "react";
import { ChevronDown, Copy, KeyRound, ShieldCheck, User, Users } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/kit";
import { Menu, Modal, ModalHeader } from "@/components/ui/Overlay";
import type { Guild } from "@/data/types";
import { copy } from "@/lib/actions";
import { useNow } from "@/lib/hooks";
import { approveDevice, createPairing, DEVICE_LINK_URL, loadNodes, type PairingCode } from "@/stores/agentsLive";
import { toast } from "@/stores/ui";

/** "Just me" or one of the guilds where you manage agents (the node is attached to it). */
function OwnerPicker({ guilds, value, onChange }: { guilds: Guild[]; value: string; onChange: (id: string) => void }) {
  const picked = guilds.find((g) => g.id === value);
  if (!guilds.length) return null;
  return (
    <div>
      <span className="mb-1.5 block text-[12px] font-medium text-fg-2">Who the node works for</span>
      <Menu
        align="start"
        width={300}
        items={[
          { label: "Just me (personal servers)", icon: <User className="size-4" />, onSelect: () => onChange("") },
          "sep",
          ...guilds.map((g) => ({ label: g.name, hint: g.tag, icon: <Users className="size-4" />, onSelect: () => onChange(g.id) })),
        ]}
        trigger={({ toggle }) => (
          <button type="button" onClick={toggle} className="flex h-9 w-[300px] items-center gap-2 rounded-[10px] border border-line bg-ink-2 px-3 text-left text-[13px] text-fg hover:border-line-2">
            {picked ? <Users className="size-4 text-fg-3" /> : <User className="size-4 text-fg-3" />}
            <span className="flex-1 truncate">{picked ? picked.name : "Just me (personal servers)"}</span>
            <ChevronDown className="size-4 text-fg-4" />
          </button>
        )}
      />
      <div className="mt-1.5 text-[11.5px] text-fg-4">{picked ? `It joins ${picked.name} and can run the guild's servers.` : "It can run the personal servers you bind to it."}</div>
    </div>
  );
}

/** Approve the code `cf-agent login` prints (POST /v1/agents/device/approve). */
export function ApproveLoginModal({ open, onClose, guilds }: { open: boolean; onClose: () => void; guilds: Guild[] }) {
  const [code, setCode] = useState("");
  const [guildId, setGuildId] = useState("");
  const [busy, setBusy] = useState(false);
  const clean = code.trim().toUpperCase();
  const ok = /^[A-Z0-9-]{4,16}$/.test(clean);
  const close = () => {
    setCode("");
    setGuildId("");
    onClose();
  };
  const submit = async () => {
    if (!ok || busy) return;
    setBusy(true);
    const r = await approveDevice(clean, guildId || undefined);
    setBusy(false);
    if (r === "approved") {
      toast({ title: "Login approved", body: "The node signs in within a few seconds and shows up here.", tone: "ok" });
      window.setTimeout(() => void loadNodes(), 6000);
      close();
    } else if (r === "browser") {
      toast({ title: "Finish approving in your browser", body: "This helper can't send that approval itself yet, so CultForge's approval page opened with your code." });
      close();
    }
  };
  return (
    <Modal open={open} onClose={close} label="Approve a cf-agent login" className="max-w-[480px]">
      <ModalHeader title="Approve a cf-agent login" sub="Run cf-agent login on the machine. It prints a short code: enter it here to let that machine act for you." onClose={close} />
      <form
        className="space-y-5 px-6 pb-6 pt-3"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <div>
          <span className="mb-1.5 block text-[12px] font-medium text-fg-2">Code</span>
          <Input
            autoFocus
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            placeholder="ABCD-1234"
            maxLength={16}
            icon={<KeyRound className="size-3.5" />}
            className="font-mono tracking-[0.12em]"
          />
          <div className="mt-1.5 text-[11.5px] text-fg-4">
            Only approve a code you started yourself. Also works at <span className="font-mono">{DEVICE_LINK_URL.replace("https://", "")}</span>.
          </div>
        </div>
        <OwnerPicker guilds={guilds} value={guildId} onChange={setGuildId} />
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={close}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={!ok} loading={busy} icon={<ShieldCheck className="size-4" />}>
            Approve
          </Button>
        </div>
      </form>
    </Modal>
  );
}

/** A one-time code for `cf-agent register --code <code>` (POST /v1/agents/pairing). */
export function PairNodeModal({ open, onClose, guilds }: { open: boolean; onClose: () => void; guilds: Guild[] }) {
  const [guildId, setGuildId] = useState("");
  const [busy, setBusy] = useState(false);
  const [pairing, setPairing] = useState<PairingCode | null>(null);
  const now = useNow(1000);
  const left = pairing?.expiresAt ? Math.max(0, Math.round((pairing.expiresAt - now) / 1000)) : null;
  const close = () => {
    setPairing(null);
    setGuildId("");
    onClose();
  };
  const make = async () => {
    setBusy(true);
    setPairing(await createPairing(guildId || undefined));
    setBusy(false);
  };
  const cmd = pairing ? `cf-agent register --code ${pairing.code}` : "";
  return (
    <Modal open={open} onClose={close} label="Pair a node" className="max-w-[480px]">
      <ModalHeader title="Pair a node" sub="Get a one-time code, then claim it on the machine that should host your servers." onClose={close} />
      <div className="space-y-5 px-6 pb-6 pt-3">
        {!pairing ? (
          <>
            <OwnerPicker guilds={guilds} value={guildId} onChange={setGuildId} />
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={close}>
                Cancel
              </Button>
              <Button variant="primary" loading={busy} onClick={() => void make()}>
                Get a code
              </Button>
            </div>
          </>
        ) : (
          <>
            <div className="rounded-2xl border border-line bg-ink-2 px-5 py-4 text-center">
              <div className="font-mono text-[28px] font-semibold tracking-[0.18em] text-fg">{pairing.code}</div>
              <div className="mt-1 text-[12px] text-fg-3 tabular">{left === null ? "Valid for a few minutes" : left > 0 ? `Expires in ${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}` : "Expired. Get a new code."}</div>
            </div>
            <div>
              <span className="mb-1.5 block text-[12px] font-medium text-fg-2">On the node, run</span>
              <button type="button" onClick={() => copy(cmd, "Command copied")} className="flex w-full items-center justify-between gap-3 rounded-[10px] border border-line bg-black px-3 py-2.5 font-mono text-[12.5px] text-fg-2 hover:text-fg">
                {cmd}
                <Copy className="size-3.5 shrink-0" />
              </button>
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setPairing(null)} disabled={!!left}>
                New code
              </Button>
              <Button
                variant="primary"
                onClick={() => {
                  close();
                  void loadNodes();
                }}
              >
                Done
              </Button>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}

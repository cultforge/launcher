/** Load order of a build's enabled resource packs, as the game reads it from options.txt. Top wins. */
import { useEffect, useState } from "react";
import { ArrowDown, ArrowUp } from "lucide-react";
import { IconButton } from "@/components/ui/Button";
import { Card } from "@/components/ui/kit";
import { native } from "@/backend/tauri";
import { useApp } from "@/stores/app";
import { movePack, packOrder } from "@/stores/packs";

export function PackOrder({ buildId }: { buildId: string }) {
  const content = useApp((s) => s.content);
  const [order, setOrder] = useState<string[]>([]);
  // Re-read whenever the scan or a toggle changes which packs are on.
  const onKey = content
    .filter((c) => c.buildId === buildId && c.kind === "resourcepack" && c.enabled)
    .map((c) => c.fileName)
    .join("|");
  useEffect(() => {
    if (!native) return;
    let live = true;
    void packOrder(buildId).then((o) => live && setOrder(o), () => live && setOrder([]));
    return () => {
      live = false;
    };
  }, [buildId, onKey]);
  if (order.length < 2) return null;
  const name = (f: string) => content.find((c) => c.buildId === buildId && c.fileName?.replace(/\.disabled$/i, "") === f)?.name ?? f;
  const move = async (f: string, dir: -1 | 1) => {
    await movePack(buildId, f, dir);
    setOrder(await packOrder(buildId).catch(() => order));
  };
  return (
    <Card className="mb-4 px-4 py-3">
      <div className="text-[12.5px] font-medium">Resource pack order</div>
      <div className="mb-2 text-[11.5px] text-fg-3">The top pack wins where packs overlap. Saved in the build's options.txt.</div>
      {order.map((f, i) => (
        <div key={f} className="flex items-center gap-3 border-t border-line py-1.5 text-[12.5px]">
          <span className="w-5 text-right text-fg-4 tabular">{i + 1}</span>
          <span className="min-w-0 flex-1 truncate">{name(f)}</span>
          <IconButton label={`Move ${name(f)} up`} size="sm" disabled={i === 0} onClick={() => void move(f, -1)}>
            <ArrowUp className="size-3.5" />
          </IconButton>
          <IconButton label={`Move ${name(f)} down`} size="sm" disabled={i === order.length - 1} onClick={() => void move(f, 1)}>
            <ArrowDown className="size-3.5" />
          </IconButton>
        </div>
      ))}
    </Card>
  );
}

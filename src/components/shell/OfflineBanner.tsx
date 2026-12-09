import { AnimatePresence, motion } from "motion/react";
import { CloudOff, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { native } from "@/backend/tauri";
import { useAccount } from "@/stores/account";
import { toast, useUi } from "@/stores/ui";

export function OfflineBanner() {
  const connection = useUi((s) => s.connection);
  const setConnection = useUi((s) => s.setConnection);
  return (
    <AnimatePresence>
      {connection === "offline" && (
        <motion.div initial={{ height: 0 }} animate={{ height: 40 }} exit={{ height: 0 }} className="shrink-0 overflow-hidden border-b border-warn/20 bg-warn/[0.06]">
          <div className="flex h-10 items-center gap-3 px-4 text-[12.5px]">
            <CloudOff className="size-4 text-warn" />
            <span className="font-medium text-fg">You're offline.</span>
            <span className="text-fg-2">Local builds still launch. Guild sync, friends and the Store come back when you reconnect.</span>
            <div className="flex-1" />
            <Button
              size="xs"
              variant="ghost"
              icon={<RefreshCw className="size-3" />}
              onClick={() => {
                if (native) return void useAccount.getState().start();
                setConnection("online");
                toast({ title: "Back online", tone: "ok" });
              }}
            >
              Retry
            </Button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

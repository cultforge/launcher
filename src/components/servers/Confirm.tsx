import { useCallback, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { Modal, ModalHeader } from "@/components/ui/Overlay";

export interface ConfirmOpts {
  title: string;
  body?: ReactNode;
  confirm: string;
  /** Red button (stop, kick, revoke). */
  danger?: boolean;
}

/**
 * A confirm dialog that names its target ("Stop Ashen SMP on Ashen rack 01?").
 * `ask()` resolves true when confirmed. Render the returned node once.
 */
export function useConfirm(): [ReactNode, (o: ConfirmOpts) => Promise<boolean>] {
  const [opts, setOpts] = useState<ConfirmOpts | null>(null);
  const resolver = useRef<((v: boolean) => void) | null>(null);
  const ask = useCallback((o: ConfirmOpts) => {
    resolver.current?.(false);
    setOpts(o);
    return new Promise<boolean>((resolve) => {
      resolver.current = resolve;
    });
  }, []);
  const done = (v: boolean) => {
    resolver.current?.(v);
    resolver.current = null;
    setOpts(null);
  };
  const node = (
    <Modal open={!!opts} onClose={() => done(false)} label={opts?.title ?? "Confirm"} className="max-w-[440px]">
      {opts && (
        <>
          <ModalHeader title={opts.title} onClose={() => done(false)} />
          {opts.body && <div className="px-6 text-[13px] leading-relaxed text-fg-2">{opts.body}</div>}
          <div className="flex justify-end gap-2 px-6 pb-5 pt-5">
            <Button variant="ghost" onClick={() => done(false)}>
              Cancel
            </Button>
            <Button variant={opts.danger ? "danger" : "primary"} autoFocus onClick={() => done(true)}>
              {opts.confirm}
            </Button>
          </div>
        </>
      )}
    </Modal>
  );
  return [node, ask];
}

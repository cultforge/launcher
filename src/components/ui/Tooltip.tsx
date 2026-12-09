import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

const POS = {
  bottom: "top-full mt-2 left-1/2 -translate-x-1/2",
  top: "bottom-full mb-2 left-1/2 -translate-x-1/2",
  right: "left-full ml-3 top-1/2 -translate-y-1/2",
  left: "right-full mr-2 top-1/2 -translate-y-1/2",
};

export function Kbd({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <kbd
      className={cn(
        "inline-flex h-5 min-w-5 items-center justify-center rounded-md border border-line-2 bg-ink-3 px-1.5 font-mono text-[10.5px] font-medium text-fg-3",
        className,
      )}
    >
      {children}
    </kbd>
  );
}

export function Tooltip({
  label,
  kbd,
  side = "bottom",
  children,
  className,
}: {
  label: ReactNode;
  kbd?: string;
  side?: keyof typeof POS;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span className={cn("group/tt relative inline-flex", className)}>
      {children}
      <span
        role="tooltip"
        className={cn(
          "pointer-events-none absolute z-[70] flex scale-95 items-center gap-2 whitespace-nowrap rounded-lg border border-line-2 bg-ink-3 px-2 py-1 text-[11.5px] font-medium text-fg opacity-0 shadow-2xl transition duration-150 group-hover/tt:scale-100 group-hover/tt:opacity-100 group-hover/tt:delay-300",
          POS[side],
        )}
      >
        {label}
        {kbd && <Kbd>{kbd}</Kbd>}
      </span>
    </span>
  );
}

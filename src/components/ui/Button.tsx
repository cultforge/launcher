import { forwardRef, useRef, useState, type ButtonHTMLAttributes, type ReactNode, type Ref } from "react";
import { cn } from "@/lib/cn";
import { Tooltip } from "./Tooltip";

type Variant = "primary" | "secondary" | "outline" | "ghost" | "danger";
type Size = "xs" | "sm" | "md" | "lg" | "xl";

const VARIANTS: Record<Variant, string> = {
  primary:
    "bg-accent text-accent-ink font-semibold hover:brightness-110 active:brightness-95 shadow-[0_10px_40px_-12px_var(--a)]",
  secondary: "bg-ink-3 text-fg border border-line hover:bg-ink-4 hover:border-line-2",
  outline: "border border-line-2 text-fg hover:bg-white/[0.05]",
  ghost: "text-fg-2 hover:text-fg hover:bg-white/[0.06]",
  danger: "bg-bad/10 text-bad border border-bad/25 hover:bg-bad/20",
};

const SIZES: Record<Size, string> = {
  xs: "h-6 px-2 text-[11.5px] gap-1 rounded-md",
  sm: "h-7.5 px-2.5 text-[12px] gap-1.5 rounded-lg",
  md: "h-9 px-3.5 text-[13px] gap-2 rounded-[10px]",
  lg: "h-11 px-5 text-[14px] gap-2 rounded-xl",
  xl: "h-14 px-8 text-[16px] gap-3 rounded-2xl",
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  icon?: ReactNode;
  iconRight?: ReactNode;
  loading?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "secondary", size = "md", icon, iconRight, loading, className, children, disabled, type = "button", ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      className={cn(
        "relative inline-flex select-none items-center justify-center whitespace-nowrap font-medium transition-[background,color,filter,transform,box-shadow,border-color] duration-150 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-40",
        VARIANTS[variant],
        SIZES[size],
        className,
      )}
      {...rest}
    >
      {loading ? <Spinner className="size-4" /> : icon}
      {children}
      {iconRight}
    </button>
  );
});

export function Spinner({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={cn("size-4 animate-spin", className)} fill="none" aria-hidden>
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity=".2" strokeWidth="3" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  label: string;
  kbd?: string;
  side?: "top" | "bottom" | "left" | "right";
  badge?: number | boolean;
  active?: boolean;
  size?: "sm" | "md";
  ref?: Ref<HTMLButtonElement>;
}

export function IconButton({ label, kbd, side = "bottom", badge, active, size = "md", className, children, ...rest }: IconButtonProps) {
  return (
    <Tooltip label={label} kbd={kbd} side={side}>
      <button
        type="button"
        aria-label={label}
        className={cn(
          "relative grid place-items-center rounded-[10px] text-fg-2 transition-colors hover:bg-white/[0.06] hover:text-fg disabled:pointer-events-none disabled:opacity-40",
          size === "md" ? "size-9" : "size-7.5 rounded-lg",
          active && "bg-white/[0.08] text-fg",
          className,
        )}
        {...rest}
      >
        {children}
        {typeof badge === "number" && badge > 0 && (
          <span className="absolute right-0.5 top-0.5 grid h-[15px] min-w-[15px] place-items-center rounded-full bg-accent px-1 text-[9.5px] font-bold text-accent-ink ring-2 ring-void tabular">
            {badge > 9 ? "9+" : badge}
          </span>
        )}
        {badge === true && <span className="absolute right-1.5 top-1.5 size-2 rounded-full bg-accent ring-2 ring-void" />}
      </button>
    </Tooltip>
  );
}

interface HoldButtonProps {
  onConfirm: () => void;
  children: ReactNode;
  icon?: ReactNode;
  duration?: number;
  size?: Size;
  variant?: Variant;
  className?: string;
  disabled?: boolean;
  title?: string;
}

/** Press and hold to confirm. Used instead of "are you sure?" dialogs. */
export function HoldButton({ onConfirm, children, icon, duration = 850, size = "md", variant = "danger", className, disabled, title }: HoldButtonProps) {
  const [p, setP] = useState(0);
  const raf = useRef(0);
  const start = useRef(0);
  const done = useRef(false);

  const stop = (reset = true) => {
    cancelAnimationFrame(raf.current);
    if (reset && !done.current) setP(0);
  };
  const tick = (t: number) => {
    const v = Math.min(1, (t - start.current) / duration);
    setP(v);
    if (v >= 1) {
      done.current = true;
      stop(false);
      onConfirm();
      window.setTimeout(() => {
        done.current = false;
        setP(0);
      }, 350);
      return;
    }
    raf.current = requestAnimationFrame(tick);
  };
  const begin = () => {
    if (disabled) return;
    done.current = false;
    start.current = performance.now();
    raf.current = requestAnimationFrame(tick);
  };

  return (
    <button
      type="button"
      disabled={disabled}
      title={title ?? "Press and hold"}
      onPointerDown={begin}
      onPointerUp={() => stop()}
      onPointerLeave={() => stop()}
      onKeyDown={(e) => {
        if ((e.key === " " || e.key === "Enter") && !e.repeat) {
          e.preventDefault();
          begin();
        }
      }}
      onKeyUp={() => stop()}
      className={cn(
        "relative inline-flex select-none items-center justify-center overflow-hidden whitespace-nowrap font-medium transition-[background,border-color] disabled:pointer-events-none disabled:opacity-40",
        VARIANTS[variant],
        SIZES[size],
        className,
      )}
    >
      <span
        aria-hidden
        className={cn("absolute inset-0 origin-left", variant === "danger" ? "bg-bad/35" : "bg-white/20")}
        style={{ transform: `scaleX(${p})` }}
      />
      <span className="relative inline-flex items-center gap-1.5">
        {icon}
        {children}
      </span>
    </button>
  );
}

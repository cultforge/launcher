import { useCallback, useLayoutEffect, useState, type CSSProperties, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";

export type Side = "top" | "bottom" | "left" | "right";
export type Align = "start" | "center" | "end";

const MARGIN = 8;

/**
 * Position a floating element (menu, tooltip, suggestions) against an anchor in
 * viewport coordinates. Rendered through a portal, so `overflow: hidden`
 * ancestors (covers, cards, modals) can never clip it. Flips to the other side
 * when there isn't room and stays inside the window.
 */
export function useFloating(
  open: boolean,
  anchor: RefObject<HTMLElement | null>,
  floating: RefObject<HTMLElement | null>,
  { side = "bottom", align = "start", offset = 6, matchWidth = false }: { side?: Side; align?: Align; offset?: number; matchWidth?: boolean } = {},
) {
  const [style, setStyle] = useState<CSSProperties>({ position: "fixed", top: -9999, left: -9999, visibility: "hidden" });
  const [placed, setPlaced] = useState<Side>(side);

  const update = useCallback(() => {
    const a = anchor.current?.getBoundingClientRect();
    const f = floating.current;
    if (!a || !f) return;
    const fw = matchWidth ? a.width : f.offsetWidth;
    const fh = f.offsetHeight;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let s = side;
    if (s === "bottom" && a.bottom + offset + fh > vh - MARGIN && a.top - offset - fh > MARGIN) s = "top";
    else if (s === "top" && a.top - offset - fh < MARGIN && a.bottom + offset + fh < vh - MARGIN) s = "bottom";
    else if (s === "right" && a.right + offset + fw > vw - MARGIN) s = "left";
    else if (s === "left" && a.left - offset - fw < MARGIN) s = "right";

    let top: number;
    let left: number;
    if (s === "bottom" || s === "top") {
      top = s === "bottom" ? a.bottom + offset : a.top - offset - fh;
      left = align === "start" ? a.left : align === "end" ? a.right - fw : a.left + a.width / 2 - fw / 2;
    } else {
      left = s === "right" ? a.right + offset : a.left - offset - fw;
      top = align === "start" ? a.top : align === "end" ? a.bottom - fh : a.top + a.height / 2 - fh / 2;
    }
    left = Math.min(Math.max(MARGIN, left), vw - fw - MARGIN);
    top = Math.min(Math.max(MARGIN, top), vh - fh - MARGIN);
    setPlaced(s);
    setStyle({ position: "fixed", top, left, width: matchWidth ? a.width : undefined, visibility: "visible" });
  }, [anchor, floating, side, align, offset, matchWidth]);

  useLayoutEffect(() => {
    if (!open) return;
    update();
    const raf = requestAnimationFrame(update);
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    const ro = typeof ResizeObserver !== "undefined" && floating.current ? new ResizeObserver(update) : null;
    if (ro && floating.current) ro.observe(floating.current);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
      ro?.disconnect();
    };
  }, [open, update, floating]);

  return { style, side: placed, update };
}

/** Render children at the end of <body>, above every page layer. */
export function Portal({ children }: { children: ReactNode }) {
  if (typeof document === "undefined") return null;
  return createPortal(children, document.body);
}

/** Origin for scale animations so menus grow out of their anchor. */
export function originFor(side: Side, align: Align): string {
  const x = align === "start" ? "left" : align === "end" ? "right" : "center";
  if (side === "bottom") return `top ${x}`;
  if (side === "top") return `bottom ${x}`;
  return side === "right" ? "left center" : "right center";
}

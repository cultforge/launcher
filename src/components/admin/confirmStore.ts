/**
 * The one confirm dialog every admin change goes through. Any part of the
 * console asks with `askConfirm(spec)`; `ConfirmHost` (in AdminConsole)
 * renders it. A pending question is dropped when the admin gate closes.
 */
import type { ReactNode } from "react";
import { create } from "zustand";
import { useAdmin } from "@/stores/admin";

/**
 * low: small and reversible · medium: visible to someone, easy to redo ·
 * high: locks someone out or reaches everyone (hold to confirm) ·
 * critical: staff access (type the handle, then hold).
 */
export type Risk = "low" | "medium" | "high" | "critical";

export interface ConfirmSpec {
  title: string;
  /** Who or what this acts on, shown prominently. */
  target: string;
  targetSub?: string;
  risk: Risk;
  /** What will happen, one short line each. */
  effects?: string[];
  /** How to undo it, if you can. */
  undo?: string;
  body?: ReactNode;
  confirmLabel: string;
  /** The user has to type this exactly (grant/revoke admin). */
  typeToConfirm?: string;
  reason?: { label: string; placeholder?: string };
  run: (reason: string) => Promise<unknown>;
  success: string;
  /** Resource prefixes to reload afterwards (see feeds.ts). */
  invalidates?: string[];
  after?: () => void;
}

export const useConfirm = create<{ spec: ConfirmSpec | null }>()(() => ({ spec: null }));

export const askConfirm = (spec: ConfirmSpec) => useConfirm.setState({ spec });
export const closeConfirm = () => useConfirm.setState({ spec: null });

useAdmin.subscribe((s, prev) => {
  if (prev.isAdmin === true && s.isAdmin !== true) closeConfirm();
});

export const RISK_META: Record<Risk, { label: string; tone: "ok" | "info" | "warn" | "bad"; line: string }> = {
  low: { label: "Low risk", tone: "info", line: "Small and easy to change back." },
  medium: { label: "Moderate", tone: "warn", line: "Someone will notice. It can be redone." },
  high: { label: "High risk", tone: "bad", line: "Locks someone out or reaches everyone. Hold to confirm." },
  critical: { label: "Critical", tone: "bad", line: "Changes who has staff access. Type the handle, then hold." },
};

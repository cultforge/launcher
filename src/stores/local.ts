import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { LocalOverrides } from "@/backend/native";

/**
 * Gen3-only details for builds that live on disk: v2's instance folders have
 * no display name, cover colours or favourites, so Gen3 keeps them here.
 */
interface LocalState {
  overrides: Record<string, LocalOverrides>;
  setOverride: (buildId: string, patch: LocalOverrides) => void;
}

export const useLocal = create<LocalState>()(
  persist(
    (set) => ({
      overrides: {},
      setOverride: (buildId, patch) => set((s) => ({ overrides: { ...s.overrides, [buildId]: { ...s.overrides[buildId], ...patch } } })),
    }),
    { name: "cf-gen3-local", version: 1 },
  ),
);

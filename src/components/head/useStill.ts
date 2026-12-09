import { useSyncExternalStore } from "react";

const query = typeof window !== "undefined" && window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;

function subscribe(cb: () => void) {
  query?.addEventListener("change", cb);
  const mo = new MutationObserver(cb);
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-motion"] });
  return () => {
    query?.removeEventListener("change", cb);
    mo.disconnect();
  };
}

const snapshot = () => !!query?.matches || document.documentElement.dataset.motion === "reduced";

/**
 * True when motion should stay still: the OS asks for reduced motion or the
 * launcher's Motion setting is "Reduced" (`html[data-motion="reduced"]`).
 */
export function useStill(): boolean {
  return useSyncExternalStore(subscribe, snapshot, () => false);
}

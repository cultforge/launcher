/** Hand-offs between console pages (e.g. "Notify these people" → Broadcasts composer). Cleared with the admin gate. */
import { create } from "zustand";
import { useAdmin } from "@/stores/admin";

export interface Recipient {
  id: string;
  label: string;
}

export const useIntent = create<{ recipients: Recipient[] | null }>()(() => ({ recipients: null }));

export const composeTo = (recipients: Recipient[]) => {
  useIntent.setState({ recipients });
  useAdmin.getState().setSection("comms");
};

useAdmin.subscribe((s, prev) => {
  if (prev.isAdmin === true && s.isAdmin !== true) useIntent.setState({ recipients: null });
});

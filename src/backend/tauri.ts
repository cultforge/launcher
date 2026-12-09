/**
 * Bridge to the Rust backend (ported from v2's src-tauri). In a plain browser
 * (`npm run dev`) there is no backend: `native` is false and stores keep their
 * sample data.
 */
import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";

export const native = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

export class BackendError extends Error {
  readonly command: string;
  constructor(command: string, message: string) {
    super(message);
    this.command = command;
  }
}

/** Invoke a Rust command. Rejects with a readable BackendError. */
export async function call<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  if (!native) throw new BackendError(command, "Only available in the desktop app");
  try {
    return await invoke<T>(command, args);
  } catch (e) {
    const msg = typeof e === "string" ? e : e instanceof Error ? e.message : JSON.stringify(e);
    throw new BackendError(command, msg);
  }
}

/** Subscribe to a backend event. Returns an unsubscribe function (no-op outside Tauri). */
export async function on<T>(event: string, handler: (payload: T) => void): Promise<UnlistenFn> {
  if (!native) return () => {};
  return listen<T>(event, (e) => handler(e.payload));
}

/** A request that got no answer in time. `name` is "TimeoutError", never "AbortError". */
export class TimeoutError extends Error {
  readonly ms: number;
  constructor(ms: number) {
    super(`No answer after ${Math.round(ms / 1000)} s`);
    this.name = "TimeoutError";
    this.ms = ms;
  }
}

/**
 * Runs `run` with a signal that aborts after `ms` or when `parent` aborts
 * (a view unmounting). Always settles by then, even if `run` ignores the
 * signal: rejects with TimeoutError on time-out, with the parent's AbortError
 * when the caller gave up.
 */
export function withTimeout<T>(ms: number, run: (signal: AbortSignal) => Promise<T>, parent?: AbortSignal | null): Promise<T> {
  const ctl = new AbortController();
  return new Promise<T>((resolve, reject) => {
    const abortError = () => (parent?.reason instanceof Error ? parent.reason : new DOMException("Aborted", "AbortError"));
    const timer = setTimeout(() => {
      ctl.abort();
      finish(() => reject(new TimeoutError(ms)));
    }, ms);
    const onParent = () => {
      ctl.abort();
      finish(() => reject(abortError()));
    };
    let done = false;
    function finish(settle: () => void) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      parent?.removeEventListener("abort", onParent);
      settle();
    }
    if (parent?.aborted) return onParent();
    parent?.addEventListener("abort", onParent, { once: true });
    run(ctl.signal).then(
      (v) => finish(() => resolve(v)),
      (e) => finish(() => reject(e)),
    );
  });
}

/**
 * Wraps a polled task so a tick is skipped while the previous one is still
 * running: a slow backend can't pile up requests behind a short interval.
 */
export function skipWhileBusy(task: () => Promise<unknown>): () => Promise<void> {
  let busy = false;
  return async () => {
    if (busy) return;
    busy = true;
    try {
      await task();
    } catch {
      /* a poll tick failing is the task's business; the next tick retries */
    } finally {
      busy = false;
    }
  };
}

/**
 * How long to wait before retry `attempt` (0-based) of a request that failed with
 * `status` (undefined = no answer), or null to give up. Rate limits wait for the
 * server's reset hint (capped); 5xx and network errors back off briefly.
 */
export function retryDelay(attempt: number, status: number | undefined, resetMs?: number, attempts = 3): number | null {
  if (attempt + 1 >= attempts) return null;
  if (status === 429) return Math.min(Math.max(resetMs ?? 2000, 500), 10_000);
  if (status === undefined || status >= 500) return 600 * (attempt + 1);
  return null;
}

/** Sleep that ends early (rejecting with AbortError) when `signal` aborts. */
export function sleep(ms: number, signal?: AbortSignal | null): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new DOMException("Aborted", "AbortError"));
    const t = setTimeout(resolve, ms);
    signal?.addEventListener(
      "abort",
      () => {
        clearTimeout(t);
        reject(new DOMException("Aborted", "AbortError"));
      },
      { once: true },
    );
  });
}

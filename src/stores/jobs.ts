import { create } from "zustand";
import type { Job } from "@/data/types";
import { nb } from "@/backend/native";
import { native } from "@/backend/tauri";
import * as mock from "@/data/mock";
import { uid } from "@/lib/rng";
import { useApp } from "./app";
import { toast, useUi } from "./ui";

export type NewJob = Pick<Job, "kind" | "title"> & Partial<Omit<Job, "id" | "kind" | "title">>;

interface JobsState {
  jobs: Job[];
  enqueue: (job: NewJob) => string;
  /** Update a job in place (desktop jobs report their own progress). */
  patch: (id: string, patch: Partial<Job>) => void;
  /** Finish a desktop job: done (with toast) or failed (with Retry). */
  settle: (id: string, result: { ok: true; msg?: string } | { ok: false; error: string }) => void;
  tick: (dt: number) => void;
  pause: (id: string) => void;
  resume: (id: string) => void;
  cancel: (id: string) => void;
  retry: (id: string) => void;
  clearFinished: () => void;
}

/** Desktop jobs restart by re-running the action that created them. */
export const retryHandlers = new Map<string, () => void>();

export const isActive = (j: Job) => j.state === "running" || j.state === "queued" || j.state === "paused";

export const useJobs = create<JobsState>()((set, get) => ({
  jobs: native ? [] : mock.jobs,

  enqueue: (job) => {
    const id = uid("job");
    const full: Job = {
      id,
      detail: "",
      progress: 0,
      state: "queued",
      totalMB: 40,
      rate: 0.12,
      startedAt: Date.now(),
      ...job,
    };
    set((s) => ({ jobs: [full, ...s.jobs] }));
    return id;
  },

  tick: (dt) => {
    const finished: Job[] = [];
    const failed: Job[] = [];
    set((s) => {
      const max = useUi.getState().prefs.concurrentDownloads;
      let running = s.jobs.filter((j) => j.state === "running").length;
      // Walk oldest first so the queue is fair.
      const next = s.jobs
        .slice()
        .reverse()
        .map((j): Job => {
          if (!j.external && j.state === "queued" && running < max) {
            running++;
            return { ...j, state: "running", startedAt: Date.now() };
          }
          if (j.external || j.state !== "running") return j;
          const p = Math.min(1, j.progress + j.rate * dt * (0.55 + Math.random() * 0.9));
          if (j.failAt !== undefined && p >= j.failAt) {
            const f: Job = { ...j, progress: j.failAt, state: "failed", error: j.failError, finishedAt: Date.now(), failAt: undefined };
            failed.push(f);
            return f;
          }
          if (p >= 1) {
            const d: Job = { ...j, progress: 1, state: "done", finishedAt: Date.now() };
            finished.push(d);
            return d;
          }
          return { ...j, progress: p };
        })
        .reverse();
      return { jobs: next };
    });
    for (const j of finished) {
      useApp.getState().applyEffect(j.effect);
      if (useUi.getState().panel !== "activity") toast({ title: j.doneMsg ?? `${j.title} finished`, tone: "ok" });
    }
    for (const j of failed) {
      toast({
        title: `${j.title} failed`,
        body: j.error,
        tone: "bad",
        action: { label: "Retry", run: () => get().retry(j.id) },
      });
    }
  },

  patch: (id, patch) => set((s) => ({ jobs: s.jobs.map((j) => (j.id === id ? { ...j, ...patch } : j)) })),

  settle: (id, result) => {
    const job = get().jobs.find((j) => j.id === id);
    if (!job || job.state === "done") return;
    if (result.ok) {
      set((s) => ({ jobs: s.jobs.map((j) => (j.id === id ? { ...j, state: "done", progress: 1, finishedAt: Date.now() } : j)) }));
      if (useUi.getState().panel !== "activity") toast({ title: result.msg ?? job.doneMsg ?? `${job.title} finished`, tone: "ok" });
    } else {
      set((s) => ({ jobs: s.jobs.map((j) => (j.id === id ? { ...j, state: "failed", error: result.error, finishedAt: Date.now() } : j)) }));
      const again = retryHandlers.get(id);
      toast({ title: `${job.title} failed`, body: result.error, tone: "bad", action: again ? { label: "Retry", run: () => get().retry(id) } : undefined });
    }
  },

  pause: (id) => set((s) => ({ jobs: s.jobs.map((j) => (j.id === id && j.state !== "done" ? { ...j, state: "paused" } : j)) })),
  resume: (id) => set((s) => ({ jobs: s.jobs.map((j) => (j.id === id && j.state === "paused" ? { ...j, state: "queued" } : j)) })),
  cancel: (id) => {
    const job = get().jobs.find((j) => j.id === id);
    if (job?.external && job.nativeId && job.state !== "failed") nb.cancelDownload(job.nativeId).catch(() => {});
    retryHandlers.delete(id);
    set((s) => ({ jobs: s.jobs.filter((j) => j.id !== id) }));
    if (job?.effect?.type === "build-ready") useApp.getState().patchBuild(job.effect.buildId, { status: "drift" });
  },
  retry: (id) => {
    const again = retryHandlers.get(id);
    if (again) {
      retryHandlers.delete(id);
      set((s) => ({ jobs: s.jobs.filter((j) => j.id !== id) }));
      again();
      return;
    }
    set((s) => ({
      jobs: s.jobs.map((j) => (j.id === id ? { ...j, state: "queued", progress: 0, error: undefined, finishedAt: undefined } : j)),
    }));
  },
  clearFinished: () => set((s) => ({ jobs: s.jobs.filter((j) => j.state !== "done") })),
}));

/** The active install/sync job for a build, if any. */
export function useBuildJob(buildId: string | undefined): Job | undefined {
  return useJobs((s) => s.jobs.find((j) => j.buildId === buildId && isActive(j) && (j.kind === "create" || j.kind === "sync")));
}

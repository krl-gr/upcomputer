import { useSyncExternalStore } from "react";

import type {
  T3CodeData,
  T3CodeImportJob,
  T3CodeProject,
  T3CodeScan,
  T3CodeSelection,
} from "./t3CodeImport.logic";
import { selectedCounts } from "./t3CodeImport.logic";

/*
 * Design preview, development builds only: sample data in place of the server. In the console,
 * `t3CodeImportPreview("fresh")` picks a situation and no arguments end it.
 */

const HOUR = 3_600_000;
const ago = (hours: number) => new Date(Date.now() - hours * HOUR).toISOString();

const project = (
  title: string,
  path: string,
  threads: number,
  state: T3CodeProject["state"] = "new",
): T3CodeProject => ({ id: path, title, path, threads, state });

const PROJECTS = [
  project("lighthouse-web", "~/code/lighthouse-web", 42),
  project("orders-api", "~/code/orders-api", 38),
  project("mobile-app", "~/code/mobile-app", 31),
  project("design-tokens", "~/code/design-tokens", 19),
  project("infra", "~/code/infra", 16),
  project("docs-site", "~/code/docs-site", 12),
  project("billing-worker", "~/code/billing-worker", 9),
  project("cli-tools", "~/code/cli-tools", 7),
  project("notes", "~/notes", 5),
  project("landing-page", "~/code/landing-page", 4),
  project("prototype", "~/Desktop/prototype", 3),
  project("dotfiles", "~/dotfiles", 1),
];

const FRESH: T3CodeData = {
  folder: "~/.t3/userdata",
  lastUsedAt: ago(2),
  projects: PROJECTS,
  settings: { changed: 9, keptHere: 0 },
  shortcuts: { changed: 5, keptHere: 0 },
  importedAt: null,
};

const EXISTING: T3CodeData = {
  ...FRESH,
  projects: PROJECTS.map((entry) =>
    entry.title === "lighthouse-web" || entry.title === "mobile-app"
      ? { ...entry, state: "here" }
      : entry.title === "prototype"
        ? { ...entry, state: "missing" }
        : entry,
  ),
  settings: { changed: 9, keptHere: 3 },
  shortcuts: { changed: 5, keptHere: 1 },
};

const AGAIN: T3CodeData = {
  ...EXISTING,
  importedAt: ago(24 * 6),
  projects: PROJECTS.map((entry) =>
    entry.title === "lighthouse-web"
      ? { ...entry, threads: 4, state: "here" }
      : entry.title === "orders-api"
        ? { ...entry, threads: 2, state: "here" }
        : { ...entry, threads: 0, state: "upToDate" },
  ),
};

const UP_TO_DATE: T3CodeData = {
  ...AGAIN,
  projects: PROJECTS.map((entry) => ({ ...entry, threads: 0, state: "upToDate" })),
};

const found = (data: T3CodeData): T3CodeScan => ({ kind: "found", data });

const SITUATIONS = {
  /** A new user with T3 Code on this computer. */
  fresh: { scan: found(FRESH), offered: true },
  /** Up.computer has projects of its own; two share a folder with T3 Code. */
  existing: { scan: found(EXISTING), offered: true },
  /** Imported before; two projects have new threads since. */
  again: { scan: found(AGAIN), offered: false },
  upToDate: { scan: found(UP_TO_DATE), offered: false },
  notFound: {
    scan: { kind: "notFound", folder: "~/.t3/userdata", picked: false },
    offered: false,
  },
  newer: { scan: { kind: "blocked", folder: "~/.t3/userdata", reason: "newer" }, offered: true },
  unreadable: {
    scan: { kind: "blocked", folder: "~/.t3/userdata", reason: "unreadable" },
    offered: false,
  },
  /** Three threads fail to copy. */
  partial: { scan: found(FRESH), offered: true },
  diskFull: { scan: found(FRESH), offered: true },
  interrupted: { scan: found(FRESH), offered: true },
} satisfies Record<string, { readonly scan: T3CodeScan; readonly offered: boolean }>;

export type T3CodeImportSituation = keyof typeof SITUATIONS;

interface PreviewState {
  readonly situation: T3CodeImportSituation;
  readonly scan: T3CodeScan;
  readonly job: T3CodeImportJob | null;
  readonly offerOpen: boolean;
}

const STORAGE_KEY = "upcomputer:t3-code-import-preview";
const listeners = new Set<() => void>();
let timer: number | undefined;
let state: PreviewState | null = read();

function begin(situation: T3CodeImportSituation): PreviewState {
  const { scan, offered } = SITUATIONS[situation];
  return { situation, scan, job: null, offerOpen: offered };
}

function read(): PreviewState | null {
  if (!import.meta.env.DEV || typeof localStorage === "undefined") return null;
  const situation = localStorage.getItem(STORAGE_KEY);
  if (situation === null || !Object.hasOwn(SITUATIONS, situation)) return null;
  return begin(situation as T3CodeImportSituation);
}

function update(patch: Partial<PreviewState>) {
  if (state === null) return;
  state = { ...state, ...patch };
  for (const listener of listeners) listener();
}

if (import.meta.env.DEV && typeof window !== "undefined") {
  Object.assign(window, {
    t3CodeImportPreview: (
      situation?: T3CodeImportSituation,
      job: T3CodeImportJob | null = null,
    ) => {
      window.clearInterval(timer);
      if (situation === undefined) localStorage.removeItem(STORAGE_KEY);
      else localStorage.setItem(STORAGE_KEY, situation);
      state = situation === undefined ? null : { ...begin(situation), job };
      for (const listener of listeners) listener();
    },
  });
}

function start(data: T3CodeData, selection: T3CodeSelection) {
  const situation = state?.situation;
  const { projects, threads } = selectedCounts(data, selection);
  let done = 0;
  let ticks = 0;
  window.clearInterval(timer);
  update({ job: { kind: "running", step: "reading", done: 0, total: threads } });
  timer = window.setInterval(() => {
    ticks += 1;
    if (ticks < 6) return;
    if (situation === "diskFull" || (situation === "interrupted" && done > 80)) {
      window.clearInterval(timer);
      update({
        job:
          situation === "diskFull"
            ? { kind: "failed", reason: "diskFull", needed: "1.2 GB" }
            : { kind: "failed", reason: "interrupted" },
      });
      return;
    }
    if (done < threads) {
      done = Math.min(threads, done + 7);
      update({ job: { kind: "running", step: "threads", done, total: threads } });
      return;
    }
    window.clearInterval(timer);
    const failedThreads = situation === "partial" ? 3 : 0;
    const joined = data.projects.filter(
      (entry) => entry.state === "here" && selection.projectIds.has(entry.id),
    ).length;
    const changed = selection.settings ? (data.settings ?? null) : null;
    const shortcuts = selection.shortcuts ? (data.shortcuts ?? null) : null;
    update({
      job: {
        kind: "done",
        result: {
          projects,
          joined,
          threads: threads - failedThreads,
          archived: data.importedAt === null ? 64 : 0,
          failedThreads,
          settings: changed === null ? 0 : changed.changed - changed.keptHere,
          settingsKept: changed?.keptHere ?? 0,
          shortcuts: shortcuts === null ? 0 : shortcuts.changed - shortcuts.keptHere,
          worktrees: data.importedAt === null ? 3 : 0,
        },
      },
    });
  }, 220);
}

function readFolder(folder: string) {
  // A path with "t3" in it stands for a folder that has T3 Code data.
  update({
    scan: /t3/i.test(folder)
      ? found({ ...FRESH, folder })
      : { kind: "notFound", folder, picked: true },
    job: null,
  });
}

const actions = {
  start,
  readFolder,
  stop: () => {
    window.clearInterval(timer);
    if (state?.job?.kind !== "running") return;
    update({ job: { kind: "stopped", done: state.job.done, total: state.job.total } });
  },
  /** Forgets a finished import, so the dialog opens on the choices again. */
  clearJob: () => update({ job: null }),
  closeOffer: () => update({ offerOpen: false }),
  /** The real one opens the imported thread with the newest message; sample data has none. */
  openLatestThread: () => update({ job: null, offerOpen: false }),
};

/** Null until the server can look for T3 Code, which keeps every entry point hidden. */
export function useT3CodeImport() {
  const current = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => state,
    () => null,
  );
  return current === null ? null : { ...current, ...actions };
}

export type T3CodeImport = NonNullable<ReturnType<typeof useT3CodeImport>>;

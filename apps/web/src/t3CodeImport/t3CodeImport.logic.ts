/** How a project in T3 Code relates to the ones Up.computer already has, matched by folder. */
export type T3CodeProjectState =
  | "new"
  /** The folder is a project here too, so its threads join that project. */
  | "here"
  /** Every thread was imported before. */
  | "upToDate"
  /** The folder is gone from this computer. */
  | "missing";

export interface T3CodeProject {
  readonly id: string;
  readonly title: string;
  readonly path: string;
  /** Threads that are not in Up.computer yet. */
  readonly threads: number;
  readonly state: T3CodeProjectState;
}

export interface T3CodeData {
  readonly folder: string;
  readonly lastUsedAt: string;
  readonly projects: ReadonlyArray<T3CodeProject>;
  /** Null when T3 Code still has its defaults. */
  readonly settings: { readonly changed: number; readonly keptHere: number } | null;
  readonly shortcuts: { readonly changed: number; readonly keptHere: number } | null;
  /** When this computer last imported from this folder. */
  readonly importedAt: string | null;
}

export type T3CodeScan =
  | { readonly kind: "found"; readonly data: T3CodeData }
  | {
      readonly kind: "notFound";
      readonly folder: string;
      /** True once a folder the user picked holds no T3 Code data either. */
      readonly picked: boolean;
    }
  | {
      readonly kind: "blocked";
      readonly folder: string;
      /** `newer`: a later T3 Code wrote the data than this Up.computer can read. */
      readonly reason: "newer" | "unreadable";
    };

export interface T3CodeImportResult {
  readonly projects: number;
  readonly joined: number;
  readonly threads: number;
  readonly archived: number;
  readonly failedThreads: number;
  readonly settings: number;
  readonly settingsKept: number;
  readonly shortcuts: number;
  /** Imported threads that still work in a folder T3 Code made. */
  readonly worktrees: number;
}

export type T3CodeImportJob =
  | {
      readonly kind: "running";
      readonly step: "reading" | "threads" | "settings";
      readonly done: number;
      readonly total: number;
    }
  | { readonly kind: "stopped"; readonly done: number; readonly total: number }
  | { readonly kind: "done"; readonly result: T3CodeImportResult }
  | {
      readonly kind: "failed";
      readonly reason: "diskFull" | "interrupted";
      /** Set for `diskFull`, ready to show. */
      readonly needed?: string;
    };

export interface T3CodeSelection {
  readonly projectIds: ReadonlySet<string>;
  readonly settings: boolean;
  readonly shortcuts: boolean;
}

/** The projects worth a row: imported ones with nothing new only add noise. */
export function importableProjects(data: T3CodeData): ReadonlyArray<T3CodeProject> {
  return data.projects.filter((project) => project.state !== "upToDate");
}

/**
 * Everything is on the first time, except a project whose folder is gone. Later imports bring new
 * threads only: by then the settings here are the ones the user lives with.
 */
export function defaultSelection(data: T3CodeData): T3CodeSelection {
  const first = data.importedAt === null;
  return {
    projectIds: new Set(
      importableProjects(data)
        .filter((project) => project.state !== "missing")
        .map((project) => project.id),
    ),
    settings: first && data.settings !== null,
    shortcuts: first && data.shortcuts !== null,
  };
}

export function selectedCounts(data: T3CodeData, selection: T3CodeSelection) {
  const picked = data.projects.filter((project) => selection.projectIds.has(project.id));
  return {
    projects: picked.length,
    threads: picked.reduce((sum, project) => sum + project.threads, 0),
  };
}

/** Every project and thread that is not in Up.computer yet. */
export function openCounts(data: T3CodeData) {
  const open = importableProjects(data);
  return {
    projects: open.length,
    threads: open.reduce((sum, project) => sum + project.threads, 0),
  };
}

export function selectionIsEmpty(selection: T3CodeSelection) {
  return selection.projectIds.size === 0 && !selection.settings && !selection.shortcuts;
}

/** Nothing new since the last import. */
export function isUpToDate(data: T3CodeData) {
  return data.importedAt !== null && importableProjects(data).length === 0;
}

/** Reading takes the first tenth, so the bar moves before the first thread lands. */
export function jobFraction(job: Extract<T3CodeImportJob, { kind: "running" }>) {
  if (job.step === "reading") return 0.04;
  if (job.step === "settings") return 0.98;
  return 0.1 + 0.86 * (job.total === 0 ? 1 : job.done / job.total);
}

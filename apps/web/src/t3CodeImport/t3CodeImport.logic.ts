import {
  type ClientSettings,
  type ClientSettingsPatch,
  ClientSettingsSchema,
  DEFAULT_CLIENT_SETTINGS,
} from "@t3tools/contracts/settings";
import type {
  T3CodeChangeCounts,
  T3CodeImportJob,
  T3CodeProject,
  T3CodeScan as T3CodeServerScan,
} from "@t3tools/contracts/t3CodeImport";
import * as Equal from "effect/Equal";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

type T3CodeServerData = Extract<T3CodeServerScan, { kind: "found" }>["data"];

export interface T3CodeData extends Omit<T3CodeServerData, "settings" | "shortcuts"> {
  /** Null when there is nothing to bring over. */
  readonly settings: T3CodeChangeCounts | null;
  readonly shortcuts: T3CodeChangeCounts | null;
}

export type T3CodeScan =
  | Exclude<T3CodeServerScan, { kind: "found" }>
  | { readonly kind: "found"; readonly data: T3CodeData };

/** T3 Code's settings for this client: what is still untouched here and differs. */
export function planClientSettings(
  imported: Readonly<Record<string, unknown>>,
  current: ClientSettings,
) {
  const patch: Record<string, unknown> = {};
  let changed = 0;
  let keptHere = 0;
  for (const [name, raw] of Object.entries(imported)) {
    if (!Object.hasOwn(ClientSettingsSchema.fields, name)) continue;
    const key = name as keyof ClientSettings;
    const field = ClientSettingsSchema.fields[key] as Schema.Top as Schema.Codec<unknown>;
    const value = Schema.decodeUnknownOption(field)(raw);
    if (Option.isNone(value) || Equal.equals(value.value, current[key])) continue;
    changed += 1;
    if (Equal.equals(current[key], DEFAULT_CLIENT_SETTINGS[key])) patch[key] = value.value;
    else keptHere += 1;
  }
  return { patch: patch as ClientSettingsPatch, counts: { changed, keptHere } };
}

/** The server's scan with the settings only this client can compare. */
export function t3CodeScan(
  scan: T3CodeServerScan,
  current: ClientSettings,
  canImportSettings: boolean,
): T3CodeScan {
  if (scan.kind !== "found") return scan;
  const { counts } = planClientSettings(scan.data.clientSettings, current);
  const settings = {
    changed: scan.data.settings.changed + counts.changed,
    keptHere: scan.data.settings.keptHere + counts.keptHere,
  };
  // Without anything left to add, ticking the row would do nothing.
  const offered = (change: T3CodeChangeCounts) =>
    canImportSettings && change.changed > change.keptHere ? change : null;
  return {
    kind: "found",
    data: { ...scan.data, settings: offered(settings), shortcuts: offered(scan.data.shortcuts) },
  };
}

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

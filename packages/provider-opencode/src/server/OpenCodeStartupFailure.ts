// UpComputer: why OpenCode did not start, as one of a closed list, so a first run that fails on
// someone's computer says more than "unknown". Only these names leave the computer or reach the
// person; the output they are read from stays in the server log.
import * as Schema from "effect/Schema";

/** Each is also a `ServerProviderStatusReason`. */
export const OpenCodeStartFailure = Schema.Literals([
  "config_invalid",
  "data_unusable",
  "folder_unusable",
  "not_found",
  "blocked",
  "exited",
]);
export type OpenCodeStartFailure = typeof OpenCodeStartFailure.Type;

// OpenCode's own fixed texts and SQLite's, recorded from 1.19.3, before the errno names that a
// config or database error can also carry.
const OUTPUT_PATTERNS: ReadonlyArray<readonly [RegExp, OpenCodeStartFailure]> = [
  [/is not valid JSON|Configuration is invalid at/u, "config_invalid"],
  [
    /Database is not empty and has no session table|file is not a database|database disk image is malformed/u,
    "data_unusable",
  ],
  [
    /\b(?:EEXIST|ENOTDIR|EACCES|EPERM|EROFS|ENOSPC)\b|unable to open database file|attempt to write a readonly database|database or disk is full/u,
    "folder_unusable",
  ],
];

/** Reads what a stopped OpenCode printed. */
export function classifyOpenCodeOutput(stderr: string): OpenCodeStartFailure | undefined {
  return OUTPUT_PATTERNS.find(([pattern]) => pattern.test(stderr))?.[1];
}

// Windows reports an executable its antivirus holds or refuses as EPERM, EACCES, EBUSY or UNKNOWN.
const BLOCKED_CODES: ReadonlySet<unknown> = new Set(["EACCES", "EPERM", "EBUSY", "UNKNOWN"]);

/** Reads the errno of a process that could not be created, however deeply it is wrapped. */
export function classifyOpenCodeSpawnError(cause: unknown): OpenCodeStartFailure | undefined {
  let current = cause;
  for (let depth = 0; depth < 8 && typeof current === "object" && current !== null; depth++) {
    const code = "code" in current ? current.code : undefined;
    if (code === "ENOENT") return "not_found";
    if (BLOCKED_CODES.has(code)) return "blocked";
    const { cause: inner, reason } = current as { cause?: unknown; reason?: unknown };
    current = inner ?? reason;
  }
  return undefined;
}

/** What Settings and the composer say. A missing binary keeps the text it always had. */
export const OPENCODE_START_FAILURE_MESSAGES: Readonly<
  Record<Exclude<OpenCodeStartFailure, "not_found">, string>
> = {
  config_invalid:
    "OpenCode can't read its settings file, opencode.json. Fix the mistake in it, then refresh.",
  data_unusable:
    "OpenCode can't read the data saved on this computer. It may be damaged, or from another OpenCode version.",
  folder_unusable:
    "OpenCode can't use its folders on this computer. Check that the disk isn't full and that you can write to them, then refresh.",
  blocked:
    "This computer didn't let OpenCode run. Antivirus may be blocking it. Allow OpenCode there, then refresh.",
  exited: "OpenCode stopped while it was starting. Refresh to try again.",
};

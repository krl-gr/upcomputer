import { listPackage } from "@electron/asar";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

// open-computer-use 1.1.x bundles an inert Locked Use add-on (an authorization plug-in, a root
// service and a guardian app). We never enable it, and our signing pass would sign it as ours.
const LOCKED_USE_DIRECTORY =
  "node_modules/open-computer-use/dist/Open Computer Use.app/Contents/Resources/LockedUse";

/** electron-builder `files` patterns that keep the add-on out of app.asar and its unpacked sibling. */
export const COMPUTER_USE_LOCKED_USE_FILE_EXCLUSIONS = [
  `!**/${LOCKED_USE_DIRECTORY}`,
  `!**/${LOCKED_USE_DIRECTORY}/**/*`,
] as const;

/** The same exclusion for the Windows server.asar, whose ignore globs take no `!`. */
export const COMPUTER_USE_LOCKED_USE_ASAR_IGNORE_GLOBS = [
  `**/${LOCKED_USE_DIRECTORY}`,
  `**/${LOCKED_USE_DIRECTORY}/**`,
] as const;

export class ComputerUseLockedUseShippedError extends Schema.TaggedError<ComputerUseLockedUseShippedError>()(
  "ComputerUseLockedUseShippedError",
  { asarPath: Schema.String, entry: Schema.String },
) {
  override get message() {
    return `${this.asarPath} ships open-computer-use's Locked Use add-on (${this.entry}). Keep COMPUTER_USE_LOCKED_USE_FILE_EXCLUSIONS in the build's files patterns.`;
  }
}

/** Fails when an app.asar header (packed or unpacked entries) still lists the add-on. */
export const verifyComputerUseLockedUseExcluded = Effect.fn("verifyComputerUseLockedUseExcluded")(
  function* (asarPath: string) {
    const entry = listPackage(asarPath, { isPack: false })
      .map((name) => name.replaceAll("\\", "/"))
      .find((name) => name.includes(`/${LOCKED_USE_DIRECTORY}`));
    if (entry !== undefined) {
      return yield* new ComputerUseLockedUseShippedError({ asarPath, entry });
    }
  },
);

import { UPCOMPUTER_HOME_DIRECTORY_NAME } from "@t3tools/shared/upcomputerIdentity";
import * as Effect from "effect/Effect";
import type * as FileSystem from "effect/FileSystem";

import type * as DesktopEnvironment from "../app/DesktopEnvironment.ts";
import type { WslRuntimeArchive } from "./DesktopWslEnvironment.ts";

/** The home of a distro whose login shell sets no T3CODE_HOME, as a `sh` word. */
export const WSL_DEFAULT_HOME = `$HOME/${UPCOMPUTER_HOME_DIRECTORY_NAME}`;

/**
 * T3 Code keeps its runtimes in `wsl-runtime` under the same T3CODE_HOME. The name differs so
 * neither app starts or prunes the other's.
 */
export const WSL_RUNTIME_DIRECTORY = "upcomputer-wsl-runtime";

const ARCHIVE_NAME = "wsl-runtime.tar.gz";
const SHA256_HEX_PATTERN = /^[0-9a-f]{64}$/i;

/** The Linux runtime this build ships for WSL, or null: only then does the distro get its own. */
export const bundledWslRuntimeArchive = Effect.fn("desktop.wsl.bundledRuntimeArchive")(function* (
  environment: DesktopEnvironment.DesktopEnvironment["Service"],
  fileSystem: FileSystem.FileSystem,
): Effect.fn.Return<WslRuntimeArchive | null> {
  if (!environment.isPackaged) return null;
  const windowsPath = environment.path.join(environment.resourcesPath, ARCHIVE_NAME);
  if (!(yield* fileSystem.exists(windowsPath).pipe(Effect.orElseSucceed(() => false)))) return null;
  const hashPath = `${windowsPath}.sha256`;
  const sha256 = yield* fileSystem.readFileString(hashPath).pipe(
    Effect.map((value) => value.trim().toLowerCase()),
    Effect.orElseSucceed(() => ""),
  );
  if (!SHA256_HEX_PATTERN.test(sha256)) {
    yield* Effect.logWarning(
      "Ignoring the WSL runtime archive because its SHA-256 identity is missing or invalid; launching from the mounted server tree instead.",
      { hashPath },
    );
    return null;
  }
  return { windowsPath, runtimeId: `sha256-${sha256}`, sha256 };
});

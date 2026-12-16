import type { BuildArch, BuildPlatform } from "./build-target-arch.ts";

const SIDECAR_DIST = "node_modules/open-computer-use/dist";

// open-computer-use ships every platform's executable, but the server only spawns its own
// (ManagedComputerUseSidecar). The rest is dead weight, and Linux payload validation rejects
// another architecture's ELF binary.
const SIDECAR_EXECUTABLE_DIRECTORIES = [
  { platform: "mac", arch: undefined, directory: "Open Computer Use.app" },
  { platform: "linux", arch: "x64", directory: "linux/amd64" },
  { platform: "linux", arch: "arm64", directory: "linux/arm64" },
  { platform: "win", arch: "x64", directory: "windows/amd64" },
  { platform: "win", arch: "arm64", directory: "windows/arm64" },
] as const;

function unusedSidecarDirectories(platform: BuildPlatform, arch: BuildArch | undefined) {
  const singleArch = arch === "x64" || arch === "arm64" ? arch : undefined;
  return SIDECAR_EXECUTABLE_DIRECTORIES.filter(
    (entry) =>
      entry.platform !== platform ||
      (singleArch !== undefined && entry.arch !== undefined && entry.arch !== singleArch),
  ).map((entry) => `**/${SIDECAR_DIST}/${entry.directory}`);
}

/** electron-builder `files` patterns that leave out other targets' computer use executables. */
export function computerUseSidecarFileExclusions(
  platform: BuildPlatform,
  arch: BuildArch | undefined,
) {
  return unusedSidecarDirectories(platform, arch).flatMap((glob) => [`!${glob}`, `!${glob}/**/*`]);
}

/** The same exclusion for the Windows server.asar, whose ignore globs take no `!`. */
export function computerUseSidecarAsarIgnoreGlobs(arch: BuildArch) {
  return unusedSidecarDirectories("win", arch).flatMap((glob) => [glob, `${glob}/**`]);
}

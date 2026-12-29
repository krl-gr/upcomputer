import * as Effect from "effect/Effect";

import * as HostProcess from "./HostProcess.ts";

/** What the hints say for a Mac, then what Linux and Windows say instead. Linux keeps `null`. */
const REPLACEMENTS: ReadonlyArray<readonly [mac: string, linux: string | null, windows: string]> = [
  [" (for example `brew install gh`)", "", " (for example `winget install GitHub.cli`)"],
  [" (for example `brew install glab`)", "", " (for example `winget install GLab.GLab`)"],
  [
    "Install Jujutsu with `brew install jj` or from",
    "Install Jujutsu from",
    "Install Jujutsu with `winget install jj-vcs.jj` or from",
  ],
  [
    "`curl -fsSL https://downloads.cursor.com/origin/install.sh | sh`",
    null,
    "`irm https://downloads.cursor.com/origin/install.ps1 | iex`",
  ],
  [
    "`curl -fsSL https://source.tanstack.com/install | sh`",
    null,
    "`irm https://source.tanstack.com/install.ps1 | iex`",
  ],
];

interface Hinted {
  readonly installHint: string;
}

/**
 * Gives every tool an install hint for the server's own system. The drivers write theirs for a
 * Mac. Clients translate each result by its exact text (`INSTALL_HINTS` in client-runtime).
 */
export const withInstallHintsForHost = Effect.fn("withInstallHintsForHost")(function* <
  Vcs extends Hinted,
  Provider extends Hinted,
  E,
  R,
>(
  discover: Effect.Effect<
    {
      readonly versionControlSystems: ReadonlyArray<Vcs>;
      readonly sourceControlProviders: ReadonlyArray<Provider>;
    },
    E,
    R
  >,
) {
  const found = yield* discover;
  const platform = yield* HostProcess.Platform;
  if (platform === "darwin") return found;
  const forHost = <Item extends Hinted>(item: Item): Item => ({
    ...item,
    installHint: REPLACEMENTS.reduce((hint, [mac, linux, windows]) => {
      const replacement = platform === "win32" ? windows : linux;
      return replacement === null ? hint : hint.replace(mac, () => replacement);
    }, item.installHint),
  });
  return {
    versionControlSystems: found.versionControlSystems.map(forHost),
    sourceControlProviders: found.sourceControlProviders.map(forHost),
  };
});

import type { ServerProvider } from "@t3tools/contracts/server";
import { resolveCommandPath } from "@t3tools/shared/shell";
import * as Effect from "effect/Effect";

import type { OpenCodeSettings } from "../settings.ts";

/**
 * UpComputer: OpenCode is off until someone turns it on, and an OpenCode that is off is never
 * run. Its program is still looked up, so a new user's own OpenCode counts as an agent they have.
 */
export const withLocalOpenCode =
  (
    settings: Pick<OpenCodeSettings, "enabled" | "binaryPath" | "serverUrl">,
    environment: NodeJS.ProcessEnv,
  ) =>
  (snapshot: ServerProvider) =>
    settings.enabled || settings.serverUrl.trim() !== ""
      ? Effect.succeed(snapshot)
      : resolveCommandPath(settings.binaryPath.trim() || "opencode", { env: environment }).pipe(
          Effect.map((path) => (path === null ? snapshot : { ...snapshot, installed: true })),
        );

import { fromLenientJson } from "@t3tools/shared/schemaJson";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import {
  resolveDesktopBaseDir,
  resolveDesktopStateDir,
  type JoinPath,
} from "./DesktopStatePaths.ts";

interface LinuxAccessibilityInput {
  readonly env: NodeJS.ProcessEnv;
  readonly homeDirectory: string;
  readonly joinPath: JoinPath;
  readonly readFileString: (path: string) => string;
}

const ComputerUseSettingsJson = fromLenientJson(
  Schema.Struct({
    computerUse: Schema.optionalKey(Schema.Struct({ enabled: Schema.optionalKey(Schema.Unknown) })),
  }),
);
const decodeComputerUseSettingsJson = Schema.decodeSync(ComputerUseSettingsJson);

/**
 * Whether the local server's Computer Use is on (it defaults to on). The server keeps it in
 * computer-use.json next to settings.json, whose copy older homes still hold.
 */
export function resolveEarlyComputerUseEnabled(input: LinuxAccessibilityInput): boolean {
  const t3Home = Option.fromUndefinedOr(input.env.T3CODE_HOME);
  const stateDir = resolveDesktopStateDir({
    baseDir: resolveDesktopBaseDir({
      homeDirectory: input.homeDirectory,
      joinPath: input.joinPath,
      t3Home,
    }),
    isDevelopment: (input.env.VITE_DEV_SERVER_URL?.trim() ?? "") !== "",
    joinPath: input.joinPath,
    t3Home,
  });
  const read = (name: string): string | undefined => {
    try {
      return input.readFileString(input.joinPath(stateDir, name));
    } catch {
      return undefined;
    }
  };
  const raw = read("computer-use.json") ?? read("settings.json");
  try {
    return raw === undefined || decodeComputerUseSettingsJson(raw).computerUse?.enabled !== false;
  } catch {
    return true;
  }
}

/**
 * Computer Use reads apps through AT-SPI. Chromium registers there once, at its first window,
 * and only if ACCESSIBILITY_ENABLED=1 or the session's a11y bus says so; the switch then builds
 * the web content tree. Child processes inherit the variable, so Chromium-based apps they start
 * register too. Call before the app is ready, on Linux only.
 */
export function enableLinuxAccessibilityForComputerUse(
  input: LinuxAccessibilityInput & { readonly appendSwitch: (name: string) => void },
): void {
  if (input.env.ACCESSIBILITY_ENABLED === "0" || !resolveEarlyComputerUseEnabled(input)) return;
  input.env.ACCESSIBILITY_ENABLED = "1";
  input.appendSwitch("force-renderer-accessibility");
}

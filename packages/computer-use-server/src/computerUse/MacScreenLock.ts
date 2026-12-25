import * as Effect from "effect/Effect";
import * as ChildProcess from "effect/process/ChildProcess";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";

import { collectUint8StreamText } from "@t3tools/provider-core/server/collectStreamText";
import * as HostProcess from "@t3tools/shared/HostProcess";

export const SCREEN_LOCKED_MESSAGE =
  "The Mac's screen is locked. Computer use can't see or control apps until someone unlocks it. For web tasks, use the built-in browser (the preview_* tools), which keeps working while the screen is locked.";

const IOREG_PATH = "/usr/sbin/ioreg";
const IOREG_TIMEOUT = "2 seconds" as const;
const IOREG_MAX_OUTPUT_BYTES = 256 * 1024;

/**
 * Reads the WindowServer session list that `ioreg -n Root -d1` prints. A session dictionary
 * carries `"CGSSessionScreenIsLocked"=Yes` only while it is locked, the same key the helper
 * reads through CGSessionCopyCurrentDictionary.
 */
export function isScreenLockedInIoreg(output: string, userId: number): boolean {
  const line = output.split("\n").find((candidate) => candidate.includes('"IOConsoleUsers"'));
  if (line === undefined) return false;
  return consoleSessions(line).some(
    (session) =>
      /"kCGSSessionUserIDKey"=(\d+)[,}]/.exec(session)?.[1] === String(userId) &&
      session.includes('"CGSSessionScreenIsLocked"=Yes'),
  );
}

function consoleSessions(line: string): string[] {
  const sessions: string[] = [];
  let inString = false;
  let start = -1;
  for (let index = 0; index < line.length; index++) {
    const char = line[index];
    if (char === '"' && line[index - 1] !== "\\") inString = !inString;
    if (inString) continue;
    if (char === "{") start = index;
    if (char === "}" && start >= 0) {
      sessions.push(line.slice(start, index + 1));
      start = -1;
    }
  }
  return sessions;
}

/** Whether this user's macOS session is locked. Any failure to tell reads as unlocked. */
export async function isMacScreenLocked(
  childProcessSpawner: ChildProcessSpawner.ChildProcessSpawner["Service"],
): Promise<boolean> {
  const program = Effect.scoped(
    Effect.gen(function* () {
      const platform = yield* HostProcess.Platform;
      const userId = yield* HostProcess.UserId;
      if (platform !== "darwin" || userId === undefined) return false;
      const child = yield* childProcessSpawner.spawn(
        ChildProcess.make(IOREG_PATH, ["-n", "Root", "-d1"], {}),
      );
      const stdout = yield* collectUint8StreamText({
        stream: child.stdout,
        maxBytes: IOREG_MAX_OUTPUT_BYTES,
      });
      return isScreenLockedInIoreg(stdout.text, userId);
    }).pipe(Effect.timeout(IOREG_TIMEOUT)),
  );
  return Effect.runPromise(program).catch(() => false);
}

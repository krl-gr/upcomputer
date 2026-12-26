import * as NodeAssert from "node:assert/strict";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { test } from "vite-plus/test";

import { runChat } from "./remoteRun.ts";

const home = "home" as EnvironmentId;
const linked = "linked" as EnvironmentId;
const threadId = "thread-here" as ThreadId;

test("a run's chat is on the computer it works on, once that one confirmed the start", () => {
  NodeAssert.deepEqual(
    runChat(home, { threadId, remoteEnvironmentId: null, remoteThreadId: null }),
    { environmentId: home, threadId },
  );
  NodeAssert.deepEqual(
    runChat(home, {
      threadId,
      remoteEnvironmentId: linked,
      remoteThreadId: "thread-there" as ThreadId,
    }),
    { environmentId: linked, threadId: "thread-there" },
  );
  NodeAssert.deepEqual(
    runChat(home, { threadId, remoteEnvironmentId: linked, remoteThreadId: null }),
    { environmentId: linked, threadId: null },
  );
});

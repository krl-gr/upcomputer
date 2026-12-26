import type { UsageAccessPrompt } from "@t3tools/client-runtime/state/usage-access";
import type { ServerProvider } from "@t3tools/contracts/server";
import { expect, it } from "vite-plus/test";

import { limitsAccessPrompts } from "./limitsAccess";

const prompt = (instanceId: string) =>
  ({
    environmentId: "mac",
    environmentLabel: "Mac",
    instanceId,
    driver: instanceId,
  }) as unknown as UsageAccessPrompt;
const provider = (instanceId: string, usageLimits?: object) =>
  ({ instanceId, usageLimits }) as unknown as ServerProvider;

it("asks on Limits only for agents whose limits wait for usage access", () => {
  const checkedAt = "2026-12-26T00:00:00.000Z";
  const providers = new Map([
    [
      prompt("codex").environmentId,
      [
        provider("codex", { checkedAt, windows: [] }),
        provider("opencode"),
        provider("antigravity", { checkedAt, windows: [], needsUsageAccess: true }),
      ],
    ],
  ]);
  const prompts = ["codex", "opencode", "antigravity", "removed"].map(prompt);
  expect(limitsAccessPrompts(prompts, providers)).toEqual([prompt("antigravity")]);
  expect(limitsAccessPrompts(prompts, new Map())).toEqual([]);
});

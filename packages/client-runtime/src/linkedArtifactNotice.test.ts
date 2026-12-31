import type { ServerConfig } from "@t3tools/contracts/server";
import { mSource } from "gt-i18n";
import { expect, it } from "vite-plus/test";

import { linkedArtifactNotice } from "./linkedArtifactNotice.ts";

const running = (linkedArtifacts: boolean) =>
  ({
    environment: { capabilities: linkedArtifacts ? { linkedArtifacts } : {} },
  }) as Pick<ServerConfig, "environment">;
const chat = { name: "Laptop", config: running(true) };
const holder = { name: "Mac mini", config: running(true), connected: true };
const described = (input: Partial<Parameters<typeof linkedArtifactNotice>[0]>) => {
  const notice = linkedArtifactNotice({ chat, holder, linked: true, ...input });
  return notice && mSource(notice.description);
};

it("says what keeps a chat from another computer's artifact, and nothing when it can be read", () => {
  expect(described({})).toBeNull();
  // A name list that did not load is no reason to doubt the link.
  expect(described({ linked: null })).toBeNull();
  expect(described({ linked: false })).toBe(
    "Laptop isn't linked to Mac mini. Link them in Settings, Environments.",
  );
  expect(described({ holder: { ...holder, connected: false, config: null } })).toBe(
    "Mac mini isn't connected. It has to be on for the chat to open the artifact.",
  );
  expect(described({ chat: { ...chat, config: running(false) }, linked: false })).toBe(
    "Update Up.computer on Laptop first.",
  );
  expect(described({ holder: { ...holder, config: running(false) } })).toBe(
    "Update Up.computer on Mac mini first.",
  );
});

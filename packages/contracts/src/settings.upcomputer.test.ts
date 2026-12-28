import { describe, expect, it } from "vite-plus/test";
import * as Schema from "effect/Schema";

import { ClientSettingsSchema, ServerSettings } from "./settings.ts";

const decodeClientSettings = Schema.decodeUnknownSync(ClientSettingsSchema);

describe("ClientSettings compact composer", () => {
  it("compacts bot chats' composer by default and accepts opting out", () => {
    expect(decodeClientSettings({}).composerCompact).toBe(true);
    expect(decodeClientSettings({ composerCompact: false }).composerCompact).toBe(false);
  });
});

describe("ClientSettings New Year theme", () => {
  it("starts off with its card on offer, and keeps the choice and the closed card", () => {
    expect(decodeClientSettings({})).toMatchObject({
      newYearTheme: "off",
      newYearCardDismissed: false,
    });
    const chosen = { newYearTheme: "night-train", newYearCardDismissed: true };
    expect(decodeClientSettings(chosen)).toMatchObject(chosen);
  });
});

describe("defaults that differ between Up.computer and upstream", () => {
  it("opens file links in the side panel and keeps a chosen dialog", () => {
    expect(decodeClientSettings({}).fileLinkOpenTarget).toBe("panel");
    expect(decodeClientSettings({ fileLinkOpenTarget: "dialog" }).fileLinkOpenTarget).toBe(
      "dialog",
    );
  });

  it("sends agent feedback only when asked and keeps a chosen Off", () => {
    const decode = Schema.decodeUnknownSync(ServerSettings);
    expect(decode({}).agentFeedback.mode).toBe("on-request");
    expect(decode({ agentFeedback: { mode: "off" } }).agentFeedback.mode).toBe("off");
  });
});

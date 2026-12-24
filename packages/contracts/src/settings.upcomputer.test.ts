import { describe, expect, it } from "vite-plus/test";
import * as Schema from "effect/Schema";

import { ClientSettingsSchema } from "./settings.ts";

const decodeClientSettings = Schema.decodeUnknownSync(ClientSettingsSchema);

describe("ClientSettings compact composer", () => {
  it("compacts bot chats' composer by default and accepts opting out", () => {
    expect(decodeClientSettings({}).composerCompact).toBe(true);
    expect(decodeClientSettings({ composerCompact: false }).composerCompact).toBe(false);
  });
});

describe("defaults that differ between Up.computer and upstream", () => {
  it("opens file links in the side panel and keeps a chosen dialog", () => {
    expect(decodeClientSettings({}).fileLinkOpenTarget).toBe("panel");
    expect(decodeClientSettings({ fileLinkOpenTarget: "dialog" }).fileLinkOpenTarget).toBe(
      "dialog",
    );
  });
});

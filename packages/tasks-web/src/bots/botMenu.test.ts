import { describe, expect, it } from "vite-plus/test";
import { botRowMenuEntries } from "./botMenu.ts";

describe("a bot row's context menu", () => {
  it("offers the chat's tasks first, only to a person who may read tasks, then settings", () => {
    expect(botRowMenuEntries(true, false)).toEqual(["tasks", "settings"]);
    expect(botRowMenuEntries(false, false)).toEqual(["settings"]);
  });

  it("ends with Archive for a person who may change bots", () => {
    expect(botRowMenuEntries(true, true)).toEqual(["tasks", "settings", "archive"]);
    expect(botRowMenuEntries(false, true)).toEqual(["settings", "archive"]);
  });
});

import { UPCOMPUTER_PRODUCT_FLAGS, UPSTREAM_PRODUCT_FLAGS } from "@t3tools/shared/productFlags";
import { describe, expect, it } from "vite-plus/test";

import type { AppBarMenuItem } from "../../components/ui/AppBar.types";
import { areSubagentsShown, createSubagentsSwitch } from "./subagentsSwitch";
import { threadActivityMenu } from "./threadActivityMenu";

const item = (id: string): AppBarMenuItem => ({ id, title: id, onPress: () => undefined });

function memoryStorage() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItemAsync: async (key: string, value: string) => {
      values.set(key, value);
    },
  };
}

describe("the phone's Subagents switch", () => {
  it("is off by default, tells its readers at once, and survives a restart", () => {
    const storage = memoryStorage();
    const first = createSubagentsSwitch(storage);
    expect(first.read()).toBe(false);
    const seen: boolean[] = [];
    const unsubscribe = first.subscribe(() => seen.push(first.read()));
    first.set(true);
    unsubscribe();
    first.set(false);
    first.set(true);
    expect(seen).toEqual([true]);
    expect(createSubagentsSwitch(storage).read()).toBe(true);
  });

  it("stays off when the device's storage cannot be read", () => {
    const broken = {
      ...memoryStorage(),
      getItem: () => {
        throw new Error("locked");
      },
    };
    expect(createSubagentsSwitch(broken).read()).toBe(false);
  });

  it("matters only where the flag leaves subagents opt-in", () => {
    expect(areSubagentsShown(UPSTREAM_PRODUCT_FLAGS, false)).toBe(true);
    expect(areSubagentsShown(UPCOMPUTER_PRODUCT_FLAGS, false)).toBe(false);
    expect(areSubagentsShown(UPCOMPUTER_PRODUCT_FLAGS, true)).toBe(true);
  });
});

describe("threadActivityMenu", () => {
  it("has no menu, so no ••• button, when Agents was its only item", () => {
    expect(threadActivityMenu("More actions", [item("thread-agents")], false)).toBeNull();
    expect(threadActivityMenu("More actions", [], true)).toBeNull();
  });

  it("drops only Agents, and keeps it once subagents are shown", () => {
    const items = ["thread-agents", "thread-side-chats", "thread-background-work"].map(item);
    const ids = (shown: boolean) =>
      threadActivityMenu("More actions", items, shown)?.items.map((entry) => entry.id);
    expect(ids(false)).toEqual(["thread-side-chats", "thread-background-work"]);
    expect(ids(true)).toEqual(items.map((entry) => entry.id));
  });
});

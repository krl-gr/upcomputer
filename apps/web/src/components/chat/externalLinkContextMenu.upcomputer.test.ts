import type { ContextMenuItem } from "@t3tools/contracts/ipc";
import { describe, expect, it } from "vite-plus/test";

import { showExternalLinkContextMenu } from "./externalLinkContextMenu";

const HREF = "https://mainframe.app/file/abcdefghij";

async function showDesignMenu(pick: (ids: ReadonlyArray<string>) => string | null) {
  const calls: string[] = [];
  let shown: ReadonlyArray<ContextMenuItem<string>> = [];
  await showExternalLinkContextMenu({
    href: HREF,
    position: { x: 0, y: 0 },
    canOpenInPreview: false,
    designLinkAction: "save-design",
    designApp: { name: "Mainframe", open: async (href) => void calls.push(`open:${href}`) },
    updateDesignLink: (href, saved) => void calls.push(`${saved ? "save" : "remove"}:${href}`),
    showContextMenu: async (items) => {
      shown = items;
      return pick(items.map((item) => item.id)) as never;
    },
    openInPreview: async () => {},
    openExternal: async () => {},
    copyLink: async () => {},
    reportFailure: (operation) => void calls.push(`failed:${operation}`),
  });
  return { calls, shown };
}

describe("design link context menu", () => {
  it("names the design's own app and saves the design last, after a separator", async () => {
    const { shown } = await showDesignMenu(() => null);
    expect(shown[0]).toEqual({ id: "open-in-design-app", label: "Open in Mainframe" });
    expect(shown.at(-1)).toEqual({
      id: "save-design",
      label: "Save design",
      separatorBefore: true,
    });
  });

  it.each([
    ["open-in-design-app", `open:${HREF}`],
    ["save-design", `save:${HREF}`],
  ])("runs %s", async (action, expected) => {
    const { calls } = await showDesignMenu(() => action);
    expect(calls).toEqual([expected]);
  });
});

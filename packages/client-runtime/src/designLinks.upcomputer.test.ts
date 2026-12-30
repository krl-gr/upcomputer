import type { OrchestrationV2ProjectedTurnItem } from "@t3tools/contracts/orchestrationV2";
import * as DateTime from "effect/DateTime";
import { describe, expect, it } from "vite-plus/test";

import {
  collectDesignMentions,
  type DesignOverrides,
  normalizeDesignOverrides,
  parseDesignUrl,
  removeDesign,
  renameDesign,
  resolveDesignRows,
  restoreDesign,
  saveDesign,
} from "./designLinks.ts";

const FILE = "01KAB0C1D2E3F4G5H6J7K8M9NP";
const PAGE = `https://app.paper.design/file/${FILE}/p-1C0`;
const FILE_URL = `https://app.paper.design/file/${FILE}`;
const AFTER = DateTime.makeUnsafe("2026-11-22T00:00:00.000Z");
const BEFORE = DateTime.makeUnsafe("2026-11-21T23:59:59.000Z");

function messageItem(
  text: string,
  options: {
    readonly at?: DateTime.Utc;
    readonly type?: "user_message" | "assistant_message";
    readonly streaming?: boolean;
    readonly textOmitted?: boolean;
  } = {},
): OrchestrationV2ProjectedTurnItem {
  const at = options.at ?? AFTER;
  const base = {
    startedAt: at,
    updatedAt: at,
    text,
    ...(options.textOmitted ? { textOmitted: true as const } : {}),
  };
  return {
    item:
      options.type === "user_message"
        ? { ...base, type: "user_message" }
        : { ...base, type: "assistant_message", streaming: options.streaming ?? false },
  } as unknown as OrchestrationV2ProjectedTurnItem;
}

const rows = (
  messages: ReadonlyArray<string | readonly [string, DateTime.Utc]>,
  overrides: DesignOverrides = {},
) =>
  resolveDesignRows(
    collectDesignMentions(
      messages.map((entry) =>
        typeof entry === "string" ? messageItem(entry) : messageItem(entry[0], { at: entry[1] }),
      ),
    ),
    overrides,
  ).map(({ key, name, artboardCount }) => ({ key, name, artboardCount }));

describe("design links", () => {
  it("groups Paper artboards under one page row and uses markdown link labels", () => {
    expect(
      rows([`See [Pricing](${PAGE}?node=A-1) and ${PAGE}?node=B-2.`, `${PAGE}?node=A-1`]),
    ).toEqual([{ key: `paper:${FILE}:p-1C0`, name: "Pricing", artboardCount: 2 }]);
  });

  it("keeps distinct Paper pages and file-only links separate", () => {
    expect(
      rows([
        `${PAGE}?node=A-1 https://app.paper.design/file/${FILE}/p-E-0`,
        `https://app.paper.design/file/${FILE}`,
      ]),
    ).toEqual([
      { key: `paper:${FILE}:p-1C0`, name: null, artboardCount: 1 },
      { key: `paper:${FILE}:p-E-0`, name: null, artboardCount: 0 },
      { key: `paper:${FILE}:`, name: null, artboardCount: 0 },
    ]);
  });

  it("skips messages before cutoff, streaming messages, omitted text, and non-design URLs", () => {
    expect(rows([[`[Old](${PAGE})`, BEFORE], "https://www.magicpath.ai/files/proj_9"])).toEqual([
      { key: "magicpath:proj_9", name: null, artboardCount: 0 },
    ]);

    expect(
      resolveDesignRows(
        collectDesignMentions([
          messageItem(PAGE, { streaming: true }),
          messageItem(PAGE, { textOmitted: true }),
          messageItem("https://example.com/file/x and https://app.paper.design/settings"),
        ]),
        {},
      ),
    ).toEqual([]);
  });

  it("saves, renames, removes, and restores designs", () => {
    const magicPath = parseDesignUrl("https://magicpath.ai/canvas/abc")!;
    const saved = saveDesign({}, magicPath, "Canvas");
    expect(rows([], saved)).toEqual([{ key: "magicpath:abc", name: "Canvas", artboardCount: 0 }]);

    const renamed = renameDesign(saved, magicPath.key, "  Landing  ");
    expect(rows([], renamed)).toEqual([
      { key: "magicpath:abc", name: "Landing", artboardCount: 0 },
    ]);

    const clearedName = renameDesign(renamed, magicPath.key, "   ");
    expect(rows([], clearedName)).toEqual([{ key: "magicpath:abc", name: null, artboardCount: 0 }]);

    const removed = removeDesign(renamed, magicPath.key);
    expect(rows(["https://magicpath.ai/canvas/abc"], removed)).toEqual([]);

    const restored = restoreDesign(removed, magicPath.key, renamed[magicPath.key]);
    expect(rows([], restored)).toEqual([
      { key: "magicpath:abc", name: "Landing", artboardCount: 0 },
    ]);
  });

  it("normalizes legacy Paper file-only override keys for new-style page links", () => {
    const pageUrl = `https://app.paper.design/file/${FILE}/Pa2G/a4HO5`;
    const legacy: DesignOverrides = {
      [`paper:${FILE}:`]: { saved: true, url: pageUrl, name: "Home" },
    };
    expect(normalizeDesignOverrides(legacy)).toEqual({
      [`paper:${FILE}:Pa2G`]: { saved: true, url: pageUrl, name: "Home" },
    });
  });

  it("parses Paper, MagicPath, and Mainframe links with native app URLs where supported", () => {
    expect(parseDesignUrl(`https://app.paper.design/file/${FILE}/Pa2G/a4HO5`)).toEqual({
      key: `paper:${FILE}:Pa2G`,
      kind: "paper-page",
      url: `https://app.paper.design/file/${FILE}/Pa2G/a4HO5`,
      appUrl: `paper://file/${FILE}/Pa2G/a4HO5`,
      node: "a4HO5",
    });

    expect(parseDesignUrl(`https://app.paper.design/file/${FILE}/Pa2G/c-12`)).toEqual({
      key: `paper:${FILE}:Pa2G`,
      kind: "paper-page",
      url: `https://app.paper.design/file/${FILE}/Pa2G/c-12`,
      appUrl: `paper://file/${FILE}/Pa2G/c-12`,
      node: null,
    });

    expect(parseDesignUrl(`${PAGE}?node=A-1`)).toEqual({
      key: `paper:${FILE}:p-1C0`,
      kind: "paper-page",
      url: `${PAGE}?node=A-1`,
      appUrl: `paper://file/${FILE}/p-1C0?node=A-1`,
      node: "A-1",
    });

    expect(parseDesignUrl(FILE_URL)).toEqual({
      key: `paper:${FILE}:`,
      kind: "paper-file",
      url: FILE_URL,
      appUrl: `paper://file/${FILE}`,
      node: null,
    });

    expect(parseDesignUrl("https://www.magicpath.ai/files/abc")).toEqual({
      key: "magicpath:abc",
      kind: "magicpath",
      url: "https://www.magicpath.ai/files/abc",
      appUrl: null,
      node: null,
    });
  });

  it.each([
    `https://user:pass@app.paper.design/file/${FILE}/Pa2G`,
    `https://user@app.paper.design/file/${FILE}/Pa2G`,
    `https://app.paper.design:8443/file/${FILE}/Pa2G`,
    `${PAGE}?node=bad/node`,
  ])("rejects invalid or unsafe Paper URL %s", (url) => {
    expect(parseDesignUrl(url)).toBeNull();
  });
});

describe("Mainframe links", () => {
  const file = "https://mainframe.app/file/stbn2n7db3";
  const key = "mainframe:stbn2n7db3";

  it.each([file, `${file}/`])("parses %s with a native Mainframe deep link", (url) => {
    expect(parseDesignUrl(url)).toEqual({
      key,
      kind: "mainframe",
      url,
      appUrl: "mainframe://file/stbn2n7db3",
      node: null,
    });
  });

  it("preserves node-id in the Mainframe deep link and counts distinct artboards on one row", () => {
    const url = `${file}?node-id=frame%3A2&preview=1`;
    expect(parseDesignUrl(url)).toEqual({
      key,
      kind: "mainframe",
      url,
      appUrl: "mainframe://file/stbn2n7db3?node-id=frame%3A2",
      node: "frame:2",
    });
    expect(rows([file, `[Home](${url})`, `${file}/?node-id=frame:2`, `${file}?node-id=3`])).toEqual(
      [{ key, name: "Home", artboardCount: 2 }],
    );
    expect(parseDesignUrl(`${file}?node-id=..%2Fbad`)).toEqual({
      key,
      kind: "mainframe",
      url: `${file}?node-id=..%2Fbad`,
      appUrl: "mainframe://file/stbn2n7db3",
      node: null,
    });
  });

  it.each([
    "https://mainframe.app/",
    "https://mainframe.app/_next/static/chunks/app.js",
    "https://mainframe.app/file/stbn2n7db",
    `${file}a`,
    `${file}/extra`,
    "https://mainframe.app/file/stbn2n7db0",
    "https://mainframe.app/file/stbn2n7db1",
    "https://mainframe.app/file/stbn2n7dbl",
    "https://mainframe.app/file/stbn2n7dbo",
    "https://mainframe.app/file/Stbn2n7db3",
    "http://mainframe.app/file/stbn2n7db3",
    "https://mainframe.app.evil.test/file/stbn2n7db3",
  ])("rejects %s", (url) => {
    expect(parseDesignUrl(url)).toBeNull();
  });
});

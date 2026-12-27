import * as NodeFS from "node:fs";
import * as NodeModule from "node:module";
import * as NodePath from "node:path";
import * as NodeVM from "node:vm";

import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import {
  THREAD_FEED_MAINTAIN_SCROLL_AT_END,
  THREAD_FEED_MAINTAIN_SCROLL_AT_END_THRESHOLD,
} from "./threadFeedEndFollow";

const require = NodeModule.createRequire(import.meta.url);

interface ListInternals {
  readonly onScroll: (ctx: unknown, event: unknown) => void;
  readonly finishScrollTo: (ctx: unknown) => void;
  readonly prepareMVCP: (
    ctx: unknown,
    dataChanged: boolean,
    adjustmentSource?: string,
  ) => (() => void) | undefined;
}

// Like legendListAtEnd.test.ts, but as the bundle runs on the given platform.
function loadPatchedListInternals(os: "android" | "ios"): ListInternals {
  const webBundlePath = require.resolve("@legendapp/list/react-native");
  const bundlePath = NodePath.join(NodePath.dirname(webBundlePath), "react-native.js");
  const source = `${NodeFS.readFileSync(bundlePath, "utf8")}\nmodule.exports.internals = { onScroll, finishScrollTo, prepareMVCP };`;
  const inert: object = new Proxy(function () {}, {
    get: (_target, key) => (key === Symbol.toPrimitive ? () => "" : inert),
    apply: () => inert,
    construct: () => inert,
  });
  const withInertFallback = (target: object) =>
    new Proxy(target, {
      get: (object, key) => (key in object ? Reflect.get(object, key) : inert),
    });
  const reactNative = withInertFallback({
    Platform: withInertFallback({ OS: os }),
    AccessibilityInfo: withInertFallback({ isScreenReaderEnabled: () => Promise.resolve(false) }),
  });
  const module = { exports: {} as { internals?: ListInternals } };
  NodeVM.compileFunction(source, ["exports", "require", "module"], { filename: bundlePath })(
    module.exports,
    (id: string) => (id === "react-native" ? reactNative : inert),
    module,
  );
  const internals = module.exports.internals;
  if (!internals) throw new Error(`list internals not found in ${bundlePath}`);
  return internals;
}

const { onScroll, finishScrollTo, prepareMVCP } = loadPatchedListInternals("android");

const scrollLength = 800;
const contentLength = 2000;
const end = contentLength - scrollLength;

function createFollowingList(state: object = {}) {
  const values = new Map<string, unknown>([
    ["totalSize", contentLength],
    ["isFollowingEnd", true],
  ]);
  const flushed: string[] = [];
  const ctx = {
    values,
    listeners: new Map(),
    scrollAxisGap: 0,
    state: {
      queuedInitialLayout: true,
      didFinishInitialScroll: true,
      didContainersLayout: true,
      scroll: end,
      scrollLength,
      scrollHistory: [],
      scrollAdjustHandler: { getAdjust: () => 0, commitPendingAdjust: () => {} },
      scheduledWork: {
        cancel: () => {},
        has: () => false,
        timeout: () => {},
        frame: () => {},
        register: () => {},
        flush: (key: string) => flushed.push(key),
      },
      refScroller: { current: null },
      props: {
        data: [{}],
        contentInset: { top: 0, bottom: 0 },
        maintainScrollAtEnd: THREAD_FEED_MAINTAIN_SCROLL_AT_END,
        maintainScrollAtEndThreshold: THREAD_FEED_MAINTAIN_SCROLL_AT_END_THRESHOLD,
        onEndReachedThreshold: 0.5,
      },
      ...state,
    },
  };
  return { ctx, values, flushed };
}

function scrollTo(ctx: unknown, y: number) {
  onScroll(ctx, {
    nativeEvent: {
      contentOffset: { x: 0, y },
      contentSize: { width: 400, height: contentLength },
      layoutMeasurement: { width: 400, height: scrollLength },
    },
  });
}

const NOW = 1_800_000_000_000;

afterEach(() => vi.useRealTimers());

describe("patched LegendList end following on Android", () => {
  it("keeps following when the keyboard or composer moves the feed, not when the user does", () => {
    vi.useFakeTimers({ now: NOW });
    const shifted = createFollowingList({ insetShiftTime: NOW });
    scrollTo(shifted.ctx, end - 93);
    expect(shifted.values.get("isFollowingEnd")).toBe(true);

    const scrolled = createFollowingList({ insetShiftTime: NOW - 1000 });
    scrollTo(scrolled.ctx, end - 93);
    expect(scrolled.values.get("isFollowingEnd")).toBe(false);
  });

  it("finishes the opening scroll's step back to the end instead of dropping it", () => {
    const { ctx, flushed } = createFollowingList({ scrollingTo: { offset: end } });
    finishScrollTo(ctx);
    expect(flushed).toContain("checkFinishedScrollRetryFrame");
  });
});

describe("patched LegendList following a new row on Android", () => {
  it("waits for the row to be measured instead of following its estimated size", () => {
    const requestAdjust = vi.fn();
    const { ctx, values } = createFollowingList({
      idsInView: ["sent"],
      positions: [0],
      idCache: [],
      indexByKey: new Map([["sent", 0]]),
      sizes: new Map([["sent", contentLength]]),
      sizesKnown: new Map([["sent", contentLength]]),
      scrollAdjustHandler: { getAdjust: () => 0, requestAdjust },
    });
    Object.assign(ctx.state.props, {
      data: ["sent"],
      keyExtractor: (id: string) => id,
      maintainVisibleContentPosition: { data: true, size: true },
      maintainScrollAtEnd: { animated: false, onDataChange: true, onItemLayout: true },
    });
    values.set("readyToRender", true);
    const { sizes, sizesKnown, indexByKey } = ctx.state as unknown as {
      sizes: Map<string, number>;
      sizesKnown: Map<string, number>;
      indexByKey: Map<string, number>;
    };

    const settleData = prepareMVCP(ctx, true);
    Object.assign(ctx.state.props, { data: ["sent", "reply"] });
    indexByKey.set("reply", 1);
    sizes.set("reply", 500);
    values.set("totalSize", contentLength + 500);
    settleData?.();
    expect(requestAdjust).not.toHaveBeenCalled();
    expect(ctx.state.scroll).toBe(end);

    const settleSize = prepareMVCP(ctx, false, "item-size");
    sizes.set("reply", 60);
    sizesKnown.set("reply", 60);
    values.set("totalSize", contentLength + 60);
    settleSize?.();
    expect(requestAdjust).toHaveBeenCalledExactlyOnceWith(60);
    expect(ctx.state.scroll).toBe(end + 60);
  });
});

describe("patched LegendList end following on iOS", () => {
  // Rows leave with the data change; the reply is measured taller in the same task.
  function resizeInOneTask(os: "android" | "ios", removed: number, grown: number) {
    const { prepareMVCP } = loadPatchedListInternals(os);
    const scrollTo = vi.fn();
    const microtasks = new Map<string, () => void>();
    const { ctx, values } = createFollowingList({
      idsInView: [],
      positions: [],
      indexByKey: new Map(),
      scrollAdjustHandler: { getAdjust: () => 0, requestAdjust: () => {} },
      refScroller: { current: { scrollTo } },
      scheduledWork: {
        cancel: () => {},
        has: () => false,
        timeout: () => {},
        microtask: (work: () => void, key: string) => microtasks.set(key, work),
      },
    });
    Object.assign(ctx.state.props, {
      maintainVisibleContentPosition: { data: true, size: true },
      maintainScrollAtEnd: {
        animated: false,
        onDataChange: true,
        onItemLayout: true,
        onLayout: true,
      },
    });
    values.set("readyToRender", true);
    const resize = (by: number, dataChanged: boolean) => {
      const settle = prepareMVCP(ctx, dataChanged, dataChanged ? undefined : "item-size");
      values.set("totalSize", Number(values.get("totalSize")) + by);
      settle?.();
    };
    if (removed) resize(-removed, true);
    if (grown) resize(grown, false);
    expect(ctx.state.scroll).toBe(end - removed + grown);
    for (const work of microtasks.values()) work();
    return scrollTo;
  }

  it("lands on the end when a row leaves while the reply grows", () => {
    const scrollTo = resizeInOneTask("ios", 28, 46);
    expect(scrollTo).toHaveBeenCalledExactlyOnceWith({ animated: false, x: 0, y: end + 18 });
  });

  it("leaves a lone shrink or growth, and Android, to the native scroll view", () => {
    expect(resizeInOneTask("ios", 28, 0)).not.toHaveBeenCalled();
    expect(resizeInOneTask("ios", 0, 46)).not.toHaveBeenCalled();
    expect(resizeInOneTask("android", 28, 46)).not.toHaveBeenCalled();
  });
});

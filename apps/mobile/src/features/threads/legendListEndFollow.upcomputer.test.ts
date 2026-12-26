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
}

// Like legendListAtEnd.test.ts, but as the bundle runs on Android.
function loadPatchedListInternals(): ListInternals {
  const webBundlePath = require.resolve("@legendapp/list/react-native");
  const bundlePath = NodePath.join(NodePath.dirname(webBundlePath), "react-native.js");
  const source = `${NodeFS.readFileSync(bundlePath, "utf8")}\nmodule.exports.internals = { onScroll, finishScrollTo };`;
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
    Platform: withInertFallback({ OS: "android" }),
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

const { onScroll, finishScrollTo } = loadPatchedListInternals();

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

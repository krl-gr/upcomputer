import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

// The jsdom test environment cannot load this repo's test setup (it imports
// `node:sea`), so the DOM is installed by hand before React loads.
await vi.hoisted(async () => {
  // @ts-expect-error jsdom ships no type declarations and this repo has no @types/jsdom.
  const { JSDOM } = await import("jsdom");
  const { window } = new JSDOM("<!doctype html><html><body></body></html>", {
    url: "http://localhost/",
    pretendToBeVisual: true,
  });
  const source = window as unknown as Record<string, unknown>;
  // Node's own event classes cannot be dispatched on jsdom nodes.
  const replaced = new Set(["navigator", "Event", "CustomEvent", "EventTarget"]);
  for (const key of Object.getOwnPropertyNames(window)) {
    if (replaced.has(key) || !(key in globalThis)) {
      Object.defineProperty(globalThis, key, { configurable: true, value: source[key] });
    }
  }
  Object.defineProperty(globalThis, "window", { configurable: true, value: window });
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
});

const surface = vi.hoisted(() => ({ composerFooter: "upcomputer" as "upstream" | "upcomputer" }));
vi.mock("../product/productFlags", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../product/productFlags")>()),
  productSurface: () => surface.composerFooter,
}));

const { act, useEffect, useState } = await import("react");
const { createRoot } = await import("react-dom/client");
const {
  createCompactPromptFit,
  isComposerCompact,
  useCompactComposerChat,
  useCompactPromptReachesFade,
  useIsCompactComposerChat,
} = await import("./compactComposer");
const { scopedThreadKey, scopeThreadRef } = await import("@t3tools/client-runtime/environment");
const { EnvironmentId, ThreadId } = await import("@t3tools/contracts/baseSchemas");
type CompactComposerInput = import("./compactComposer").CompactComposerInput;

const idle: CompactComposerInput = {
  isBotChat: true,
  enabled: true,
  hasMultilinePrompt: false,
  hasLongPrompt: false,
  hasAttachments: false,
  hasPendingRequest: false,
  hasExpandedChrome: false,
};

afterEach(() => {
  surface.composerFooter = "upcomputer";
});

describe("isComposerCompact", () => {
  it("compacts a bot chat's composer whose content fits one row", () => {
    expect(isComposerCompact(idle)).toBe(true);
  });

  it.each([
    ["the chat is an ordinary thread", { isBotChat: false }],
    ["full composer in bot chats is on", { enabled: false }],
    ["the prompt runs past one line", { hasMultilinePrompt: true }],
    ["the prompt reaches the row's fade", { hasLongPrompt: true }],
    ["the draft has attachments", { hasAttachments: true }],
    ["an approval or question waits", { hasPendingRequest: true }],
    ["its controls, a menu, drag or error are up", { hasExpandedChrome: true }],
  ])("stays full when %s", (_reason, override) => {
    expect(isComposerCompact({ ...idle, ...override })).toBe(false);
  });

  it("leaves upstream's composer alone", () => {
    surface.composerFooter = "upstream";
    expect(isComposerCompact(idle)).toBe(false);
  });
});

describe("createCompactPromptFit", () => {
  // The full line is 760px; the compact row's line, up to its fade, 700px.
  const full = { compact: false, fullLineWidth: 760, compactLineWidth: 0 };
  const compact = { compact: true, fullLineWidth: 760, compactLineWidth: 700 };

  it("goes full when the line reaches the fade, and stays full with the same text", () => {
    const fits = createCompactPromptFit();
    expect(fits({ ...compact, textWidth: 700 })).toBe(false);
    expect(fits({ ...compact, textWidth: 730 })).toBe(true);
    expect(fits({ ...full, textWidth: 730 })).toBe(true);
    expect(fits({ ...full, textWidth: 700 })).toBe(false);
  });

  it("keeps the limit through a resize while full", () => {
    const fits = createCompactPromptFit();
    fits({ ...compact, textWidth: 0 });
    expect(fits({ ...full, fullLineWidth: 560, textWidth: 510 })).toBe(true);
    expect(fits({ ...full, fullLineWidth: 560, textWidth: 490 })).toBe(false);
  });

  it("leaves the full form alone until it has been compact", () => {
    expect(createCompactPromptFit()({ ...full, textWidth: 750 })).toBe(false);
  });
});

describe("useCompactPromptReachesFade", () => {
  let container: HTMLDivElement;
  let root: import("react-dom/client").Root;
  let reachesFade: boolean | null = null;
  let restore: () => void = () => {};

  // A 900px body around an 800px editor; each character is 10px wide.
  function Composer(props: { readonly draftKey: string; readonly text: string }) {
    const [long, observeBody] = useCompactPromptReachesFade();
    // React Compiler keeps the composer body's ref callback, so it runs once per mount.
    const [bodyRef] = useState(() => observeBody);
    useEffect(() => {
      reachesFade = long;
    }, [long]);
    return (
      <div data-chat-composer-surface="true">
        <div ref={bodyRef} data-width="900">
          <div key={props.draftKey} data-testid="composer-editor" data-width="800">
            {props.text}
          </div>
        </div>
        <div data-composer-footer-compact="true" />
      </div>
    );
  }

  beforeEach(() => {
    document.documentElement.style.fontSize = "16px";
    const clientWidth = vi
      .spyOn(Element.prototype, "clientWidth", "get")
      .mockImplementation(function (this: Element) {
        return this.isConnected ? Number(this.getAttribute("data-width") ?? 0) : 0;
      });
    const rangeRect = Range.prototype.getBoundingClientRect;
    Range.prototype.getBoundingClientRect = function (this: Range) {
      return { width: this.toString().length * 10 } as DOMRect;
    };
    restore = () => {
      clientWidth.mockRestore();
      Range.prototype.getBoundingClientRect = rangeRect;
      document.documentElement.style.fontSize = "";
    };
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    restore();
  });

  it("goes full a couple of characters before the fade", async () => {
    // The fade starts 24px before the editor's end, the switch 16px before that: at 760px.
    await act(async () => root.render(<Composer draftKey="a" text={"x".repeat(75)} />));
    expect(reachesFade).toBe(false);
    await act(async () => root.render(<Composer draftKey="a" text={"x".repeat(77)} />));
    expect(reachesFade).toBe(true);
  });

  it("measures the editor a new draft mounts", async () => {
    await act(async () => root.render(<Composer draftKey="a" text="hi" />));
    expect(reachesFade).toBe(false);
    await act(async () => root.render(<Composer draftKey="b" text={"x".repeat(85)} />));
    expect(reachesFade).toBe(true);
  });
});

describe("useIsCompactComposerChat", () => {
  const environmentId = EnvironmentId.make("environment-1");
  const threadId = ThreadId.make("thread-1");
  let container: HTMLDivElement;
  let root: import("react-dom/client").Root;
  let compact: boolean | null = null;

  function Chat(props: { readonly marked: boolean }) {
    useCompactComposerChat(
      props.marked ? scopedThreadKey(scopeThreadRef(environmentId, threadId)) : null,
    );
    const isCompact = useIsCompactComposerChat(environmentId, threadId);
    useEffect(() => {
      compact = isCompact;
    }, [isCompact]);
    return null;
  }

  beforeEach(() => {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
  });

  it("follows the bot header's mark on the chat", async () => {
    await act(async () => root.render(<Chat marked={false} />));
    expect(compact).toBe(false);
    await act(async () => root.render(<Chat marked />));
    expect(compact).toBe(true);
    await act(async () => root.render(<Chat marked={false} />));
    expect(compact).toBe(false);
  });
});

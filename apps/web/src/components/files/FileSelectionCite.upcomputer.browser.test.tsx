import { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { useRef, type ReactNode } from "react";
import { describe, expect, it, vi } from "vite-plus/test";
import { cdp, page, userEvent } from "vite-plus/test/browser";
import "~/index.css";

import { render } from "../../../test/render";
import type { ReviewCommentContext } from "~/reviewCommentContext";

const state = vi.hoisted(() => ({
  added: [] as Array<{ target: unknown; comment: ReviewCommentContext }>,
}));

// The real store persists drafts to localStorage; these tests only need what Cite adds.
vi.mock(import("~/composerDraftStore"), () => ({
  useComposerDraftStore: ((
    selector: (store: { addReviewComment: (target: unknown, comment: unknown) => void }) => unknown,
  ) =>
    selector({
      addReviewComment: (target, comment) =>
        state.added.push({ target, comment: comment as ReviewCommentContext }),
    })) as never,
}));
vi.mock(import("~/components/DiffWorkerPoolProvider"), () => ({
  DiffWorkerPoolProvider: ({ children }: { children?: ReactNode }) => <>{children}</>,
}));

import { getSyntaxHighlighterPromise } from "~/lib/syntaxHighlighting";
import ReadOnlySourcePreview, { type SourceSelectionHandle } from "./ReadOnlySourcePreview";
import { FileSelectionCite, renderedMarkdownQuote } from "./FileSelectionCite";
import { quoteFromOffsets } from "./fileSelectionQuote";

const thread = {
  environmentId: EnvironmentId.make("cite-test"),
  threadId: ThreadId.make("thread"),
};
const text = `${Array.from({ length: 40 }, (_, index) => `const value${index + 1} = ${index + 1};`).join("\n")}\n`;

function ReadOnlyCite(props: { target?: typeof thread }) {
  const selection = useRef<SourceSelectionHandle>(null);
  return (
    <div className="flex h-80 w-140 flex-col">
      <FileSelectionCite
        composerDraftTarget={props.target}
        filePath="src/values.ts"
        capture={() => {
          const selected = selection.current?.selected();
          return selected ? quoteFromOffsets(text, selected.start, selected.end) : null;
        }}
      >
        <ReadOnlySourcePreview name="values.ts" text={text} selectionRef={selection} />
      </FileSelectionCite>
    </div>
  );
}

function textPoint(row: Element, column: number) {
  const walker = document.createTreeWalker(row, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const length = node.nodeValue?.length ?? 0;
    if (column <= length) return { node, offset: column };
    column -= length;
  }
  throw new Error("column past the row");
}

const citeButton = () => page.getByRole("button", { name: "Cite selection in composer" });

describe("FileSelectionCite", () => {
  it("cites a partial selection in a file's shadow root with its lines and text", async () => {
    state.added = [];
    await getSyntaxHighlighterPromise("typescript");
    await using screen = await render(<ReadOnlyCite target={thread} />);
    const root = () => screen.container.querySelector("diffs-container")?.shadowRoot;
    const row = (line: number) => root()?.querySelector(`[data-line="${line}"]`);
    await vi.waitFor(() => expect(row(4)?.textContent).toContain("value4"));

    // `window.getSelection().getRangeAt` cannot see into the shadow root this selection lives in.
    const start = textPoint(row(2)!, "const ".length);
    const end = textPoint(row(4)!, "const value4".length);
    document.getSelection()!.setBaseAndExtent(start.node, start.offset, end.node, end.offset);

    await expect.element(citeButton()).toBeVisible();
    await userEvent.click(citeButton());

    expect(state.added).toHaveLength(1);
    expect(state.added[0]!.target).toEqual(thread);
    expect(state.added[0]!.comment).toMatchObject({
      filePath: "src/values.ts",
      startIndex: 1,
      endIndex: 3,
      rangeLabel: "L2 to L4",
      text: "",
      diff: "value2 = 2;\nconst value3 = 3;\nconst value4",
      fenceLanguage: "ts",
    });
    await expect.element(citeButton()).not.toBeInTheDocument();
    expect(document.getSelection()?.isCollapsed).toBe(true);
  });

  it("in an editor, shows Cite for a pointer selection and hides it for keys", async () => {
    state.added = [];
    let reads = 0;
    let selected: { startLine: number; endLine: number; text: string } | null = {
      startLine: 1,
      endLine: 1,
      text: "editable",
    };
    await using screen = await render(
      <div className="flex h-40 w-100 flex-col">
        <FileSelectionCite
          composerDraftTarget={thread}
          filePath="notes.txt"
          editing
          capture={() => {
            reads += 1;
            return selected;
          }}
        >
          {/* Like the file editor: it paints its own selection and prevents pointerdown, so the
              document never holds a selection and Cite reads only the editor's model. */}
          <div
            contentEditable
            suppressContentEditableWarning
            className="flex-1"
            onPointerDown={(event) => event.preventDefault()}
          >
            editable text here
          </div>
        </FileSelectionCite>
      </div>,
    );
    const editable = screen.container.querySelector<HTMLElement>("[contenteditable]")!;
    editable.focus();
    const box = editable.getBoundingClientRect();
    const frame = window.frameElement?.getBoundingClientRect();
    const mouse = (type: "mousePressed" | "mouseMoved" | "mouseReleased", x: number) =>
      cdp().send("Input.dispatchMouseEvent", {
        type,
        x: box.left + x + (frame?.left ?? 0),
        y: box.top + 8 + (frame?.top ?? 0),
        button: "left",
        buttons: type === "mouseReleased" ? 0 : 1,
        clickCount: 1,
      });
    await mouse("mousePressed", 1);
    await mouse("mouseMoved", 40);
    await mouse("mouseReleased", 40);
    await expect.element(citeButton()).toBeVisible();

    // Extending the selection with the keyboard is editing; Cite gets out of the way.
    await userEvent.keyboard("{Shift>}{ArrowRight}{/Shift}");
    await expect.element(citeButton()).not.toBeInTheDocument();

    // Tab stays the editor's: it does not move focus onto a Cite button.
    await mouse("mousePressed", 1);
    await mouse("mouseMoved", 40);
    await mouse("mouseReleased", 40);
    await expect.element(citeButton()).toBeVisible();
    await userEvent.keyboard("{Tab}");
    expect(document.activeElement?.closest("button")).toBeNull();
    await expect.element(citeButton()).not.toBeInTheDocument();

    // A click that leaves no selection in the editor shows nothing.
    selected = null;
    const readsBefore = reads;
    await mouse("mousePressed", 1);
    await mouse("mouseReleased", 1);
    await vi.waitFor(() => expect(reads).toBeGreaterThan(readsBefore));
    await expect.element(citeButton()).not.toBeInTheDocument();
  });

  it("maps a selection in rendered Markdown back to its source lines", async () => {
    const source = "# Title\n\nIntro line.\n\n- first item\n- second item\n";
    await using screen = await render(
      <div>
        <div data-markdown-source-start={0} data-markdown-source-end={source.length - 1}>
          <h1>Title</h1>
          <p>Intro line.</p>
          <ul>
            <li>first item</li>
            <li>second item</li>
          </ul>
        </div>
      </div>,
    );
    const items = screen.container.querySelectorAll("li");
    const range = document.createRange();
    range.setStart(items[0]!.firstChild!, 0);
    range.setEnd(items[1]!.firstChild!, "second".length);
    document.getSelection()!.removeAllRanges();
    document.getSelection()!.addRange(range);
    expect(renderedMarkdownQuote(range, source)).toEqual({
      startLine: 5,
      endLine: 6,
      text: "first item\nsecond",
    });
    document.getSelection()!.removeAllRanges();
  });
});

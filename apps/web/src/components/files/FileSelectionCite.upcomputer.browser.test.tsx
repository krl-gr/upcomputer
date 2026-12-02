import { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { type ReactNode, useRef, useState } from "react";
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

const thread = {
  environmentId: EnvironmentId.make("cite-test"),
  threadId: ThreadId.make("thread"),
};
const text = `${Array.from({ length: 40 }, (_, index) => `const value${index + 1} = ${index + 1};`).join("\n")}\n`;

const noSourceSelection = { current: null };

function ReadOnlyCite(props: { target?: typeof thread; text?: string; className?: string }) {
  const contents = props.text ?? text;
  const selection = useRef<SourceSelectionHandle>(null);
  const [viewport, setViewport] = useState<HTMLDivElement | null>(null);
  return (
    <div ref={setViewport} className={props.className ?? "flex h-80 w-140 flex-col"}>
      <ReadOnlySourcePreview
        name="values.ts"
        text={contents}
        wordWrap={false}
        selectionRef={selection}
      />
      <FileSelectionCite
        viewport={viewport}
        composerDraftTarget={props.target}
        filePath="src/values.ts"
        contents={contents}
        editor={null}
        sourceSelection={selection}
      />
    </div>
  );
}

type CiteEditor = NonNullable<Parameters<typeof FileSelectionCite>[0]["editor"]>;

function EditorCite(props: { editor: CiteEditor; children: ReactNode }) {
  const [viewport, setViewport] = useState<HTMLDivElement | null>(null);
  return (
    <div ref={setViewport} className="flex h-40 w-100 flex-col">
      {props.children}
      <FileSelectionCite
        viewport={viewport}
        composerDraftTarget={thread}
        filePath="notes.txt"
        contents="editable text here"
        editor={props.editor}
        sourceSelection={noSourceSelection}
      />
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

  it("shows Cite for a mouse drag or double click in a read-only file", async () => {
    state.added = [];
    await getSyntaxHighlighterPromise("typescript");
    await using screen = await render(<ReadOnlyCite target={thread} />);
    const row = (line: number) =>
      screen.container
        .querySelector("diffs-container")
        ?.shadowRoot?.querySelector<HTMLElement>(`[data-line="${line}"]`);
    await vi.waitFor(() => expect(row(3)?.textContent).toContain("value3"));
    const frame = window.frameElement?.getBoundingClientRect();
    const mouse = (
      type: "mousePressed" | "mouseMoved" | "mouseReleased",
      line: number,
      x: number,
      clickCount = 1,
    ) => {
      const box = row(line)!.getBoundingClientRect();
      return cdp().send("Input.dispatchMouseEvent", {
        type,
        x: box.left + x + (frame?.left ?? 0),
        y: box.top + box.height / 2 + (frame?.top ?? 0),
        button: "left",
        buttons: type === "mouseReleased" ? 0 : 1,
        clickCount,
      });
    };

    // A user's selection in a shadow root leaves the document's selection collapsed on the host.
    await mouse("mousePressed", 1, 2);
    await mouse("mouseMoved", 3, 30);
    await mouse("mouseReleased", 3, 30);
    expect(document.getSelection()?.toString()).toContain("value2");
    await expect.element(citeButton()).toBeVisible();
    await userEvent.click(citeButton());
    expect(state.added[0]!.comment).toMatchObject({ rangeLabel: "L1 to L3" });

    await mouse("mousePressed", 2, 10);
    await mouse("mouseReleased", 2, 10);
    await mouse("mousePressed", 2, 10, 2);
    await mouse("mouseReleased", 2, 10, 2);
    await expect.element(citeButton()).toBeVisible();
    await userEvent.click(citeButton());
    expect(state.added[1]!.comment).toMatchObject({ rangeLabel: "L2", diff: "const" });
  });

  it("cites lines past the rendered window of a long file", async () => {
    state.added = [];
    const long = `${Array.from({ length: 400 }, (_, index) => `line ${index + 1}`).join("\n")}\n`;
    await getSyntaxHighlighterPromise("typescript");
    await using screen = await render(
      <ReadOnlyCite target={thread} text={long} className="flex h-100 w-140 flex-col" />,
    );
    const root = screen.container.querySelector("diffs-container")!.shadowRoot!;
    const rows = () => root.querySelectorAll("[data-line]");
    await vi.waitFor(() => expect(rows()[0]?.textContent).toBe("line 1"));

    await userEvent.click(rows()[2]!.querySelector("span")!, { position: { x: 1, y: 5 } });
    const scroller = screen.container.querySelector(".file-preview-virtualizer")!;
    scroller.scrollTop = scroller.scrollHeight;
    // Line 3, where the selection starts, is no longer rendered.
    await vi.waitFor(() => expect(rows()[0]?.textContent).not.toBe("line 1"));
    const lastRow = [...rows()].findLast((row) => row.querySelector("span") !== null)!;
    await userEvent.click(lastRow.querySelector("span")!, {
      position: { x: 1, y: 5 },
      modifiers: ["Shift"],
    });
    const endLine = Number(lastRow.textContent!.replace("line ", ""));
    expect(endLine).toBeGreaterThan(350);

    await expect.element(citeButton()).toBeVisible();
    await userEvent.click(citeButton());

    // The selection ends at the start of the clicked row, so that row's line break ends the quote.
    expect(state.added).toHaveLength(1);
    expect(state.added[0]!.comment).toMatchObject({
      startIndex: 2,
      endIndex: endLine - 2,
      rangeLabel: `L3 to L${endLine - 1}`,
      diff: long.slice(long.indexOf("line 3\n"), long.indexOf(`line ${endLine}\n`) - 1),
    });
  });

  it("in an editor, shows Cite for a pointer selection and hides it for keys", async () => {
    state.added = [];
    let reads = 0;
    let selected: { start: number; end: number } | null = { start: 0, end: "editable".length };
    const editorText = "editable text here";
    const editor = {
      getText: () => editorText,
      getViewState: () => {
        reads += 1;
        return {
          selections: selected
            ? [
                {
                  start: { line: 0, character: selected.start },
                  end: { line: 0, character: selected.end },
                  direction: "forward",
                },
              ]
            : [],
        };
      },
      setSelections: () => {},
    } as unknown as CiteEditor;
    await using screen = await render(
      <EditorCite editor={editor}>
        {/* Like the file editor: it paints its own selection and prevents pointerdown, so the
            document never holds a selection and Cite reads only the editor's model. */}
        <div
          contentEditable
          suppressContentEditableWarning
          className="flex-1"
          onPointerDown={(event) => event.preventDefault()}
        >
          {editorText}
        </div>
      </EditorCite>,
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

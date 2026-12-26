import { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { useState } from "react";
import { describe, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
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

import { FileSelectionCite, renderedMarkdownQuote } from "./FileSelectionCite";

const thread = {
  environmentId: EnvironmentId.make("cite-test"),
  threadId: ThreadId.make("thread"),
};
const source = "# Title\n\nIntro line.\n\n- first item\n- second item\n";

/** Rendered Markdown as the file view shows it: each piece names its place in the source. */
function MarkdownCite(props: { contents: string | undefined }) {
  const [viewport, setViewport] = useState<HTMLDivElement | null>(null);
  return (
    <div ref={setViewport} className="flex h-80 w-140 flex-col">
      <div data-markdown-source-start={0} data-markdown-source-end={source.length - 1}>
        <h1>Title</h1>
        <p>Intro line.</p>
        <ul>
          <li>first item</li>
          <li>second item</li>
        </ul>
      </div>
      <FileSelectionCite
        viewport={viewport}
        composerDraftTarget={thread}
        filePath="notes.md"
        contents={props.contents}
      />
    </div>
  );
}

const citeButton = () => page.getByRole("button", { name: "Cite selection in composer" });

function selectListItems(container: HTMLElement) {
  const items = container.querySelectorAll("li");
  document
    .getSelection()!
    .setBaseAndExtent(items[0]!.firstChild!, 0, items[1]!.firstChild!, "second".length);
}

describe("FileSelectionCite", () => {
  it("cites a selection in rendered Markdown with its source lines and text", async () => {
    state.added = [];
    await using screen = await render(<MarkdownCite contents={source} />);
    selectListItems(screen.container);

    await expect.element(citeButton()).toBeVisible();
    await userEvent.click(citeButton());

    expect(state.added).toHaveLength(1);
    expect(state.added[0]!.target).toEqual(thread);
    expect(state.added[0]!.comment).toMatchObject({
      filePath: "notes.md",
      rangeLabel: "L5 to L6",
      text: "",
      diff: "first item\nsecond",
    });
    await expect.element(citeButton()).not.toBeInTheDocument();
    expect(document.getSelection()?.isCollapsed).toBe(true);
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

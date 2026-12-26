import { describe, expect, it, vi } from "vite-plus/test";
import "~/index.css";

import { render } from "../../../test/render";

import { getSyntaxHighlighterPromise } from "~/lib/syntaxHighlighting";

import ReadOnlySourcePreview from "./ReadOnlySourcePreview";

const quoteButton = () =>
  document.querySelector<HTMLButtonElement>(
    '[data-file-selection-toolbar] button[aria-label="Quote selection in composer"]',
  );

describe("ReadOnlySourcePreview's Quote toolbar", () => {
  // The app check showed Quote / Comment for a selection holding only a line break.
  it("stays hidden for a selection of only a line break, and shows for text", async () => {
    const source = "line 1\nline 2\nline 3\n";
    await getSyntaxHighlighterPromise("text");
    await using screen = await render(
      <div className="flex h-100 flex-col">
        <ReadOnlySourcePreview
          name="readonly.txt"
          text={source}
          wordWrap={false}
          onQuoteSelection={() => {}}
        />
      </div>,
    );
    const rows = () =>
      screen.container
        .querySelector("diffs-container")
        ?.shadowRoot?.querySelectorAll<HTMLElement>("[data-line]") ?? [];
    // No row mounts before the diff worker pool has started, which takes over a second on a busy CI machine.
    await vi.waitFor(() => expect(rows().length).toBeGreaterThanOrEqual(3), { timeout: 10_000 });
    const scroller = screen.container.querySelector<HTMLElement>(".file-preview-virtualizer")!;
    const select = (startRow: number, startOffset: number, endRow: number, endOffset: number) => {
      scroller.dispatchEvent(
        new PointerEvent("pointerdown", { bubbles: true, button: 0, isPrimary: true }),
      );
      document
        .getSelection()!
        .setBaseAndExtent(
          rows()[startRow]!.querySelector("span")!.firstChild!,
          startOffset,
          rows()[endRow]!.querySelector("span")!.firstChild!,
          endOffset,
        );
      document.dispatchEvent(new Event("selectionchange"));
      window.dispatchEvent(
        new PointerEvent("pointerup", { bubbles: true, button: 0, isPrimary: true }),
      );
      window.dispatchEvent(new MouseEvent("mouseup", { bubbles: true, button: 0 }));
    };

    select(1, 0, 2, 0);
    await vi.waitFor(() => expect(quoteButton()).not.toBeNull());

    // From the end of line 2 to the start of line 3: the break between them and nothing else.
    select(1, "line 2".length, 2, 0);
    await vi.waitFor(() => expect(quoteButton()).toBeNull());
    document.getSelection()!.removeAllRanges();
  });
});

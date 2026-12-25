import { COMPOSER_CONTEXT_REVIEW_DIFF_MAX_CHARS } from "@t3tools/contracts/composerContext";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { useGT } from "gt-react";
import { QuoteIcon } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { type DraftId, useComposerDraftStore } from "~/composerDraftStore";
import { useStableCallback } from "~/hooks/useStableCallback";
import { isSelectionRectVisible, observeSelectionActions } from "~/lib/selectionActions";
import { buildFileReviewComment } from "~/reviewCommentContext";
import { Button } from "../ui/button";
import { nextFileCommentId } from "./fileCommentAnnotations";
import { type FileQuote, quoteFromRenderedMarkdown } from "./fileSelectionQuote";

type SelectionActionPoint = { x: number; y: number };

/** Near the pointer that ended the selection, else below its last line, inside `bounds` and the window. */
function resolveSelectionActionPosition(options: {
  bounds: { left: number; top: number; width: number; height: number };
  selectionRect: { right: number; bottom: number } | null;
  pointer: SelectionActionPoint | null;
  viewport: { width: number; height: number };
}): SelectionActionPoint {
  const { bounds, selectionRect, pointer, viewport } = options;
  const preferred = pointer ?? {
    x: selectionRect?.right ?? bounds.left + bounds.width - 140,
    y: selectionRect ? selectionRect.bottom + 4 : bounds.top + 12,
  };
  return {
    x: Math.max(
      8,
      Math.min(Math.max(bounds.left, preferred.x), bounds.left + bounds.width, viewport.width - 8),
    ),
    y: Math.max(
      8,
      Math.min(Math.max(bounds.top, preferred.y), bounds.top + bounds.height, viewport.height - 8),
    ),
  };
}

/**
 * The document's selection as a live range, when it lies inside `viewport`. A file renders in a
 * shadow root, which `getRangeAt` does not reach, so its composed range is read instead.
 */
function selectionRangeIn(viewport: HTMLElement): Range | null {
  const selection = document.getSelection();
  // Not `isCollapsed`: Chromium moves both ends of a pointer selection made inside a shadow root
  // onto its host, so the document's selection reads as collapsed while the composed range is not.
  if (!selection || selection.rangeCount === 0) return null;
  const shadowRoots = [...viewport.querySelectorAll("diffs-container")].flatMap((host) =>
    host.shadowRoot ? [host.shadowRoot] : [],
  );
  let composed: StaticRange | undefined;
  try {
    composed = selection.getComposedRanges({ shadowRoots })[0];
  } catch {
    composed = selection.getRangeAt(0);
  }
  if (!composed || composed.collapsed) return null;
  const contains = (node: Node) =>
    viewport.contains(node) || shadowRoots.some((root) => root.contains(node));
  if (!contains(composed.startContainer) || !contains(composed.endContainer)) return null;
  const range = document.createRange();
  range.setStart(composed.startContainer, composed.startOffset);
  range.setEnd(composed.endContainer, composed.endOffset);
  return range;
}

/**
 * The floating Cite action for text selected in rendered Markdown. It puts the selection into the
 * composer as a file and line chip. Code views quote through upstream's selection toolbar instead.
 */
export function FileSelectionCite({
  viewport,
  composerDraftTarget,
  filePath,
  contents,
}: {
  viewport: HTMLElement | null;
  composerDraftTarget: ScopedThreadRef | DraftId | undefined;
  filePath: string | null;
  /** The Markdown source when its rendered view is shown, else undefined. */
  contents: string | undefined;
}) {
  const active = composerDraftTarget !== undefined && filePath !== null && contents !== undefined;
  const [selection, setSelection] = useState<{
    quote: FileQuote;
    position: SelectionActionPoint;
  } | null>(null);
  const toolbarRef = useRef<HTMLButtonElement>(null);
  const actionsRef = useRef<ReturnType<typeof observeSelectionActions> | null>(null);
  const captureSelection = useStableCallback((range: Range): FileQuote | null =>
    contents === undefined ? null : renderedMarkdownQuote(range, contents),
  );
  const addReviewComment = useComposerDraftStore((store) => store.addReviewComment);
  const gt = useGT();

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- measures the toolbar DOM node and clamps its position inside the window before paint
  useLayoutEffect(() => {
    const toolbar = toolbarRef.current;
    if (!toolbar || !selection) return;
    const rect = toolbar.getBoundingClientRect();
    toolbar.style.left = `${Math.max(8, Math.min(selection.position.x, window.innerWidth - rect.width - 8))}px`;
    toolbar.style.top = `${Math.max(8, Math.min(selection.position.y, window.innerHeight - rect.height - 8))}px`;
  }, [selection]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- subscribes to document selectionchange and keydown to track text selections in the file
  useEffect(() => {
    if (!viewport || !active) return;
    const clear = () => setSelection(null);
    const view = viewport.ownerDocument.defaultView ?? window;
    // A double or triple click anchors below the selection, clear of where the next click lands.
    let pointer: SelectionActionPoint | null = null;
    const onMouseUp = (event: MouseEvent) => {
      pointer =
        event.button === 0 && event.detail < 2 && viewport.contains(event.target as Node)
          ? { x: event.clientX, y: event.clientY }
          : null;
    };
    const forgetPointer = () => {
      pointer = null;
    };
    const update = () => {
      const range = selectionRangeIn(viewport);
      const quote = range ? captureSelection(range) : null;
      if (!range || !quote) {
        clear();
        return;
      }
      const bounds = viewport.getBoundingClientRect();
      const rects = Array.from(range.getClientRects()).filter(
        (rect) => rect.width > 0 || rect.height > 0,
      );
      if (pointer === null && !rects.some((rect) => isSelectionRectVisible(rect, [bounds]))) {
        clear();
        return;
      }
      setSelection({
        quote,
        position: resolveSelectionActionPosition({
          bounds,
          selectionRect: rects.at(-1) ?? null,
          pointer,
          viewport: { width: window.innerWidth, height: window.innerHeight },
        }),
      });
    };
    const actions = observeSelectionActions({
      element: viewport,
      getActionElement: () => toolbarRef.current,
      restoreAfterScroll: true,
      immediateMultiClick: true,
      onSelection: update,
      onDismiss: clear,
    });
    view.addEventListener("mouseup", onMouseUp, true);
    viewport.addEventListener("scroll", forgetPointer, true);
    actionsRef.current = actions;
    const onKeyDown = (event: KeyboardEvent) => {
      const toolbar = toolbarRef.current;
      if (toolbar?.contains(event.target as Node)) return;
      if (
        event.key !== "Tab" ||
        event.shiftKey ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.isComposing ||
        event.defaultPrevented ||
        !toolbar ||
        toolbar.disabled
      ) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      toolbar.focus({ preventScroll: true });
    };
    document.addEventListener("keydown", onKeyDown, true);
    document.addEventListener("selectionchange", actions.selectionChanged);
    return () => {
      view.removeEventListener("mouseup", onMouseUp, true);
      viewport.removeEventListener("scroll", forgetPointer, true);
      document.removeEventListener("keydown", onKeyDown, true);
      document.removeEventListener("selectionchange", actions.selectionChanged);
      actions.dispose();
      actionsRef.current = null;
    };
  }, [active, captureSelection, viewport]);

  const tooLong =
    selection !== null && selection.quote.text.length > COMPOSER_CONTEXT_REVIEW_DIFF_MAX_CHARS;
  const dismiss = () => {
    actionsRef.current?.cancel();
    setSelection(null);
  };
  const cite = () => {
    if (!selection || tooLong || composerDraftTarget === undefined || filePath === null) return;
    const { quote } = selection;
    addReviewComment(composerDraftTarget, {
      ...buildFileReviewComment({
        id: nextFileCommentId(),
        filePath,
        startLine: quote.startLine,
        endLine: quote.endLine,
        text: "",
        contents: "",
      }),
      diff: quote.text,
    });
    document.getSelection()?.removeAllRanges();
    dismiss();
  };

  return selection
    ? createPortal(
        <Button
          ref={toolbarRef}
          type="button"
          size="xs"
          variant="glass"
          disabled={tooLong}
          aria-label={tooLong ? gt`Selection is too long to cite` : gt`Cite selection in composer`}
          className="fixed z-50 max-w-[calc(100vw-1rem)]"
          style={{ left: selection.position.x, top: selection.position.y }}
          onPointerDown={(event) => event.preventDefault()}
          onClick={cite}
          onKeyDown={(event) => {
            event.stopPropagation();
            if (event.key === "Escape" && !event.nativeEvent.isComposing) {
              event.preventDefault();
              dismiss();
            }
          }}
        >
          <QuoteIcon aria-hidden="true" className="size-3.5" />
          {tooLong
            ? gt`Shorten selection`
            : gt({ context: "verb, button that quotes the selected text" })`Cite`}
        </Button>,
        document.body,
      )
    : null;
}

/** The quote for a selection in rendered Markdown, whose pieces carry their place in the source. */
export function renderedMarkdownQuote(range: Range, source: string): FileQuote | null {
  const pieceOf = (node: Node) =>
    (node instanceof Element ? node : node.parentElement)?.closest<HTMLElement>(
      "[data-markdown-source-start]",
    ) ?? null;
  const first = pieceOf(range.startContainer);
  // A selection that runs to the end of a piece can end on the list around the pieces.
  const last = pieceOf(range.endContainer) ?? first;
  if (!first || !last) return null;
  return quoteFromRenderedMarkdown(
    source,
    Number(first.dataset.markdownSourceStart),
    Number(last.dataset.markdownSourceEnd),
    // Unlike the range's text, the selection's keeps the line breaks between rendered blocks.
    document.getSelection()?.toString() || range.toString(),
  );
}

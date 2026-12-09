import { COMPOSER_CONTEXT_REVIEW_DIFF_MAX_CHARS, type ScopedThreadRef } from "@t3tools/contracts";
import { useGT } from "gt-react";
import { QuoteIcon } from "lucide-react";
import { type RefObject, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Editor } from "@pierre/diffs/edit";

import { type DraftId, useComposerDraftStore } from "~/composerDraftStore";
import { useStableCallback } from "~/hooks/useStableCallback";
import { isSelectionRectVisible, observeSelectionActions } from "~/lib/selectionActions";
import { buildFileReviewComment } from "~/reviewCommentContext";
import { Button } from "../ui/button";
import { nextFileCommentId } from "./fileCommentAnnotations";
import {
  type FileQuote,
  offsetOfPosition,
  quoteFromOffsets,
  quoteFromRenderedMarkdown,
} from "./fileSelectionQuote";
import type { SourceSelectionHandle } from "./ReadOnlySourcePreview";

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

type FileEditor = Pick<Editor, "getText" | "getViewState" | "setSelections">;

/**
 * The floating Cite action for text selected in a file. It puts the selection into the composer
 * as a file and line chip. It reads whichever surface is mounted in `viewport`: the editor, the
 * read-only source view, or rendered Markdown. In the editor it keeps out of the way of typing:
 * only a pointer selection shows it, a key press hides it, and Tab stays the editor's.
 */
export function FileSelectionCite({
  viewport,
  composerDraftTarget,
  filePath,
  contents,
  editor,
  sourceSelection,
}: {
  viewport: HTMLElement | null;
  composerDraftTarget: ScopedThreadRef | DraftId | undefined;
  filePath: string | null;
  /** The file's text, or undefined when the view holds only part of it. */
  contents: string | undefined;
  editor: FileEditor | null;
  sourceSelection: RefObject<SourceSelectionHandle | null>;
}) {
  const editing = editor !== null;
  const active = composerDraftTarget !== undefined && filePath !== null && contents !== undefined;
  const [selection, setSelection] = useState<{
    quote: FileQuote;
    position: SelectionActionPoint;
  } | null>(null);
  const toolbarRef = useRef<HTMLButtonElement>(null);
  const actionsRef = useRef<ReturnType<typeof observeSelectionActions> | null>(null);
  const captureSelection = useStableCallback((range: Range | null): FileQuote | null => {
    if (contents === undefined) return null;
    if (editor) return editorSelectionQuote(editor);
    const handle = sourceSelection.current;
    if (handle) {
      const selected = handle.selected();
      return selected ? quoteFromOffsets(contents, selected.start, selected.end) : null;
    }
    return range ? renderedMarkdownQuote(range, contents) : null;
  });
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

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- subscribes to editor pointer and key events to track the editor's own selection
  useEffect(() => {
    if (!viewport || !active || !editing) return;
    const view = viewport.ownerDocument.defaultView!;
    const clear = () => setSelection(null);
    let pressed = false;
    let frame: number | null = null;
    const isToolbar = (target: EventTarget | null) =>
      toolbarRef.current?.contains(target as Node) ?? false;
    const onPointerDown = (event: PointerEvent) => {
      if (isToolbar(event.target)) return;
      if (frame !== null) view.cancelAnimationFrame(frame);
      clear();
      pressed = event.isPrimary && event.button === 0 && viewport.contains(event.target as Node);
    };
    // The editor paints its own selection and prevents pointerdown, so neither the document's
    // selection nor mouseup reports it. Its model is read once the release has settled it.
    const onPointerUp = (event: PointerEvent) => {
      if (!pressed || !event.isPrimary || event.button !== 0) return;
      pressed = false;
      const pointer = { x: event.clientX, y: event.clientY };
      frame = view.requestAnimationFrame(() => {
        frame = null;
        const quote = captureSelection(null);
        if (!quote) return;
        setSelection({
          quote,
          position: resolveSelectionActionPosition({
            bounds: viewport.getBoundingClientRect(),
            selectionRect: null,
            pointer,
            viewport: { width: view.innerWidth, height: view.innerHeight },
          }),
        });
      });
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (!isToolbar(event.target)) clear();
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    view.addEventListener("pointerup", onPointerUp, true);
    document.addEventListener("keydown", onKeyDown, true);
    viewport.addEventListener("scroll", clear, true);
    view.addEventListener("blur", clear);
    view.addEventListener("resize", clear);
    return () => {
      if (frame !== null) view.cancelAnimationFrame(frame);
      document.removeEventListener("pointerdown", onPointerDown, true);
      view.removeEventListener("pointerup", onPointerUp, true);
      document.removeEventListener("keydown", onKeyDown, true);
      viewport.removeEventListener("scroll", clear, true);
      view.removeEventListener("blur", clear);
      view.removeEventListener("resize", clear);
    };
  }, [active, captureSelection, editing, viewport]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- subscribes to document selectionchange and keydown to track text selections in the file
  useEffect(() => {
    if (!viewport || !active || editing) return;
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
  }, [active, captureSelection, editing, viewport]);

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
    if (editor) collapseEditorSelection(editor);
    else document.getSelection()?.removeAllRanges();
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

/** The editor's primary selection, read from its document so rows outside the window count. */
function editorSelectionQuote(editor: FileEditor | null): FileQuote | null {
  const selection = editor?.getViewState().selections?.at(-1);
  if (!editor || !selection) return null;
  const text = editor.getText();
  return quoteFromOffsets(
    text,
    offsetOfPosition(text, selection.start.line, selection.start.character),
    offsetOfPosition(text, selection.end.line, selection.end.character),
  );
}

function collapseEditorSelection(editor: FileEditor) {
  const end = editor.getViewState().selections?.at(-1)?.end;
  if (end) editor.setSelections([{ start: end, end, direction: "none" }]);
}

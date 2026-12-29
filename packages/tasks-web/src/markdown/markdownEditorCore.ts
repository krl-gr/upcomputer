import {
  Editor,
  commandsCtx,
  defaultValueCtx,
  editorViewCtx,
  editorViewOptionsCtx,
  parserCtx,
  prosePluginsCtx,
  rootCtx,
  serializerCtx,
} from "@milkdown/core";
import type { Ctx } from "@milkdown/ctx";
import { block } from "@milkdown/plugin-block";
import { clipboard } from "@milkdown/plugin-clipboard";
import { history } from "@milkdown/plugin-history";
import { trailing } from "@milkdown/plugin-trailing";
import {
  addBlockTypeCommand,
  createCodeBlockCommand,
  turnIntoTextCommand,
  wrapInBlockTypeCommand,
  wrapInBlockquoteCommand,
  wrapInHeadingCommand,
} from "@milkdown/preset-commonmark";
import { insertTableCommand } from "@milkdown/preset-gfm";
import type { Node as ProseNode } from "@milkdown/prose/model";
import { EditorState, Plugin, PluginKey, TextSelection } from "@milkdown/prose/state";
import { Decoration, DecorationSet, type EditorView } from "@milkdown/prose/view";

import { configureMarkdownFormat, markdownPresets, safeLinkHref } from "./markdownFormat.ts";

/** An open `/` menu: where it shows and the text typed after the slash. */
export interface SlashMenuState {
  readonly left: number;
  readonly top: number;
  readonly query: string;
  /** The `/query` text the chosen command replaces; empty for the block handle's "+". */
  readonly from: number;
  readonly to: number;
}

export interface MarkdownEditorHooks {
  /** The document changed: typed, pasted, toggled, or replaced from outside. */
  readonly onDocChanged: () => void;
  readonly onFocusChange: (focused: boolean) => void;
  /** The `/` menu opened, moved or closed (null). */
  readonly onSlashMenu: (menu: SlashMenuState | null) => void;
  /** Every key first; true when the `/` menu used it. */
  readonly onKey: (event: KeyboardEvent) => boolean;
  readonly onOpenLink: (href: string) => void;
  readonly isEditable: () => boolean;
  readonly placeholder: () => string;
  readonly ariaLabel: () => string;
}

/** Wande's task checkbox toggle: a click in the left gutter of a task item. */
function taskToggleClick(view: EditorView, event: MouseEvent): boolean {
  if (!(event.target instanceof HTMLElement) || !view.editable) return false;
  const item = event.target.closest<HTMLLIElement>('li[data-item-type="task"]');
  if (!item || event.clientX > item.getBoundingClientRect().left + 30) return false;
  const $pos = view.state.doc.resolve(
    Math.min(view.posAtDOM(item, 0), view.state.doc.content.size),
  );
  for (let depth = $pos.depth; depth > 0; depth -= 1) {
    const node = $pos.node(depth);
    if (node.type.name === "list_item" && node.attrs.checked != null) {
      view.dispatch(
        view.state.tr.setNodeMarkup($pos.before(depth), undefined, {
          ...node.attrs,
          checked: !node.attrs.checked,
        }),
      );
      event.preventDefault();
      return true;
    }
  }
  return false;
}

/**
 * A link never navigates the app's own window: the editor cancels every click
 * on one and opens only http(s) and mailto links through `onOpenLink`. Cmd+click
 * (Ctrl+click) opens a link while editing, where a plain click edits it; while
 * the field is read-only a plain click opens it too.
 */
function openLinkClick(view: EditorView, event: MouseEvent, hooks: MarkdownEditorHooks): boolean {
  if (!(event.target instanceof Element)) return false;
  const anchor = event.target.closest("a");
  if (!anchor || !view.dom.contains(anchor)) return false;
  event.preventDefault();
  if (event.type !== "click" || (view.editable && !(event.metaKey || event.ctrlKey))) return false;
  const href = safeLinkHref(anchor.getAttribute("href"));
  if (href && /^(https?:|mailto:)/i.test(href.trim())) hooks.onOpenLink(href.trim());
  return true;
}

/** The `/query` before the cursor in a text block, as in wande. */
function slashMenuAt(view: EditorView): SlashMenuState | null {
  const { selection } = view.state;
  if (!selection.empty || !view.hasFocus()) return null;
  const { $from, from } = selection;
  if (!$from.parent.isTextblock || $from.parent.type.name === "code_block") return null;
  const before = $from.parent.textBetween(0, $from.parentOffset, "\0", "\0");
  const match = /(?:^|\s)\/([^\s/]*)$/.exec(before);
  if (!match) return null;
  const query = match[1] ?? "";
  const coords = view.coordsAtPos(from);
  return {
    left: coords.left,
    top: coords.bottom + 6,
    query,
    from: from - query.length - 1,
    to: from,
  };
}

function sameMenu(left: SlashMenuState | null, right: SlashMenuState | null) {
  return (
    left === right ||
    (left !== null &&
      right !== null &&
      left.query === right.query &&
      left.from === right.from &&
      left.left === right.left &&
      left.top === right.top)
  );
}

function editorPlugin(hooks: MarkdownEditorHooks) {
  let menu: SlashMenuState | null = null;
  const reportMenu = (view: EditorView) => {
    const next = slashMenuAt(view);
    if (sameMenu(menu, next)) return;
    menu = next;
    hooks.onSlashMenu(next);
  };
  return new Plugin({
    key: new PluginKey("upcomputer-markdown-editor"),
    view: () => ({
      update: (view, previous) => {
        if (!previous.doc.eq(view.state.doc)) hooks.onDocChanged();
        reportMenu(view);
      },
    }),
    appendTransaction: (transactions, previous, state) => {
      if (!transactions.some((transaction) => transaction.docChanged)) return null;
      const markers = emptyOnboardingMarkers(state.doc);
      // A text loaded with an empty block is not rewritten by a click.
      if (markers.length === 0 || emptyOnboardingMarkers(previous.doc).length > 0) return null;
      return markers.reduceRight((tr, { from, to }) => {
        const $from = state.doc.resolve(from);
        return $from.parent.childCount === 1
          ? tr.delete($from.before(), $from.after())
          : tr.delete(from, to);
      }, state.tr);
    },
    props: {
      handleKeyDown: (view, event) => {
        if (hooks.onKey(event)) return true;
        // Escape leaves the field like any input, and still reaches the window.
        if (event.key === "Escape") view.dom.blur();
        return false;
      },
      handleDOMEvents: {
        mousedown: taskToggleClick,
        focus: (view) => {
          hooks.onFocusChange(true);
          reportMenu(view);
          return false;
        },
        blur: (view) => {
          hooks.onFocusChange(false);
          reportMenu(view);
          return false;
        },
        click: (view, event) => openLinkClick(view, event, hooks),
        auxclick: (view, event) => openLinkClick(view, event, hooks),
      },
      decorations: (state) => {
        const { doc } = state;
        const first = doc.firstChild;
        if (doc.childCount !== 1 || !first?.isTextblock || first.content.size > 0) {
          return hiddenMarkers(doc);
        }
        return DecorationSet.create(doc, [
          Decoration.node(0, first.nodeSize, {
            class: "markdown-editor-placeholder",
            "data-placeholder": hooks.placeholder(),
          }),
        ]);
      },
    },
  });
}

const ONBOARDING_MARKER = /^<!-- (\/?)onboarding\b.*-->$/;

interface OnboardingMarker {
  readonly from: number;
  readonly to: number;
  readonly closing: boolean;
}

function onboardingMarkers(doc: ProseNode): ReadonlyArray<OnboardingMarker> {
  const markers: Array<OnboardingMarker> = [];
  doc.descendants((node, pos) => {
    const match = node.type.name === "html" ? ONBOARDING_MARKER.exec(node.attrs.value) : null;
    if (match) markers.push({ from: pos, to: pos + node.nodeSize, closing: match[1] === "/" });
  });
  return markers;
}

/** Up.computer finds its onboarding block by these comments, so they stay in the text, out of sight. */
function hiddenMarkers(doc: ProseNode): DecorationSet {
  return DecorationSet.create(
    doc,
    onboardingMarkers(doc).map(({ from, to }) => Decoration.node(from, to, { class: "hidden" })),
  );
}

/**
 * The markers of an onboarding block with only blank space left in it. Nobody sees them, so they
 * must go with its text. A selection past either end of the block deletes one of them itself.
 */
function emptyOnboardingMarkers(doc: ProseNode): ReadonlyArray<OnboardingMarker> {
  const markers = onboardingMarkers(doc);
  const start = markers.find((marker) => !marker.closing);
  if (!start) return markers;
  const end = markers.find((marker) => marker.closing && marker.from >= start.to);
  let blank = true;
  doc.nodesBetween(start.to, end?.from ?? doc.content.size, (node) => {
    if (node.isText ? node.text?.trim() : node.isLeaf && node.type.name !== "hardbreak") {
      blank = false;
    }
  });
  return blank ? (end ? [start, end] : [start]) : [];
}

/**
 * A Milkdown editor over `value` (wande's MilkdownMarkdownEditor): CommonMark
 * and GFM with undo, paste, the block handle and trailing paragraph. `configure`
 * adds what needs the view's owner, like the block handle.
 */
function createMarkdownEditor(
  root: HTMLElement,
  value: string,
  hooks: MarkdownEditorHooks,
  configure: (ctx: Ctx) => void,
) {
  return Editor.make()
    .config((ctx) => {
      ctx.set(rootCtx, root);
      ctx.set(defaultValueCtx, value);
      ctx.update(editorViewOptionsCtx, (options) => ({
        ...options,
        editable: hooks.isEditable,
        attributes: () => ({
          class: "chat-markdown markdown-editor-content",
          role: "textbox",
          "aria-multiline": "true",
          "aria-label": hooks.ariaLabel(),
        }),
      }));
      ctx.update(prosePluginsCtx, (plugins) => [...plugins, editorPlugin(hooks)]);
      configureMarkdownFormat(ctx);
      configure(ctx);
    })
    .use(markdownPresets)
    .use(history)
    .use(clipboard)
    .use(trailing)
    .use(block);
}

// Stored texts have no final newline; remark-stringify always adds one.
const withoutFinalNewline = (markdown: string) => markdown.replace(/\n$/, "");

function currentDoc(editor: Editor): ProseNode {
  return editor.action((ctx) => ctx.get(editorViewCtx).state.doc);
}

function serializeDoc(editor: Editor, doc: ProseNode): string {
  return editor.action((ctx) => withoutFinalNewline(ctx.get(serializerCtx)(doc)));
}

function serializeMarkdown(editor: Editor): string {
  return serializeDoc(editor, currentDoc(editor));
}

/**
 * Shows `value` as a fresh document: no undo back into the old text. Returns
 * the immutable parsed doc so normalization can wait until the first edit.
 */
function replaceMarkdown(editor: Editor, value: string): ProseNode {
  return editor.action((ctx) => {
    const view = ctx.get(editorViewCtx);
    const doc = ctx.get(parserCtx)(value);
    view.updateState(
      EditorState.create({ schema: view.state.schema, doc, plugins: view.state.plugins }),
    );
    return doc;
  });
}

function focusEditor(editor: Editor) {
  editor.action((ctx) => ctx.get(editorViewCtx).focus());
}

/** Rechecks `editable`, the label and the placeholder after the owner's props changed. */
export function refreshView(editor: Editor) {
  editor.action((ctx) => ctx.get(editorViewCtx).setProps({}));
}

export type SlashCommandId =
  | "text"
  | "h1"
  | "h2"
  | "h3"
  | "bullet"
  | "ordered"
  | "task"
  | "quote"
  | "divider"
  | "table"
  | "code";

function runSlashCommand(ctx: Ctx, id: SlashCommandId) {
  const commands = ctx.get(commandsCtx);
  const nodes = ctx.get(editorViewCtx).state.schema.nodes;
  switch (id) {
    case "text":
      return commands.call(turnIntoTextCommand.key);
    case "h1":
    case "h2":
    case "h3":
      return commands.call(wrapInHeadingCommand.key, Number(id.slice(1)));
    case "bullet":
      return commands.call(wrapInBlockTypeCommand.key, { nodeType: nodes.bullet_list });
    case "ordered":
      return commands.call(wrapInBlockTypeCommand.key, { nodeType: nodes.ordered_list });
    case "task":
      return commands.call(wrapInBlockTypeCommand.key, {
        nodeType: nodes.list_item,
        attrs: { checked: false },
      });
    case "quote":
      return commands.call(wrapInBlockquoteCommand.key);
    case "divider":
      return commands.call(addBlockTypeCommand.key, { nodeType: nodes.hr });
    case "table":
      return commands.call(insertTableCommand.key, { row: 3, col: 3 });
    case "code":
      return commands.call(createCodeBlockCommand.key);
  }
}

/**
 * Runs a `/` menu command: drops the typed `/query`, or for the block handle's
 * "+" first adds an empty paragraph below the block, then turns the cursor's
 * block into the chosen one.
 */
export function applySlashCommand(
  editor: Editor,
  menu: SlashMenuState,
  id: SlashCommandId,
  insertBelow: boolean,
) {
  editor.action((ctx) => {
    const view = ctx.get(editorViewCtx);
    const { state } = view;
    if (insertBelow) {
      const pos = Math.min(Math.max(0, menu.from), state.doc.content.size);
      const tr = state.tr.insert(pos, state.schema.nodes.paragraph!.create());
      view.dispatch(tr.setSelection(TextSelection.near(tr.doc.resolve(pos + 1))));
    } else {
      view.dispatch(state.tr.delete(menu.from, menu.to));
    }
    runSlashCommand(ctx, id);
    view.focus();
  });
}

export interface MarkdownSessionHooks extends Omit<
  MarkdownEditorHooks,
  "onDocChanged" | "onFocusChange"
> {
  /** The owner's current text. */
  readonly value: () => string;
  readonly onChange: (value: string) => void;
  /** The person changed the document (not an outside value). */
  readonly onEdit: () => void;
  readonly onBlur: () => void;
}

/**
 * One editor kept in step with its owner's value. `onChange` reports edits
 * only; an edit that returns the text to how it loaded reports the original
 * value, not Milkdown's reformatting of it, so opening, clicking or undoing
 * never rewrites a description. A new outside value (an agent's update) shows
 * at once while the field is not focused. While it is focused the person's
 * text wins: an edited field reports its text again on blur, an unedited one
 * takes the new value then. To discard edits on purpose, remount the editor.
 */
export class MarkdownEditorSession {
  readonly editor: Editor;
  readonly ready: Promise<void>;
  readonly #hooks: MarkdownSessionHooks;
  // `raw` is the value the editor loaded, `normalized` how Milkdown writes it
  // (computed lazily on first edit from the immutable `initialDoc`), `reported`
  // the value the owner has from or gave to the editor.
  #raw: string;
  #initialDoc: ProseNode | null = null;
  #normalized: string | null = null;
  #reported: string;
  #ready = false;
  #applying = false;
  #focused = false;
  #destroyed = false;

  constructor(
    root: HTMLElement,
    hooks: MarkdownSessionHooks,
    configure: (ctx: Ctx) => void,
    autoFocus = false,
  ) {
    this.#hooks = hooks;
    this.#raw = hooks.value();
    this.#reported = this.#raw;
    this.editor = createMarkdownEditor(
      root,
      this.#raw,
      {
        ...hooks,
        onDocChanged: () => {
          if (this.#applying) return;
          hooks.onEdit();
          this.#report();
        },
        onFocusChange: (focused) => {
          this.#focused = focused;
          if (focused) return;
          // Text the person edited stays over a value that arrived meanwhile.
          if (this.#reported !== this.#raw && this.#hooks.value() !== this.#reported)
            hooks.onChange(this.#reported);
          else this.valueChanged();
          hooks.onBlur();
        },
      },
      configure,
    );
    this.ready = this.editor.create().then(() => {
      if (this.#destroyed) return;
      this.#ready = true;
      this.#initialDoc = currentDoc(this.editor);
      this.#normalized = null;
      // The owner's value may have changed while Milkdown loaded.
      this.valueChanged();
      if (autoFocus) focusEditor(this.editor);
    });
  }

  /** Call when the owner's value may have changed. */
  valueChanged() {
    const value = this.#hooks.value();
    if (!this.#ready || this.#focused || value === this.#reported) return;
    this.#applying = true;
    try {
      this.#initialDoc = replaceMarkdown(this.editor, value);
      this.#normalized = null;
    } finally {
      this.#applying = false;
    }
    this.#raw = value;
    this.#reported = value;
  }

  /**
   * A press beside the text puts the cursor at the nearest place on that line, one below the text at
   * its end, and a drag from there selects. False when the text cannot take it.
   */
  pressBeside(press: MouseEvent): boolean {
    if (!this.#ready) return false;
    const view = this.editor.action((ctx) => ctx.get(editorViewCtx));
    if (!view.editable) return false;
    const positionAt = ({ clientX, clientY }: MouseEvent) => {
      const { left, right, top, bottom } = view.dom.getBoundingClientRect();
      const end = view.state.doc.content.size;
      if (clientY >= bottom) return end;
      const near = (value: number, from: number, to: number) =>
        Math.min(Math.max(value, from + 1), to - 1);
      return (
        view.posAtCoords({ left: near(clientX, left, right), top: near(clientY, top, bottom) })
          ?.pos ?? end
      );
    };
    const select = (from: number, to: number) => {
      const { doc, tr } = view.state;
      const size = doc.content.size;
      const [anchor, head] = [doc.resolve(Math.min(from, size)), doc.resolve(Math.min(to, size))];
      view.dispatch(tr.setSelection(TextSelection.between(anchor, head)));
    };
    const { anchor } = view.state.selection;
    const start = press.shiftKey ? anchor : positionAt(press);
    select(start, positionAt(press));
    view.focus();
    const page = view.dom.ownerDocument;
    const drag = new AbortController();
    const follow = (move: MouseEvent) => {
      if (view.isDestroyed || (move.buttons & 1) === 0) drag.abort();
      else select(start, positionAt(move));
    };
    page.addEventListener("mousemove", follow, { signal: drag.signal });
    page.addEventListener("mouseup", () => drag.abort(), { signal: drag.signal });
    return true;
  }

  destroy() {
    this.#destroyed = true;
    this.#ready = false;
    this.#initialDoc = null;
    this.#normalized = null;
    void this.ready.then(() => this.editor.destroy()).catch(() => undefined);
  }

  #report() {
    if (!this.#ready || this.#initialDoc === null) return;
    const normalized = (this.#normalized ??= serializeDoc(this.editor, this.#initialDoc));
    const markdown = serializeMarkdown(this.editor);
    // Only trailing whitespace differs when the editor adds an empty last paragraph.
    const next = markdown.trimEnd() === normalized.trimEnd() ? this.#raw : markdown;
    if (next === this.#reported) return;
    this.#reported = next;
    this.#hooks.onChange(next);
  }
}

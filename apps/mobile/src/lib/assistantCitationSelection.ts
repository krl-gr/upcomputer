import { diffArrays } from "diff";
import { type M, mSource } from "gt-react-native";
import type { RenderedTextChangeEvent } from "react-native-enriched-markdown";
import { markdownMathRanges } from "@t3tools/shared/markdownMath";
import { createAssistantTextSelector } from "@t3tools/shared/assistantCitations";
import {
  splitCodexArtifactTemplateMarkdown,
  renderCodexInlineDirectivesAsMarkdown,
} from "@t3tools/shared/codexMarkdownDirectives";
import { splitMarkdownDetails } from "./markdownDetails";
import {
  markdownReferenceDefinitions,
  parseMarkdownDocument,
  withReferenceDefinitions,
  type MarkdownNode,
} from "./markdownDocument";

function renderedText(
  node: MarkdownNode,
  restoreMath: (value: string) => string,
  /** Rewrites a block the view draws apart from its prose, where text cannot be selected to cite. */
  hide?: (text: string) => string,
): string {
  if (
    node.type === "definition" ||
    node.type === "image" ||
    node.type === "imageReference" ||
    node.type === "html" ||
    (node.type === "code" && node.lang?.toLowerCase() === "mermaid")
  )
    return "";
  if ("value" in node) return restoreMath(node.value);
  if ("children" in node) {
    const inline =
      node.type === "paragraph" ||
      node.type === "heading" ||
      node.type === "link" ||
      node.type === "linkReference" ||
      node.type === "emphasis" ||
      node.type === "strong" ||
      node.type === "delete" ||
      node.type === "tableCell";
    // In a list, code and tables are part of the prose.
    const apart = node.type === "root" || node.type === "blockquote" ? hide : undefined;
    return node.children
      .map((child) => {
        const text = renderedText(child, restoreMath, apart);
        return apart && (child.type === "code" || child.type === "table") ? apart(text) : text;
      })
      .filter((text) => text.length > 0)
      .join(inline ? "" : "\n");
  }
  return node.type === "break" ? "\n" : "";
}

/** `hide` rewrites the text a selection cannot be in: code and tables drawn apart, and drawn math. */
function citationText(
  markdown: string,
  hide?: (text: string) => string,
  mathDrawn?: boolean,
): string {
  const formulas = markdownMathRanges(markdown);
  let marker = "\ue000t3math";
  while (markdown.includes(marker)) marker += "_";
  const tokens = formulas.map((_, index) => `${marker}${index}\ue001`);
  let cursor = 0;
  let prose = "";
  for (const [index, formula] of formulas.entries()) {
    // A math fence stays a fence around its token: like other code, it can be selected in a list.
    prose +=
      markdown.slice(cursor, formula.start) +
      (isFence(formula)
        ? formula.source.replace(
            /\n(?:[^]*\n)?([ \t>]*)(?=(?:`+|~+)\s*$)/,
            `\n$1${tokens[index]}\n$1`,
          )
        : tokens[index]);
    cursor = formula.end;
  }
  prose += markdown.slice(cursor);
  return renderedText(
    parseMarkdownDocument(prose),
    (value) =>
      value.replace(new RegExp(`${marker}(\\d+)\ue001`, "g"), (_, index: string) => {
        const formula = formulas[Number(index)]!;
        const tex = formula.tex.trim();
        const text = formula.display ? `\\[\n${tex}\n\\]` : `\\(${tex}\\)`;
        return hide && mathDrawn && !isFence(formula) ? hide(text) : text;
      }),
    hide,
  );
}

const isFence = (formula: { source: string }) => /^[ \t]*[`~]/.test(formula.source);

function citationSegments(
  markdown: string,
  path = "",
  definitions = markdownReferenceDefinitions(markdown),
  m: M,
  hide?: (text: string) => string,
  mathDrawn?: boolean,
): Array<{ path: string; text: string }> {
  return splitMarkdownDetails(markdown, m).flatMap((block, index) => {
    if (block.kind === "details")
      return citationSegments(block.body, `${path}${index}/`, definitions, m, hide, mathDrawn);
    return splitCodexArtifactTemplateMarkdown(block.markdown).flatMap((segment, segmentIndex) =>
      segment.kind === "markdown"
        ? [
            {
              path: `${path}${index}:${segmentIndex}`,
              text: citationText(
                renderCodexInlineDirectivesAsMarkdown(
                  withReferenceDefinitions(segment.markdown, definitions),
                ),
                hide,
                mathDrawn,
              ),
            },
          ]
        : [],
    );
  });
}

function occurrences(text: string, quote: string): number[] {
  const result: number[] = [];
  for (let index = text.indexOf(quote); index !== -1; index = text.indexOf(quote, index + 1))
    result.push(index);
  return result;
}

/** Where the text view reports a selection: offsets within one of the blocks of what it shows. */
export interface ShownTextSelection {
  readonly shown: RenderedTextChangeEvent;
  readonly start: number;
  readonly end: number;
  /** Whether the view draws formulas; if not, it shows their source, which can be selected. */
  readonly mathDrawn: boolean;
}

const normalize = (value: string) => value.replace(/\s+/g, " ");
/** Stands in for hidden text: matches no quote, is one word, and is as long once normalized. */
const hideText = (text: string) =>
  text.replace(/\S(?:[^]*\S)?/, (hidden) => "\0".repeat(normalize(hidden).length));
const words = (value: string) => value.match(/\0+|[\p{L}\p{M}\p{N}_]+|[^\p{L}\p{M}\p{N}_]/gu) ?? [];
/** Past this many changed words the shown text is too different to place a selection in time. */
const MAX_SHOWN_CHANGES = 2_000;

/**
 * The parts of `source` (normalized, with hidden text) the selection can be in. The view shows
 * some of it differently, so each part runs between the nearest words both texts have. Usually
 * one; more when several blocks show `text` at the reported offsets, none when it cannot be told.
 */
function selectedParts(source: string, text: string, { shown, start, end }: ShownTextSelection) {
  // iOS reports a link pill's label as selected but shows the pill as one object character.
  const isSelected = (slice: string) =>
    slice === text ||
    (slice.includes("\ufffc") &&
      text.startsWith(slice.slice(0, slice.indexOf("\ufffc"))) &&
      text.endsWith(slice.slice(slice.lastIndexOf("\ufffc") + 1)));
  // Cite is only on offer in prose; code and tables are left out here as they are in `source`.
  let prose = "";
  const starts: number[] = [];
  for (const block of shown.blocks) {
    if (block.kind !== "text") continue;
    const blockText = shown.text.slice(block.start, block.end);
    if (end <= blockText.length && isSelected(blockText.slice(start, end)))
      starts.push(prose.length);
    prose += `${blockText}\n`;
  }
  if (starts.length === 0) return [];
  const view = normalize(prose);
  const changes = diffArrays(words(view), words(source), { maxEditLength: MAX_SHOWN_CHANGES });
  if (!changes) return [];
  return starts.map((blockStart) => {
    const before = normalize(prose.slice(0, blockStart + start)).trimEnd().length;
    const after = view.length - normalize(prose.slice(blockStart + end)).trimStart().length;
    const part = { start: 0, end: source.length };
    let viewAt = 0;
    let sourceAt = 0;
    for (const change of changes) {
      const length = change.value.join("").length;
      if (!change.added && !change.removed) {
        if (viewAt < before) part.start = sourceAt + Math.min(length, before - viewAt);
        if (viewAt + length > after) {
          part.end = sourceAt + Math.max(0, after - viewAt);
          break;
        }
      }
      if (!change.added) viewAt += length;
      if (!change.removed) sourceAt += length;
    }
    return part;
  });
}

export function collectMobileAssistantTextSelectors(
  markdown: string,
  /** The block the text was selected in; null where the whole markdown is one block. */
  path: string | null,
  text: string,
  m: M = mSource,
  /** Narrows the places to the one selected; without it every place `text` is in is returned. */
  selection?: ShownTextSelection,
) {
  if (!text.trim()) return [];
  const quote = normalize(text);
  const segments = citationSegments(markdown, undefined, undefined, m).filter(
    (segment) => segment.text.trim().length > 0,
  );
  const whole = { text: segments.map((entry) => entry.text).join("\n") };
  const segmentIndex =
    path === null ? segments.length - 1 : segments.findIndex((segment) => segment.path === path);
  const segment = path === null ? whole : segments[segmentIndex];
  if (!segment) return [];
  const fullText = normalize(whole.text);
  const throughSegment = segments
    .slice(0, segmentIndex + 1)
    .map((entry) => entry.text)
    .join("\n");
  const offset = normalize(throughSegment).length - normalize(segment.text).length;
  const matches = occurrences(fullText, quote);
  let localMatches = occurrences(normalize(segment.text), quote);
  if (selection && localMatches.length > 1) {
    const prose = citationSegments(
      markdown,
      undefined,
      undefined,
      m,
      hideText,
      selection.mathDrawn,
    ).filter((entry) => entry.text.trim().length > 0 && (path === null || entry.path === path));
    const source = normalize(prose.map((entry) => entry.text).join("\n"));
    const parts = selectedParts(source, text, selection);
    const selected = occurrences(source, quote).filter((start) =>
      parts.some((part) => start >= part.start && start + quote.length <= part.end),
    );
    if (selected.length > 0) localMatches = selected;
  }
  if (localMatches.length > 20) return [];
  return localMatches.flatMap((localStart) => {
    const start = offset + localStart;
    const index = matches.indexOf(start);
    if (index === -1) return [];
    const selector = createAssistantTextSelector(fullText, start, start + quote.length);
    return selector ? [{ selector: { ...selector, text }, index, count: matches.length }] : [];
  });
}

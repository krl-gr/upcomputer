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

function renderedText(node: MarkdownNode, restoreMath: (value: string) => string): string {
  if (
    node.type === "definition" ||
    node.type === "image" ||
    node.type === "imageReference" ||
    node.type === "html" ||
    (node.type === "code" && node.lang === "mermaid")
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
    return node.children
      .map((child) => renderedText(child, restoreMath))
      .filter((text) => text.length > 0)
      .join(inline ? "" : "\n");
  }
  return node.type === "break" ? "\n" : "";
}

function citationText(markdown: string): string {
  const formulas = markdownMathRanges(markdown);
  let marker = "\ue000t3math";
  while (markdown.includes(marker)) marker += "_";
  const tokens = formulas.map((_, index) => `${marker}${index}\ue001`);
  let cursor = 0;
  let prose = "";
  for (const [index, formula] of formulas.entries()) {
    prose += markdown.slice(cursor, formula.start) + tokens[index];
    cursor = formula.end;
  }
  prose += markdown.slice(cursor);
  return renderedText(parseMarkdownDocument(prose), (value) =>
    value.replace(new RegExp(`${marker}(\\d+)\ue001`, "g"), (_, index: string) => {
      const formula = formulas[Number(index)]!;
      const tex = formula.tex.trim();
      return formula.display ? `\\[\n${tex}\n\\]` : `\\(${tex}\\)`;
    }),
  );
}

function citationSegments(
  markdown: string,
  path = "",
  definitions = markdownReferenceDefinitions(markdown),
  m: M,
): Array<{ path: string; text: string }> {
  return splitMarkdownDetails(markdown, m).flatMap((block, index) => {
    if (block.kind === "details")
      return citationSegments(block.body, `${path}${index}/`, definitions, m);
    return splitCodexArtifactTemplateMarkdown(block.markdown).flatMap((segment, segmentIndex) =>
      segment.kind === "markdown"
        ? [
            {
              path: `${path}${index}:${segmentIndex}`,
              text: citationText(
                renderCodexInlineDirectivesAsMarkdown(
                  withReferenceDefinitions(segment.markdown, definitions),
                ),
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
}

const normalize = (value: string) => value.replace(/\s+/g, " ");
const words = (value: string) => value.match(/[\p{L}\p{M}\p{N}_]+|[^\p{L}\p{M}\p{N}_]/gu) ?? [];
/** Past this many changed words the shown text is too different to place a selection in time. */
const MAX_SHOWN_CHANGES = 2_000;

/**
 * The parts of `source` (normalized) the selection can be in. The view shows formulas, link pills
 * and some code differently, so each part runs between the nearest words both texts have. Usually
 * one; more when several blocks show `text` at the reported offsets, none when it cannot be told.
 */
function selectedParts(source: string, text: string, { shown, start, end }: ShownTextSelection) {
  // iOS reports a link pill's label as selected but shows the pill as one object character.
  const isSelected = (slice: string) =>
    slice === text ||
    (slice.includes("\ufffc") &&
      text.startsWith(slice.slice(0, slice.indexOf("\ufffc"))) &&
      text.endsWith(slice.slice(slice.lastIndexOf("\ufffc") + 1)));
  const blocks = shown.blocks.filter(
    (block) =>
      block.start + end <= block.end &&
      isSelected(shown.text.slice(block.start + start, block.start + end)),
  );
  if (blocks.length === 0) return [];
  const view = normalize(shown.text);
  const changes = diffArrays(words(view), words(source), { maxEditLength: MAX_SHOWN_CHANGES });
  if (!changes) return [];
  return blocks.map((block) => {
    const before = normalize(shown.text.slice(0, block.start + start)).trimEnd().length;
    const after = view.length - normalize(shown.text.slice(block.start + end)).trimStart().length;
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
  const source = normalize(segment.text);
  const everyMatch = occurrences(source, quote);
  const parts = selection && everyMatch.length > 1 ? selectedParts(source, text, selection) : [];
  const selected = everyMatch.filter((start) =>
    parts.some((part) => start >= part.start && start + quote.length <= part.end),
  );
  const localMatches = selected.length > 0 ? selected : everyMatch;
  if (localMatches.length > 20) return [];
  return localMatches.flatMap((localStart) => {
    const start = offset + localStart;
    const index = matches.indexOf(start);
    if (index === -1) return [];
    const selector = createAssistantTextSelector(fullText, start, start + quote.length);
    return selector ? [{ selector: { ...selector, text }, index, count: matches.length }] : [];
  });
}

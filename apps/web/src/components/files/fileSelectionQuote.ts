/** A selection in a file: one-based, inclusive lines and the text the user selected. */
export interface FileQuote {
  readonly startLine: number;
  readonly endLine: number;
  readonly text: string;
}

/** Lines break where the renderer breaks them: at `\n`, `\r\n`, and a lone `\r`. */
function lineStarts(text: string) {
  const starts = [0];
  for (const match of text.matchAll(/\r\n|\r|\n/g)) starts.push(match.index + match[0].length);
  return starts;
}

function lineIndexAt(starts: readonly number[], offset: number) {
  let low = 0;
  let high = starts.length - 1;
  while (low < high) {
    const middle = (low + high + 1) >> 1;
    if (starts[middle]! <= offset) low = middle;
    else high = middle - 1;
  }
  return low;
}

const isLineBreak = (char: string | undefined) => char === "\n" || char === "\r";

/**
 * The quote for the text between two offsets. Line breaks at either end belong to no line, so a
 * drag that ends at the start of the next row, or a triple click, cites only the rows it covers.
 */
export function quoteFromOffsets(text: string, start: number, end: number): FileQuote | null {
  let from = Math.max(0, Math.min(start, end, text.length));
  let to = Math.min(text.length, Math.max(start, end, 0));
  while (from < to && isLineBreak(text[from])) from += 1;
  while (to > from && isLineBreak(text[to - 1])) to -= 1;
  const quote = text.slice(from, to);
  if (!quote.trim()) return null;
  const starts = lineStarts(text);
  return {
    startLine: lineIndexAt(starts, from) + 1,
    endLine: lineIndexAt(starts, to - 1) + 1,
    text: quote,
  };
}

/** The offset of a zero-based line and character, clamped to that line. */
export function offsetOfPosition(text: string, line: number, character: number): number {
  const starts = lineStarts(text);
  const index = Math.max(0, Math.min(line, starts.length - 1));
  const lineStart = starts[index]!;
  const next = starts[index + 1];
  const lineEnd =
    next === undefined ? text.length : text.startsWith("\r\n", next - 2) ? next - 2 : next - 1;
  return Math.min(lineStart + Math.max(0, character), lineEnd);
}

/** Whether any editor selection holds more than line breaks and spaces, so it has something to quote. */
export function hasQuotableEditorSelection(
  text: string,
  selections: ReadonlyArray<{
    readonly start: { readonly line: number; readonly character: number };
    readonly end: { readonly line: number; readonly character: number };
  }>,
): boolean {
  return selections.some(
    (selection) =>
      quoteFromOffsets(
        text,
        offsetOfPosition(text, selection.start.line, selection.start.character),
        offsetOfPosition(text, selection.end.line, selection.end.character),
      ) !== null,
  );
}

// A soft-wrapped source paragraph renders as one line, so a long probe can span a source line break.
const PROBE_LENGTHS = [32, 16, 8];

/**
 * The one line from `from` on that holds the start (or end) of `text`, trying shorter probes when
 * a longer one is found nowhere. Null when no probe is found or one is found on several lines.
 */
function uniqueLineHolding(
  lines: readonly string[],
  text: string,
  edge: "start" | "end",
  from: number,
) {
  for (const length of PROBE_LENGTHS) {
    const probe = edge === "start" ? text.slice(0, length) : text.slice(-length);
    let found: number | null = null;
    for (let index = from; index < lines.length; index += 1) {
      if (!lines[index]!.includes(probe)) continue;
      if (found !== null) return null;
      found = index;
    }
    if (found !== null) return found;
  }
  return null;
}

/**
 * Source lines for text selected in rendered Markdown. `regionStart`/`regionEnd` bound the source
 * the selection was rendered from. Where the selection's first and last lines each appear on
 * exactly one source line of that region, the quote names those lines; otherwise, as when inline
 * markup splits the text, it names the whole region, which is still where the text came from.
 */
export function quoteFromRenderedMarkdown(
  source: string,
  regionStart: number,
  regionEnd: number,
  selected: string,
): FileQuote | null {
  const quoted = selected.replace(/^[\r\n]+|[\r\n]+$/g, "");
  if (!quoted.trim()) return null;
  const region = quoteFromOffsets(source, regionStart, regionEnd);
  if (region === null) return null;
  const selectedLines = quoted
    .split(/\r\n|\r|\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const sourceLines = source.split(/\r\n|\r|\n/).slice(region.startLine - 1, region.endLine);
  const startIndex = uniqueLineHolding(sourceLines, selectedLines[0]!, "start", 0);
  const endIndex =
    startIndex === null
      ? null
      : uniqueLineHolding(sourceLines, selectedLines.at(-1)!, "end", startIndex);
  if (startIndex === null || endIndex === null) return { ...region, text: quoted };
  return {
    startLine: region.startLine + startIndex,
    endLine: region.startLine + endIndex,
    text: quoted,
  };
}

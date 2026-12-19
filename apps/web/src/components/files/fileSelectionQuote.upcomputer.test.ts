import { describe, expect, it } from "vite-plus/test";

import {
  hasQuotableEditorSelection,
  offsetOfPosition,
  quoteFromOffsets,
  quoteFromRenderedMarkdown,
} from "./fileSelectionQuote";

const code = ["const a = 1;", "function run() {", "  return a;", "}", ""].join("\n");
const at = (text: string, needle: string) => text.indexOf(needle);

describe("quoteFromOffsets", () => {
  it("names the line of a selection inside one line", () => {
    const start = at(code, "run");
    expect(quoteFromOffsets(code, start, start + 3)).toEqual({
      startLine: 2,
      endLine: 2,
      text: "run",
    });
  });

  it("names every line a partial selection touches", () => {
    const start = at(code, "a = 1");
    const end = at(code, "return") + "return".length;
    expect(quoteFromOffsets(code, start, end)).toEqual({
      startLine: 1,
      endLine: 3,
      text: "a = 1;\nfunction run() {\n  return",
    });
  });

  it("accepts the ends in either order", () => {
    expect(quoteFromOffsets(code, at(code, "}"), at(code, "return"))).toEqual(
      quoteFromOffsets(code, at(code, "return"), at(code, "}")),
    );
  });

  it("leaves out the next line when a drag ends at its start", () => {
    const start = at(code, "function");
    expect(quoteFromOffsets(code, start, at(code, "  return"))).toEqual({
      startLine: 2,
      endLine: 2,
      text: "function run() {",
    });
  });

  it("leaves out a line break the selection starts on", () => {
    const start = at(code, "{") + 1;
    expect(quoteFromOffsets(code, start, at(code, ";\n}"))).toEqual({
      startLine: 3,
      endLine: 3,
      text: "  return a",
    });
  });

  it("counts CRLF and lone CR line breaks as the renderer does", () => {
    const text = "one\r\ntwo\rthree\n";
    expect(quoteFromOffsets(text, at(text, "two"), at(text, "three") + 5)).toEqual({
      startLine: 2,
      endLine: 3,
      text: "two\rthree",
    });
  });

  it("cites nothing for whitespace or an empty range", () => {
    expect(quoteFromOffsets(code, 5, 5)).toBeNull();
    expect(quoteFromOffsets("a\n\n  \nb", 2, 6)).toBeNull();
  });

  it("clamps offsets past the text", () => {
    expect(quoteFromOffsets(code, at(code, "}"), code.length + 50)).toEqual({
      startLine: 4,
      endLine: 4,
      text: "}",
    });
  });
});

describe("offsetOfPosition", () => {
  it("maps a zero-based line and character to an offset", () => {
    expect(offsetOfPosition(code, 2, 2)).toBe(at(code, "return"));
  });

  it("clamps the character to its line and the line to the text", () => {
    expect(offsetOfPosition(code, 0, 99)).toBe("const a = 1;".length);
    expect(offsetOfPosition("a\r\nb", 0, 9)).toBe(1);
    expect(offsetOfPosition(code, 99, 0)).toBe(code.length);
  });
});

describe("quoteFromRenderedMarkdown", () => {
  const markdown = [
    "# Plan",
    "",
    "Install the **app** first, then sign in",
    "with your account.",
    "",
    "- Open settings",
    "- Pick a theme",
    "",
  ].join("\n");

  it("names the source lines of text rendered from plain lines", () => {
    expect(
      quoteFromRenderedMarkdown(markdown, 0, markdown.length, "Open settings\nPick a theme"),
    ).toEqual({ startLine: 6, endLine: 7, text: "Open settings\nPick a theme" });
  });

  it("follows a paragraph that wraps across source lines", () => {
    expect(
      quoteFromRenderedMarkdown(markdown, 0, markdown.length, "then sign in with your account"),
    ).toEqual({ startLine: 3, endLine: 4, text: "then sign in with your account" });
  });

  it("names the whole region when inline markup hides the text", () => {
    expect(quoteFromRenderedMarkdown(markdown, 0, markdown.length, "the app first")).toEqual({
      startLine: 1,
      endLine: 7,
      text: "the app first",
    });
  });

  it("names the whole region when the text appears on several lines", () => {
    const region = at(markdown, "- Open");
    expect(quoteFromRenderedMarkdown(markdown, region, markdown.length, "e")).toEqual({
      startLine: 6,
      endLine: 7,
      text: "e",
    });
  });

  it("cites nothing for a blank selection", () => {
    expect(quoteFromRenderedMarkdown(markdown, 0, markdown.length, "\n \n")).toBeNull();
  });
});

describe("hasQuotableEditorSelection", () => {
  const span = (
    startLine: number,
    startCharacter: number,
    endLine: number,
    endCharacter: number,
  ) => ({
    start: { line: startLine, character: startCharacter },
    end: { line: endLine, character: endCharacter },
  });

  // The app check showed Quote / Comment for a selection holding only the break after line 1.
  it("has nothing to quote in a line break or spaces alone", () => {
    expect(hasQuotableEditorSelection(code, [span(0, "const a = 1;".length, 1, 0)])).toBe(false);
    expect(hasQuotableEditorSelection(code, [span(2, 0, 2, 2)])).toBe(false);
    expect(hasQuotableEditorSelection(code, [])).toBe(false);
  });

  it("quotes any selection with text, in either direction", () => {
    expect(hasQuotableEditorSelection(code, [span(0, "const a = 1;".length, 1, 3)])).toBe(true);
    expect(hasQuotableEditorSelection(code, [span(1, 3, 0, 0)])).toBe(true);
    expect(
      hasQuotableEditorSelection(code, [span(0, "const a = 1;".length, 1, 0), span(2, 2, 2, 8)]),
    ).toBe(true);
  });
});

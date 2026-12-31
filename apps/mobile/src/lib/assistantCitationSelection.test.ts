import { expect, it } from "vite-plus/test";
import type { RenderedTextChangeEvent } from "react-native-enriched-markdown";
import { collectMobileAssistantTextSelectors } from "./assistantCitationSelection";
import {
  findAssistantCitationText,
  serializeAssistantCitation,
  expandAssistantCitationsForProvider,
} from "@t3tools/shared/assistantCitations";
import { EnvironmentId, ThreadId, MessageId } from "@t3tools/contracts/baseSchemas";

it("offers distinct source choices within a block and maps recursive folds without merging occurrences", () => {
  const paragraph = `${"x".repeat(40)}**quote**${"x".repeat(40)}`;
  const markdown = `${paragraph}\n\n<details><summary>Outer</summary>\n\n<details><summary>Inner</summary>\n\n${paragraph}\n\n</details>\n\n</details>`;
  const [first] = collectMobileAssistantTextSelectors(markdown, "0:0", "quote");
  const [second] = collectMobileAssistantTextSelectors(markdown, "1/1/0:0", "quote");
  expect([first?.index, first?.count, second?.index, second?.count]).toEqual([0, 2, 1, 2]);
  const rendered = `${"x".repeat(40)}quote${"x".repeat(40)} ${"x".repeat(40)}quote${"x".repeat(40)}`;
  expect(second?.selector.start).toBe(rendered.lastIndexOf("quote"));
  // Identical context on both sides stays ambiguous rather than guessing.
  expect(findAssistantCitationText(rendered, second!.selector)).toBeNull();
  // A task's output is one block, folds and all.
  const whole = collectMobileAssistantTextSelectors(markdown, null, "quote");
  expect(whole.map(({ selector }) => selector)).toEqual([first!.selector, second!.selector]);
  const markers = [first!, second!].map(({ selector }) =>
    serializeAssistantCitation({
      version: 1,
      environmentId: EnvironmentId.make("env"),
      threadId: ThreadId.make("thread"),
      messageId: MessageId.make("assistant"),
      ...selector,
    }),
  );
  expect(markers[0]).not.toBe(markers[1]);
  expect(expandAssistantCitationsForProvider(markers.join(" "))).toContain(
    '"id": "assistant-quote-2"',
  );
  const [reference] = collectMobileAssistantTextSelectors(
    "before [label][id] after\n\n<details><summary>More</summary>\n\n[id]: https://example.com\n\n</details>",
    "0:0",
    "before label after",
  );
  expect(reference?.selector.text).toBe("before label after");
  const sameBlock = collectMobileAssistantTextSelectors(
    "first **quote** then **quote** last",
    "0:0",
    "quote",
  );
  expect(sameBlock[1]?.selector.start).toBe(17);
  expect(sameBlock[1]?.selector.prefix).toBe("first quote then ");
  const [leadingSpace] = collectMobileAssistantTextSelectors(
    "x\n\n<details><summary>More</summary>\n\n` quote`\n\n</details>",
    "1/0:0",
    "quote",
  );
  expect(leadingSpace?.selector.start).toBe(2);
  expect(leadingSpace?.count).toBe(1);
  const codeChoices = collectMobileAssistantTextSelectors(
    "quote\n\n```text\nquote\n```\n\nquote",
    "0:0",
    "quote",
  );
  expect(codeChoices.map((choice) => [choice.index, choice.count])).toEqual([
    [0, 3],
    [1, 3],
    [2, 3],
  ]);
  for (const { source, path } of [
    { source: "![before](image.png)\n\nquote quote\n\n![after](image.png)", path: "0:0" },
    {
      source: 'quote\n\n```mermaid\nflowchart TD\nA["quote"]\n```\n\nquote',
      path: "0:0",
    },
    {
      source:
        "![before](image.png)\n\n<details><summary>More</summary>\n\nquote quote\n\n</details>\n\n![after](image.png)",
      path: "1/0:0",
    },
  ]) {
    const selectors = collectMobileAssistantTextSelectors(source, path, "quote");
    expect(selectors).toHaveLength(2);
    for (const [index, { selector }] of selectors.entries()) {
      expect(findAssistantCitationText("quote quote", selector)).toEqual({
        start: index * 6,
        end: index * 6 + 5,
      });
    }
  }
});

/** The place found for occurrence `nth` of `text` in what the view shows, block by block. */
function placesSelected(
  markdown: string,
  shownBlocks: ReadonlyArray<string | { kind: "code" | "table"; text: string }>,
  text: string,
  nth: number,
  {
    path = "0:0",
    selected = text,
    mathDrawn = true,
  }: { path?: string | null; selected?: string; mathDrawn?: boolean } = {},
) {
  const blocks: RenderedTextChangeEvent["blocks"] = [];
  let shown = "";
  for (const block of shownBlocks) {
    const { kind, text: blockText } =
      typeof block === "string" ? { kind: "text" as const, text: block } : block;
    if (blocks.length > 0) shown += "\n";
    blocks.push({ start: shown.length, end: shown.length + blockText.length, kind });
    shown += blockText;
  }
  let at = shown.indexOf(text);
  for (let index = 0; index < nth; index++) at = shown.indexOf(text, at + 1);
  const block = blocks.find((entry) => entry.start <= at && at < entry.end)!;
  return collectMobileAssistantTextSelectors(markdown, path, selected, undefined, {
    shown: { text: shown, blocks },
    start: at - block.start,
    end: at - block.start + text.length,
    mathDrawn,
  }).map((place) => place.index);
}

it("returns only the selected occurrence when the view reports where the selection is", () => {
  const list = "Pick one:\n\n- **D1 A** first\n- D1 B\n\nI would take D1 A  here.";
  const shownList = ["Pick one:\nD1 A first\nD1 B\nI would take D1 A here."];
  expect(collectMobileAssistantTextSelectors(list, "0:0", "D1 A")).toHaveLength(2);
  expect(placesSelected(list, shownList, "D1 A", 0)).toEqual([0]);
  expect(placesSelected(list, shownList, "D1 A", 1)).toEqual([1]);
  // Part of a word, and white space at the ends of the selection.
  expect(placesSelected(list, shownList, "1", 2)).toEqual([2]);
  expect(placesSelected(list, shownList, " D1 A ", 0)).toEqual([1]);
  expect(placesSelected("да нет да, да", ["да нет да, да"], "да", 1)).toEqual([1]);
});

it("maps the selection past text the view shows differently", () => {
  // A formula is drawn, and its TeX holds the selected letter too.
  const math = "Let $x$ be x, then $x + x$ is not x.";
  const shownMath = ["Let \ufffc be x, then \ufffc is not x."];
  expect(placesSelected(math, shownMath, "x", 0)).toEqual([1]);
  expect(placesSelected(math, shownMath, "x", 1)).toEqual([4]);
  const display = "Take this:\n\n$$\nx = 1\n$$\n\nx = 1 is the default.";
  expect(placesSelected(display, ["Take this:", "x = 1 is the default."], "x", 0)).toEqual([1]);
  // With math rendering off (the default) the view shows the source, whose text can be selected.
  const off = { mathDrawn: false };
  for (const nth of [0, 1, 2, 3, 4])
    expect(placesSelected(math, [math], "x", nth, off)).toEqual([nth]);
  const shownDisplay = ["Take this:\n$$\nx = 1\n$$\nx = 1 is the default."];
  for (const nth of [0, 1])
    expect(placesSelected(display, shownDisplay, "x = 1", nth, off)).toEqual([nth]);
  // A math fence is code: drawn apart with either setting, and part of the prose in a list.
  const fence = "So:\n\n```math\nx = 1\n```\n\nx = 1 is known.";
  const listFence = "- So:\n\n  ```math\n  x = 1\n  ```\n\n- x = 1 is known.";
  for (const mathDrawn of [true, false]) {
    expect(placesSelected(fence, ["So:", "x = 1 is known."], "x", 0, { mathDrawn })).toEqual([1]);
    for (const nth of [0, 1])
      expect(
        placesSelected(listFence, ["So:\nx = 1\nx = 1 is known."], "x", nth, { mathDrawn }),
      ).toEqual([nth]);
  }
  // Code drawn by the app is missing from the shown text.
  const code = "Set port first.\n\n```toml\nport = 1\n```\n\nThen check port again.";
  const shownCode = ["Set port first.", "Then check port again."];
  expect(placesSelected(code, shownCode, "port", 0)).toEqual([0]);
  expect(placesSelected(code, shownCode, "port", 1)).toEqual([2]);
  // A task's output is one block, folds and all, and the view may show the summary.
  const fold = "quote\n\n<details><summary>More</summary>\n\nin quote\n\n</details>\n\nlast quote";
  const shownFold = ["quote\nMore\nin quote\nlast quote"];
  for (const nth of [0, 1, 2])
    expect(placesSelected(fold, shownFold, "quote", nth, { path: null })).toEqual([nth]);
  // iOS shows a link pill as one character and reports its label.
  const pill = "See [app.ts](app.ts) now, and see [app.ts](app.ts) now.";
  const shownPill = ["See \ufffc now, and see \ufffc now."];
  expect(placesSelected(pill, shownPill, "\ufffc now", 1, { selected: "app.ts now" })).toEqual([1]);
});

it("never places a selection in a code block or table the view draws apart", () => {
  // Drawn by the app, so missing from the shown text, and the prose repeats the code.
  const toml = "Set:\n\n```toml\nport = 1\n```\n\nport = 1 is the default.";
  expect(placesSelected(toml, ["Set:", "port = 1 is the default."], "port", 0)).toEqual([1]);
  const quoted = "> Set:\n>\n> ```toml\n> port = 1\n> ```\n>\n> port = 1 is the default.";
  expect(placesSelected(quoted, ["Set:", "port = 1 is the default."], "port", 0)).toEqual([1]);
  const same = "Set port = 1 now.\n\n```toml\nSet port = 1 now.\n```\n\nSet port = 1 now.";
  // The two paragraphs show the word at the same offset; the code between them is no choice.
  expect(placesSelected(same, ["Set port = 1 now.", "Set port = 1 now."], "port", 1)).toEqual([
    0, 2,
  ]);
  // Drawn by the library, and starting with the selected words.
  const sh = "npm test runs it.\n\n```sh\nnpm test\n```";
  const shownSh = ["npm test runs it.", { kind: "code", text: "npm test" }] as const;
  expect(placesSelected(sh, shownSh, "npm test", 0)).toEqual([0]);
  const table = "Status is below.\n\n| Status | Owner |\n| --- | --- |\n| Status | me |";
  const shownTable = [
    "Status is below.",
    { kind: "table", text: "Status\tOwner\nStatus\tme" },
  ] as const;
  expect(placesSelected(table, shownTable, "Status", 0)).toEqual([0]);
  // Code in a list is part of the prose there, and can be selected.
  const list = "- port first\n\n  ```toml\n  port = 1\n  ```\n\n- port last";
  for (const nth of [0, 1, 2])
    expect(placesSelected(list, ["port first\nport = 1\nport last"], "port", nth)).toEqual([nth]);
});

it("keeps every possible place when the reported position does not tell them apart", () => {
  const markdown = "Run this:\n\n```sh\nls\n```\n\nRun this:\n\n```sh\npwd\n```\n\nNow Run this:";
  const shown = [
    "Run this:",
    { kind: "code", text: "ls" },
    "Run this:",
    { kind: "code", text: "pwd" },
    "Now Run this:",
  ] as const;
  // Two blocks show the words at the same offset; the third place is ruled out.
  expect(placesSelected(markdown, shown, "Run this:", 0)).toEqual([0, 1]);
  expect(placesSelected(markdown, shown, "Run this:", 2)).toEqual([2]);
  // A position in text the view no longer shows is not used.
  expect(
    collectMobileAssistantTextSelectors(markdown, "0:0", "Run this:", undefined, {
      shown: { text: "other", blocks: [{ start: 0, end: 5, kind: "text" }] },
      start: 0,
      end: 5,
      mathDrawn: true,
    }),
  ).toHaveLength(3);
});

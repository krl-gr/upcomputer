import { collectComposerInlineTokens } from "@t3tools/shared/composerInlineTokens";
import { markdownMathRanges } from "@t3tools/shared/markdownMath";
import { describe, expect, it } from "vite-plus/test";

import { draggedItemSource } from "../features/bots/chat/draggedItem";
import { composerContextEditorTokens } from "./composerContext";

const chips = (text: string) =>
  composerContextEditorTokens(
    text,
    collectComposerInlineTokens(text, { findMath: markdownMathRanges }),
    new Map(),
  );

describe("an artifact dropped on the composer", () => {
  it("is one chip with the artifact's title, whatever the title holds", () => {
    const cases = [
      ["Weekly metrics", "here", "(artifact://a1)"],
      ["[Draft] `plan` \\ a@b.md $x$", "here", "(artifact://a1)"],
      ["Цены 🚀", "another-computer", "(artifact://another-computer/a1)"],
    ] as const;
    for (const [title, environmentId, href] of cases) {
      const item = { environmentId, artifactId: "a1", title, icon: "shapes" } as const;
      const source = draggedItemSource(item, "here")!;
      expect(source).toContain(href);
      const text = `Compare ${source} with [app.ts](src/app.ts) `;
      const [artifact, file, ...rest] = chips(text);
      expect(artifact).toMatchObject({ type: "artifact", value: title, source });
      expect(text.slice(artifact!.start, artifact!.end)).toBe(source);
      expect(file?.type).toBe("mention");
      expect(rest).toEqual([]);
    }
  });

  it("leaves other links and an unfinished one as text", () => {
    for (const text of ["[a](https://x.dev) ", "[a](artifact://) ", "[a](artifact://a1 "])
      expect(chips(text)).toEqual([]);
  });
});

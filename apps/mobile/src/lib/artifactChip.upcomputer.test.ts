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
    for (const title of ["Weekly metrics", "[Draft] `plan` \\ a@b.md $x$", "Цены 🚀"]) {
      const source = draggedItemSource({ artifactId: "a1", title, icon: "shapes" })!;
      expect(source).toContain("(artifact://a1)");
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

import { describe, expect, it } from "vite-plus/test";

import {
  resolveLucideProjectIconElements,
  resolveLucideProjectIconName,
  sameLucideProjectIcon,
} from "./lucideProjectIcons";
import {
  defaultProjectIcon,
  filterProjectIconNames,
  firstEmoji,
  hasDefaultProjectIcon,
  initialProjectIconDraft,
  isValidProjectMonogram,
  PROJECT_ICON_CATEGORIES,
  projectIconFromDraft,
} from "./projectIconOptions";

describe("lucideProjectIcons", () => {
  it("resolves every curated category icon, digit names, and deprecated aliases", () => {
    for (const category of PROJECT_ICON_CATEGORIES) {
      for (const icon of category.icons) {
        const resolved = resolveLucideProjectIconName(icon);
        expect(resolved, `curated icon ${icon}`).not.toBeNull();
        expect(resolveLucideProjectIconElements(icon)?.length).toBeGreaterThan(0);
      }
    }
    expect(resolveLucideProjectIconName("message-square-dashed")).toBe("message-square-dashed");
    expect(resolveLucideProjectIconName("grid-2x2")).toBe("grid-2x-2");
    expect(resolveLucideProjectIconName("grid-2x-2")).toBe("grid-2x-2");
    expect(resolveLucideProjectIconName("alert-circle")).toBe("alert-circle");
    expect(sameLucideProjectIcon("alert-circle", "circle-alert")).toBe(true);
    expect(sameLucideProjectIcon("home", "house")).toBe(true);
    expect(sameLucideProjectIcon("rocket", "flame")).toBe(false);
    expect(resolveLucideProjectIconElements("alert-circle")).toEqual(
      resolveLucideProjectIconElements("circle-alert"),
    );
    // Arrow icons with ry only must preserve rx=undefined so SVG draws round corners.
    expect(resolveLucideProjectIconElements("arrow-down-01")).toContainEqual([
      "r",
      15,
      4,
      4,
      6,
      undefined,
      2,
    ]);
    expect(resolveLucideProjectIconName("not-a-real-lucide-icon")).toBeNull();
  });
});

describe("projectIconOptions", () => {
  it("finds grid icons and prefers canonical curated names over deprecated aliases", () => {
    expect(filterProjectIconNames("grid 2x2")).toContain("grid-2x-2");
    expect(filterProjectIconNames("grid 3x3")).toContain("grid-3x-3");
    expect(filterProjectIconNames("rocket")[0]).toBe("rocket");
    expect(filterProjectIconNames("alert")).toContain("circle-alert");
    expect(filterProjectIconNames("alert")).not.toContain("alert-circle");
    expect(filterProjectIconNames("home")).toContain("house");
    expect(filterProjectIconNames("check")).toContain("circle-check");
  });

  it("validates monograms and extracts single emojis without Intl.Segmenter", () => {
    expect(isValidProjectMonogram("AC")).toBe(true);
    expect(isValidProjectMonogram("A")).toBe(true);
    expect(isValidProjectMonogram("ABC")).toBe(false);
    expect(isValidProjectMonogram("")).toBe(false);

    expect(firstEmoji("🚀 hello")).toBe("🚀");
    expect(firstEmoji("🇺🇸")).toBe("🇺🇸");
    expect(firstEmoji("👨‍👩‍👧‍👦")).toBe("👨‍👩‍👧‍👦");
    expect(firstEmoji("1️⃣")).toBe("1️⃣");
    expect(firstEmoji("abc")).toBeNull();
  });

  it("round-trips icon drafts and defaults cleanly", () => {
    const lucideDraft = initialProjectIconDraft(
      { kind: "lucide", name: "alert-circle", color: "rose" },
      "Demo",
    );
    expect(lucideDraft).toMatchObject({ mode: "lucide", iconName: "circle-alert", color: "rose" });
    expect(projectIconFromDraft(lucideDraft)).toEqual({
      kind: "lucide",
      name: "circle-alert",
      color: "rose",
    });

    const monogramDraft = initialProjectIconDraft(null, "upcomputer");
    expect(projectIconFromDraft({ ...monogramDraft, mode: "monogram", letters: " up " })).toEqual({
      kind: "monogram",
      text: "UP",
      color: monogramDraft.color,
    });

    expect(hasDefaultProjectIcon({ isScratch: false, faviconPath: null, projectIcon: null })).toBe(
      true,
    );
    expect(
      hasDefaultProjectIcon({
        isScratch: true,
        faviconPath: null,
        projectIcon: defaultProjectIcon({ isScratch: true }).projectIcon,
      }),
    ).toBe(true);
    expect(
      hasDefaultProjectIcon({
        isScratch: false,
        faviconPath: null,
        projectIcon: { kind: "emoji", emoji: "🚀" },
      }),
    ).toBe(false);
  });
});

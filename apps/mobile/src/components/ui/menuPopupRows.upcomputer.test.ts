import type { MenuAction } from "@react-native-menu/menu";
import { describe, expect, it } from "vite-plus/test";

import { menuPopupRows } from "./menuPopupRows";

const item = (id: string, extra: Partial<MenuAction> = {}): MenuAction => ({
  id,
  title: id,
  ...extra,
});

const section = (title: string, subactions: MenuAction[]): MenuAction => ({
  id: `section:${title}`,
  title,
  displayInline: true,
  subactions,
});

/** Each row as `---` for a divider, `# title` for a caption, then the item's id. */
function drawn(actions: MenuAction[]): string[] {
  return menuPopupRows(actions).flatMap((row) => [
    ...(row.divider ? ["---"] : []),
    ...row.captions.map((caption) => `# ${caption}`),
    row.action.id ?? row.action.title,
  ]);
}

describe("menuPopupRows", () => {
  it("keeps a plain menu as it is", () => {
    expect(drawn([item("a"), item("b"), item("c")])).toEqual(["a", "b", "c"]);
  });

  it("flattens untitled sections in order, with dividers between them and loose items", () => {
    expect(
      drawn([
        item("open"),
        section("", [item("pin"), item("archive")]),
        section("", [item("delete")]),
        item("about"),
      ]),
    ).toEqual(["open", "---", "pin", "archive", "---", "delete", "---", "about"]);
  });

  it("puts a titled section's title above its items as a caption", () => {
    // The planner's View options menu: one titled section and nothing else.
    expect(
      drawn([section("Days shown", [item("days:1"), item("days:3"), item("days:5")])]),
    ).toEqual(["# Days shown", "days:1", "days:3", "days:5"]);
    expect(drawn([item("refresh"), section("Sort by", [item("name"), item("date")])])).toEqual([
      "refresh",
      "---",
      "# Sort by",
      "name",
      "date",
    ]);
  });

  it("treats a blank title as untitled", () => {
    expect(drawn([item("a"), section("  ", [item("b")])])).toEqual(["a", "---", "b"]);
  });

  it("leaves out hidden items, and a section whose items are all hidden", () => {
    const hidden = { attributes: { hidden: true } };
    expect(
      drawn([
        item("a"),
        item("secret", hidden),
        section("Gone", [item("x", hidden)]),
        section("Kept", [item("y", hidden), item("z")]),
        section("Hidden section", [item("w")]),
      ]),
    ).toEqual(["a", "---", "# Kept", "z", "---", "# Hidden section", "w"]);
    expect(
      drawn([item("a"), { ...section("Hidden", [item("b")]), attributes: { hidden: true } }]),
    ).toEqual(["a"]);
  });

  it("draws nothing for an empty section, not even a divider", () => {
    expect(drawn([item("a"), section("Empty", []), item("b")])).toEqual(["a", "b"]);
    expect(drawn([section("Empty", []), section("", [item("a")])])).toEqual(["a"]);
    expect(drawn([section("Empty", [])])).toEqual([]);
  });

  it("flattens nested inline sections instead of drawing them as submenu rows", () => {
    expect(
      drawn([
        item("top"),
        section("View", [
          item("compact"),
          section("Days shown", [item("days:1"), item("days:7")]),
          item("reset"),
        ]),
      ]),
    ).toEqual([
      "top",
      "---",
      "# View",
      "compact",
      "---",
      "# Days shown",
      "days:1",
      "days:7",
      "---",
      "reset",
    ]);
    // A section that opens with a section shows both titles above its first item.
    expect(drawn([section("Outer", [section("Inner", [item("a")]), item("b")])])).toEqual([
      "# Outer",
      "# Inner",
      "a",
      "---",
      "b",
    ]);
    expect(
      menuPopupRows([section("", [section("", [item("a")])])]).every(
        (row) => row.action.subactions === undefined,
      ),
    ).toBe(true);
  });

  it("keeps a submenu, which is not inline, as one row", () => {
    const submenu: MenuAction = { id: "more", title: "More", subactions: [item("a")] };
    expect(menuPopupRows([submenu]).map((row) => row.action)).toEqual([submenu]);
  });
});

import type { MenuAction } from "@react-native-menu/menu";

export interface MenuPopupRow {
  readonly action: MenuAction;
  /** A divider goes above the row: it starts a section, or ends one above it. */
  readonly divider: boolean;
  /** Titles of the sections this row opens, outermost first, drawn above it as captions. */
  readonly captions: ReadonlyArray<string>;
}

/**
 * Compose's menu has no inline sections, so an inline section's items join the level it sits in,
 * set off by dividers, with the section's title as a caption above them. Nested inline sections
 * flatten the same way. Drawn as its own row, a section showed its title and a submenu arrow.
 * Hidden items and sections with nothing to show draw nothing.
 */
export function menuPopupRows(actions: ReadonlyArray<MenuAction>): ReadonlyArray<MenuPopupRow> {
  const rows: MenuPopupRow[] = [];
  // A section opened or closed since the last row, so the next row starts a new group.
  let groupBreak = false;
  let captions: string[] = [];

  const add = (level: ReadonlyArray<MenuAction>) => {
    for (const action of level) {
      if (action.attributes?.hidden) continue;
      if (action.displayInline && action.subactions !== undefined) {
        const rowsBefore = rows.length;
        const breakBefore = groupBreak;
        const captionsBefore = captions.length;
        const title = action.title.trim();
        groupBreak = true;
        if (title !== "") captions.push(title);
        add(action.subactions);
        if (rows.length > rowsBefore) {
          groupBreak = true;
        } else {
          // An empty section leaves no trace: no caption and no divider.
          groupBreak = breakBefore;
          captions = captions.slice(0, captionsBefore);
        }
        continue;
      }
      rows.push({ action, divider: groupBreak && rows.length > 0, captions });
      groupBreak = false;
      captions = [];
    }
  };

  add(actions);
  return rows;
}

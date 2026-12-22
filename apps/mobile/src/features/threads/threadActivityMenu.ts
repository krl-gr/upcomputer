import type { AppBarMenu, AppBarMenuItem } from "../../components/ui/AppBar.types";

/**
 * Up.computer: the chat's "More actions" menu, without Agents while the Subagents UI is off.
 * With nothing left in it there is no menu, so the button goes too.
 */
export function threadActivityMenu(
  title: string,
  items: ReadonlyArray<AppBarMenuItem>,
  subagentsShown: boolean,
): AppBarMenu | null {
  const shown = items.filter((item) => subagentsShown || item.id !== "thread-agents");
  return shown.length > 0 ? { title, icon: "ellipsis", items: shown } : null;
}

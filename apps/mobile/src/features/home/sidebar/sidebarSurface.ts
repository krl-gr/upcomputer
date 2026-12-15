import { use } from "react";
import { Platform } from "react-native";

import { usePaneRole } from "../../../components/ui/Pane";
import { useControlTheme } from "../../../components/ui/useControlTheme";
import { NativePrimaryColumnContext } from "../../../native/v5-workspace-context";
import { sidebarSelectedRowColor } from "./sidebarSelectedRowColor";

const selectedColorCache = new Map<string, string>();

/**
 * The chats list is a sidebar on the drawer beside a page (iPhone Duo unfolded, iPad), and the
 * page itself otherwise. On the drawer its rows are inset pills, as in the desktop sidebar.
 */
export function useSidebarSurface(): { readonly selectedColor: string } | null {
  const primaryColumn = use(NativePrimaryColumnContext);
  const paneRole = usePaneRole();
  const { themeId, colorScheme, colors } = useControlTheme();
  if (Platform.OS !== "ios" || paneRole !== "sidebar" || primaryColumn === null) return null;
  const key = [
    themeId,
    colorScheme,
    colors["--color-drawer"],
    colors["--color-screen"],
    colors["--color-thread-selected"],
  ].join("|");
  let selectedColor = selectedColorCache.get(key);
  if (selectedColor === undefined) {
    selectedColor = sidebarSelectedRowColor(themeId, colorScheme, colors);
    selectedColorCache.set(key, selectedColor);
  }
  return { selectedColor };
}

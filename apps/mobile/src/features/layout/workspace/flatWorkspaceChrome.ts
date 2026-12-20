import { createContext, use } from "react";

import { BottomSheetContext } from "../../../components/ui/BottomSheetContext";

/**
 * Up.computer: true on an Android phone's main tabs. Their bar and body share the screen's colour,
 * as on the iPhone, instead of a header band over a rounded card.
 */
export const FlatWorkspaceChromeContext = createContext(false);

/** Whether this bar or body is on a flat main tab, and not in a sheet opened over one. */
export function useFlatWorkspaceChrome() {
  const flat = use(FlatWorkspaceChromeContext);
  const inSheet = use(BottomSheetContext);
  return flat && !inSheet;
}

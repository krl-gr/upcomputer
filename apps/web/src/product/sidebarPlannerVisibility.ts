import * as Schema from "effect/Schema";

import { useLocalStorage } from "../hooks/useLocalStorage";
import { WEB_PRODUCT } from "./productEntry";

const SHOW_PLANNER_IN_SIDEBAR_KEY = "upcomputer:sidebar:show-planner";

/** The Planner's sidebar entry; undefined in a build without the Tasks feature. */
export const PLANNER_NAVIGATION = WEB_PRODUCT.navigation.find((item) => item.id === "planner");

/** Whether the sidebar shows the Planner row, per device. Off until the person turns it on. */
export function usePlannerShownInSidebar() {
  return useLocalStorage(SHOW_PLANNER_IN_SIDEBAR_KEY, false, Schema.Boolean);
}

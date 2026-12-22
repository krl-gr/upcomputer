import { UPCOMPUTER_PRODUCT_FLAGS } from "@t3tools/shared/productFlags";
import * as SecureStore from "expo-secure-store";
import { useSyncExternalStore } from "react";

import { areSubagentsShown, createSubagentsSwitch } from "./subagentsSwitch";

const subagentsSwitch = createSubagentsSwitch(SecureStore);

export const setSubagentsShown = subagentsSwitch.set;

/** Whether Settings offers the switch: only where the `subagents` flag leaves the UI opt-in. */
export function isSubagentsSettingShown(): boolean {
  return !UPCOMPUTER_PRODUCT_FLAGS.subagents;
}

/** Up.computer: whether this phone shows upstream's Agents sheet, rows and badges. */
export function useSubagentsShown(): boolean {
  const optedIn = useSyncExternalStore(
    subagentsSwitch.subscribe,
    subagentsSwitch.read,
    subagentsSwitch.read,
  );
  return areSubagentsShown(UPCOMPUTER_PRODUCT_FLAGS, optedIn);
}

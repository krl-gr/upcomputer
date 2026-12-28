import type { NavigationTab } from "./navigation-tab-order";

/**
 * Up.computer's bottom bar: Chats, Tasks, Limits and Notifications, then More in the fifth
 * slot (upstream's Settings slot), which lists Workers, Pull requests, Issues and Settings.
 */
export const MORE_TAB = "more" satisfies NavigationTab;

/** Notifications and More are single pages, like Usage, with no detail column beside them. */
export function isMorePageTab(tab: string): tab is "notifications" | "more" {
  return tab === "notifications" || tab === MORE_TAB;
}

/** Sections More opens in its own slot, which show Back to More. */
export function openedFromMore(tab: NavigationTab, settingsOpen: boolean) {
  return settingsOpen || tab === "pullRequests" || tab === "issues";
}

/**
 * What an iPhone's More slot shows as a native stack: More alone, or More with the section it
 * opened over it. Null for the other tabs.
 */
export function moreStackCards(tab: NavigationTab, settingsOpen: boolean) {
  if (openedFromMore(tab, settingsOpen)) return "section";
  return tab === MORE_TAB ? "more" : null;
}

/**
 * The tab the fifth (settings) slot shows. Upstream's slot shows the fifth enabled tab, which is
 * always More here, so the sections More opens take the slot while they are selected.
 */
export function settingsSlotTab(
  primaryTabs: readonly NavigationTab[],
  overflow: NavigationTab | undefined,
  selectedTab: NavigationTab,
  settingsOpen: boolean,
) {
  return !settingsOpen && !primaryTabs.includes(selectedTab)
    ? selectedTab
    : (overflow ?? selectedTab);
}

/**
 * The bar's icons: iconmcp template images in the native module's T3NativeControlIcons bundle
 * (`modules/t3-native-controls/ios/Resources/Icons`). The settings slot is More.
 */
export const BOTTOM_BAR_ICONS = {
  threads: "chats",
  tasks: "tasks",
  usage: "limits",
  notifications: "notifications",
  settings: "more",
} as const satisfies Partial<Record<NavigationTab | "settings", string>>;

/** What a tap on the system tab bar opens: its settings slot is More, which lists Settings. */
export function tabOfNativeSlot<Tab extends string>(tab: Tab | "settings") {
  return tab === "settings" ? MORE_TAB : tab;
}

/**
 * The system tab bar's icon for a slot: the bar's own, with a dot cut into the bell while
 * something is waiting there. Null for the tabs it draws as upstream does.
 */
export function nativeSlotIcon(tab: NavigationTab | "settings", badgedTabs: readonly string[]) {
  if (tab === "notifications" && badgedTabs.includes(tab)) return "notifications-badged";
  return tab in BOTTOM_BAR_ICONS ? BOTTOM_BAR_ICONS[tab as keyof typeof BOTTOM_BAR_ICONS] : null;
}

/** Notifications, More and Workers are one column, which stops growing here on a wide window. */
export const MORE_PAGE_COLUMN = { width: "100%", maxWidth: 640, alignSelf: "center" } as const;

/** Tabs the bar leaves out that More lists, so the Settings list doesn't list them again. */
export function listedInMore(tab: NavigationTab) {
  return tab === MORE_TAB || openedFromMore(tab, false);
}

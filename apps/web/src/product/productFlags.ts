import { resolveThreadReferenceCopyTarget } from "@t3tools/client-runtime/thread-reference";
import {
  isProductKeybindingCommandShown,
  isProductRightPanelSurfaceShown,
  isProductSettingsSearchItemShown,
  type ProductFlag,
  type ProductFlags,
  type ProductSurface,
  type ProductSurfaceVariant,
} from "@t3tools/shared/productFlags";

import { useSyncExternalStore } from "react";

import {
  isPullRequestsOptedIn,
  subscribePullRequestsOptIn,
} from "../pullRequestsSetting/pullRequestsOptIn";
import { activeWebProduct } from "./activeWebProduct";

/*
 * Hooks for upstream UI behind a product flag (`@t3tools/shared/productFlags`).
 * Upstream state modules import these, so they read the product lazily, never
 * at module load.
 */

/** The build's flags, with pull requests on once the user turns them on in Settings, General. */
function webProductFlags(): ProductFlags {
  const flags = activeWebProduct().flags;
  return flags.pullRequests || !isPullRequestsOptedIn() ? flags : { ...flags, pullRequests: true };
}

export function isProductFeatureShown(flag: ProductFlag): boolean {
  return webProductFlags()[flag];
}

/** `isProductFeatureShown("pullRequests")` for components that must follow the switch at once. */
export function usePullRequestsShown(): boolean {
  const optedIn = useSyncExternalStore(
    subscribePullRequestsOptIn,
    isPullRequestsOptedIn,
    isPullRequestsOptedIn,
  );
  return activeWebProduct().flags.pullRequests || optedIn;
}

/** Whether this build offers the "Pull requests" switch: only where the flag leaves them opt-in. */
export function isPullRequestsSettingShown(): boolean {
  return !activeWebProduct().flags.pullRequests;
}

/**
 * Review guides spend a model run on the server, which only writes them where the product shows
 * pull requests, so the user's "Pull requests" switch leaves them off.
 */
export function areReviewGuidesShown(): boolean {
  return activeWebProduct().flags.pullRequests;
}

const REVIEW_GUIDE_SETTINGS_SEARCH_IDS = new Set([
  "review-guides",
  "review-guide-model",
  "review-guide-instructions",
]);

/**
 * What "Copy Thread Link" copies. A build that hides pull requests ignores the PR links agents
 * still attach to threads, so it always copies the thread and never says "PR".
 */
export function resolveProductThreadReferenceCopyTarget(
  input: Parameters<typeof resolveThreadReferenceCopyTarget>[0],
): ReturnType<typeof resolveThreadReferenceCopyTarget> {
  if (isProductFeatureShown("pullRequests")) return resolveThreadReferenceCopyTarget(input);
  const {
    openPanelPullRequestUrl: _panel,
    pullRequests: _links,
    linkedPullRequestUrl: _linked,
    ...thread
  } = input;
  return resolveThreadReferenceCopyTarget(thread);
}

/**
 * Where `terminal.new`, `terminal.split*` and `terminal.close` act, whatever
 * the shortcut's `when` says: a focused right-panel terminal, else the drawer,
 * and without the drawer the right panel, so a shortcut never opens a hidden
 * drawer. null when neither terminal is shown.
 */
export function terminalCommandTarget(
  focusOwner: "drawer" | "right-panel" | null,
): "drawer" | "right-panel" | null {
  const { terminal, terminalSurface } = activeWebProduct().flags;
  if (focusOwner === "right-panel" && terminalSurface) return "right-panel";
  if (terminal) return "drawer";
  return terminalSurface ? "right-panel" : null;
}

/** Whether a Settings page belongs to a feature this build shows; a hidden one leaves the nav. */
export function isSettingsPathShown(path: string): boolean {
  return path !== "/settings/devices" || activeWebProduct().flags.devices;
}

/** Which version of a replaceable UI surface this build shows. */
export function productSurface(surface: ProductSurface): ProductSurfaceVariant {
  return activeWebProduct().surfaces[surface];
}

/** Drops the keybindings of hidden features, so their shortcuts, labels and settings rows go too. */
export function withoutHiddenProductKeybindings<
  Bindings extends ReadonlyArray<{ readonly command: string }>,
>(bindings: Bindings): Bindings {
  const flags = webProductFlags();
  return bindings.filter((binding) =>
    isProductKeybindingCommandShown(flags, binding.command),
  ) as unknown as Bindings;
}

export function isProductKeybindingShown(command: string): boolean {
  return isProductKeybindingCommandShown(webProductFlags(), command);
}

// Settings rows that only one version of a surface has.
const SURFACE_SETTINGS_SEARCH_IDS: Partial<
  Record<string, readonly [ProductSurface, ProductSurfaceVariant]>
> = {
  "thread-list": ["sidebarThreadRow", "upcomputer"],
  "composer-compact": ["composerFooter", "upcomputer"],
  "composer-context": ["composerContextRow", "upstream"],
};

export function isProductSettingsSearchItemVisible(item: { readonly id: string }): boolean {
  const owner = SURFACE_SETTINGS_SEARCH_IDS[item.id];
  if (owner && activeWebProduct().surfaces[owner[0]] !== owner[1]) return false;
  // The Issues and Subagents switches exist only where their flag leaves the feature opt-in.
  if (item.id === "issues-page" && activeWebProduct().flags.issues) return false;
  if (item.id === "subagents-ui" && activeWebProduct().flags.subagents) return false;
  if (item.id === "pull-requests-page" && !isPullRequestsSettingShown()) return false;
  if (REVIEW_GUIDE_SETTINGS_SEARCH_IDS.has(item.id) && !areReviewGuidesShown()) return false;
  return isProductSettingsSearchItemShown(webProductFlags(), item.id);
}

/** Right-panel launcher entries without the hidden features' surfaces. */
export function withoutHiddenProductSurfaces<Action extends { readonly label: string }>(
  actions: ReadonlyArray<Action>,
): ReadonlyArray<Action> {
  const flags = webProductFlags();
  return actions.filter((action) => isProductRightPanelSurfaceShown(flags, action.label));
}

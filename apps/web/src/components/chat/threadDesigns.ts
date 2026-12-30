import {
  collectDesignMentions,
  type DesignKind,
  type DesignRef,
  DesignOverrides,
  normalizeDesignOverrides,
  resolveDesignRows,
} from "@t3tools/client-runtime/design-links";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";

import { isElectron } from "../../env";
import {
  readLocalStorageValue,
  useLocalStorage,
  writeLocalStorageValue,
} from "../../hooks/useLocalStorage";
import { readLocalApi } from "../../localApi";
import { appAtomRegistry } from "../../rpc/atomRegistry";
import { useTimelineVisibleTurnItems } from "../../state/entities";
import { environmentThreadDetails } from "../../state/threads";

/** Brand names, never translated. */
export const DESIGN_PROVIDER_NAMES = {
  "paper-page": "Paper",
  "paper-file": "Paper",
  magicpath: "MagicPath",
  mainframe: "Mainframe",
} satisfies Record<DesignKind, string>;

export const canOpenDesignApp = (design: Pick<DesignRef, "appUrl">) => design.appUrl !== null;

export async function openDesign(
  design: Pick<DesignRef, "url" | "appUrl">,
  inBrowser = false,
): Promise<void> {
  const appUrl = inBrowser ? null : design.appUrl;
  // The web shell opens web links only; the browser hands a custom scheme to the OS after its own prompt.
  if (appUrl !== null && !isElectron) {
    window.location.assign(appUrl);
    return;
  }
  const shell = readLocalApi()?.shell;
  if (appUrl === null) return shell?.openExternal(design.url);
  // The app may be missing on this machine; the web link still shows the design.
  await shell?.openExternal(appUrl).catch(() => shell.openExternal(design.url));
}

const EMPTY_OVERRIDES: DesignOverrides = {};

const storageKey = (ref: ScopedThreadRef) => `thread-designs:${ref.environmentId}:${ref.threadId}`;

type OverridesUpdate = (overrides: DesignOverrides) => DesignOverrides;

/** The timeline's items hold while text streams, so rows recompute only on structure changes. */
export function useThreadDesigns(ref: ScopedThreadRef) {
  const mentions = collectDesignMentions(useTimelineVisibleTurnItems(ref));
  const [overrides, setOverrides] = useLocalStorage(
    storageKey(ref),
    EMPTY_OVERRIDES,
    DesignOverrides,
  );
  const normalizedOverrides = normalizeDesignOverrides(overrides);
  return {
    rows: resolveDesignRows(mentions, normalizedOverrides),
    overrides: normalizedOverrides,
    update: (update: OverridesUpdate) => setOverrides(update),
  };
}

export function readThreadDesignKeys(ref: ScopedThreadRef): ReadonlySet<string> {
  const items = appAtomRegistry.get(environmentThreadDetails.timelineVisibleTurnItemsAtom(ref));
  const overrides = readLocalStorageValue(storageKey(ref), EMPTY_OVERRIDES, DesignOverrides);
  return new Set(resolveDesignRows(collectDesignMentions(items), overrides).map((row) => row.key));
}

export function updateThreadDesigns(ref: ScopedThreadRef, update: OverridesUpdate) {
  writeLocalStorageValue(storageKey(ref), update, EMPTY_OVERRIDES, DesignOverrides);
}

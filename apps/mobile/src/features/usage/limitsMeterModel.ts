import { providerClients } from "@t3tools/client-runtime/provider-clients";
import { normalizeProviderAccentColor } from "@t3tools/client-runtime/state/provider-instance-display";
import {
  displayLimitWindows,
  usageLimitDisplayPercent,
  type LimitPool,
} from "@t3tools/shared/usageLimits";
import { msg } from "gt-react-native";

import type { MessageResolver } from "../../i18n/messages";

/** One subscription in the meter: a provider's pooled accounts, one bar per quota window. */
export interface LimitsMeterGroup {
  readonly key: string;
  readonly label: string;
  readonly color: string;
  readonly bars: ReadonlyArray<{
    readonly key: string;
    readonly label: string;
    readonly remainingPercent: number;
  }>;
}

/** The meter's box: as tall as a tab's icon, so it sits on the row's centre line like one. */
export const LIMITS_METER_HEIGHT = 22;
export const LIMITS_METER_BAR_WIDTH = 5;

/**
 * The Limits page's pools as meter groups, in the page's order. A pool of one account takes that
 * account's own colour, a pool of several its provider's.
 */
export function limitsMeterGroups(
  pools: ReadonlyArray<LimitPool>,
  providerColor: (driver: string) => string,
): ReadonlyArray<LimitsMeterGroup> {
  return pools.flatMap((pool) => {
    const windows = displayLimitWindows(pool);
    if (windows.length === 0) return [];
    const single = pool.accounts.length === 1 ? pool.accounts[0] : undefined;
    return [
      {
        key: pool.driver,
        label: providerClients.get(pool.driver)?.label ?? pool.driver,
        color: normalizeProviderAccentColor(single?.accentColor) ?? providerColor(pool.driver),
        bars: windows.map((window) => ({
          key: `${window.kind}:${window.id}`,
          label: window.label,
          remainingPercent: window.remainingPercent,
        })),
      },
    ];
  });
}

/** A bar's height: its share of the box, never shorter than wide, so a spent window is a dot. */
export function limitsMeterBarHeight(remainingPercent: number, showUsed: boolean): number {
  const percent = Math.min(100, Math.max(0, usageLimitDisplayPercent(remainingPercent, showUsed)));
  return Math.max(LIMITS_METER_BAR_WIDTH, Math.round((LIMITS_METER_HEIGHT * percent) / 100));
}

/**
 * What a screen reader says after the tab's name: per subscription, each window's share left
 * (or used, by the setting). Null while no subscription reports limits.
 */
export function limitsMeterSummary(
  groups: ReadonlyArray<LimitsMeterGroup>,
  showUsed: boolean,
  resolve: MessageResolver,
): string | null {
  if (groups.length === 0) return null;
  return groups
    .map((group) => {
      const bars = group.bars.map((bar) =>
        showUsed
          ? resolve(
              msg`${{ window: bar.label }} ${{ used: usageLimitDisplayPercent(bar.remainingPercent, true) }}% used`,
            )
          : resolve(msg`${{ window: bar.label }} ${{ remaining: bar.remainingPercent }}% left`),
      );
      return `${group.label}: ${bars.join(", ")}`;
    })
    .join(". ");
}

import { useAtomValue } from "@effect/atom-react";
import { providerClients } from "@t3tools/client-runtime/provider-clients";
import { normalizeProviderAccentColor } from "@t3tools/client-runtime/state/provider-instance-display";
import {
  collectLimitAccounts,
  collectLimitPools,
  displayLimitWindows,
  usageLimitDisplayPercent,
} from "@t3tools/shared/usageLimits";
import { Fragment } from "react";
import { View } from "react-native";

import { UpIcon } from "../../components/up-icons/UpIcon";
import { themeColorWithAlpha } from "../../lib/mobileTheme";
import { usageLimitsShowUsedAtom } from "../../state/preferences";
import { environmentPresentations } from "../../state/presentation";
import { useAppearancePreferences } from "../settings/appearance/AppearancePreferencesProvider";
import { useRefreshLimits } from "./UsageLimitsSection";
import { usageProviderKind, useProviderColors } from "./usageProviders";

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

/** The Limits page's pools as meter groups, in the page's order. */
export function useLimitsMeterGroups(now: number): ReadonlyArray<LimitsMeterGroup> {
  const presentations = useAtomValue(environmentPresentations.presentationsWithProvidersAtom);
  const colors = useProviderColors();
  return collectLimitPools(collectLimitAccounts(presentations), now).flatMap((pool) => {
    const windows = displayLimitWindows(pool);
    if (windows.length === 0) return [];
    const single = pool.accounts.length === 1 ? pool.accounts[0] : undefined;
    return [
      {
        key: pool.driver,
        label: providerClients.get(pool.driver)?.label ?? pool.driver,
        color:
          normalizeProviderAccentColor(single?.accentColor) ??
          colors[usageProviderKind(pool.driver) ?? "codex"],
        bars: windows.map((window) => ({
          key: `${window.kind}:${window.id}`,
          label: window.label,
          remainingPercent: window.remainingPercent,
        })),
      },
    ];
  });
}

/** The meter's box: as tall as a tab's icon, so it sits on the row's centre line like one. */
export const LIMITS_METER_HEIGHT = 22;
const BAR_WIDTH = 5;
const BAR_GAP = 3;
const GROUP_GAP = 8;
const DIVIDER_HEIGHT = 14;

/**
 * Subscription limits at a glance: per subscription, a cluster of bottom-aligned bars, one per
 * quota window in the provider's colour, as tall as the share left (or used, by the setting).
 * A spent window is a dot on the baseline. Hairlines part the subscriptions.
 */
export function LimitsMeter(props: {
  readonly groups: ReadonlyArray<LimitsMeterGroup>;
  /** A faint full-height track behind each bar, so a short bar reads against its whole. */
  readonly tracks?: boolean;
}) {
  const showUsed = useAtomValue(usageLimitsShowUsedAtom) === true;
  const { themeVariables: theme, themeAppearance } = useAppearancePreferences();
  const dark = themeAppearance === "dark";
  const divider = themeColorWithAlpha(theme["--color-foreground"], dark ? 0.22 : 0.16);
  return (
    <View
      pointerEvents="none"
      style={{ height: LIMITS_METER_HEIGHT, flexDirection: "row", alignItems: "flex-end" }}
    >
      {props.groups.map((group, index) => (
        <Fragment key={group.key}>
          {index > 0 ? (
            <View
              style={{
                width: 1,
                height: DIVIDER_HEIGHT,
                marginHorizontal: GROUP_GAP,
                marginBottom: (LIMITS_METER_HEIGHT - DIVIDER_HEIGHT) / 2,
                borderRadius: 0.5,
                backgroundColor: divider,
              }}
            />
          ) : null}
          <View style={{ flexDirection: "row", alignItems: "flex-end", gap: BAR_GAP }}>
            {group.bars.map((bar) => {
              const share = usageLimitDisplayPercent(bar.remainingPercent, showUsed) / 100;
              return (
                <View
                  key={bar.key}
                  style={{
                    width: BAR_WIDTH,
                    height: LIMITS_METER_HEIGHT,
                    justifyContent: "flex-end",
                  }}
                >
                  {props.tracks ? (
                    <View
                      style={{
                        position: "absolute",
                        top: 0,
                        right: 0,
                        bottom: 0,
                        left: 0,
                        borderRadius: BAR_WIDTH / 2,
                        backgroundColor: group.color,
                        opacity: dark ? 0.26 : 0.18,
                      }}
                    />
                  ) : null}
                  <View
                    style={{
                      // Never shorter than wide: a spent window stays a dot, not nothing.
                      height: Math.max(BAR_WIDTH, Math.round(LIMITS_METER_HEIGHT * share)),
                      borderRadius: BAR_WIDTH / 2,
                      backgroundColor: group.color,
                    }}
                  />
                </View>
              );
            })}
          </View>
        </Fragment>
      ))}
    </View>
  );
}

/**
 * The Limits tab's face in a bot chat's bar: the live meter, or the view's icon while no
 * subscription reports limits. Mounted for as long as the tab is in the bar, it keeps the limits
 * fresh the way the Limits page does while on screen.
 */
export function LimitsTabMeter(props: {
  readonly iconSize: number;
  readonly iconTintClassName: string;
}) {
  const { now } = useRefreshLimits(null, true);
  const groups = useLimitsMeterGroups(now);
  if (groups.length === 0)
    return (
      <UpIcon name="bar-chart" size={props.iconSize} tintColorClassName={props.iconTintClassName} />
    );
  return <LimitsMeter groups={groups} tracks />;
}

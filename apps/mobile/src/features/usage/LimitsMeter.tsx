import { useAtomValue } from "@effect/atom-react";
import { collectLimitAccounts, collectLimitPools } from "@t3tools/shared/usageLimits";
import { useMessages } from "gt-react-native";
import { Fragment } from "react";
import { View } from "react-native";

import { UpIcon } from "../../components/up-icons/UpIcon";
import { useNowMinuteMs } from "../../lib/clock";
import { themeColorWithAlpha } from "../../lib/mobileTheme";
import { usageLimitsShowUsedAtom } from "../../state/preferences";
import { environmentPresentations } from "../../state/presentation";
import { useAtomValueWhileVisible } from "../home/home-route-visibility";
import { useAppearancePreferences } from "../settings/appearance/AppearancePreferencesProvider";
import {
  LIMITS_METER_BAR_WIDTH as BAR_WIDTH,
  LIMITS_METER_HEIGHT,
  limitsMeterBarHeight,
  limitsMeterGroups,
  limitsMeterSummary,
  type LimitsMeterGroup,
} from "./limitsMeterModel";
import { useRefreshLimits } from "./UsageLimitsSection";
import { usageProviderKind, useProviderColors } from "./usageProviders";

/** The Limits page's pools as meter groups, in the page's order; none while not `live`. */
export function useLimitsMeterGroups(now: number, live = true): ReadonlyArray<LimitsMeterGroup> {
  const presentations = useAtomValueWhileVisible(
    environmentPresentations.presentationsWithProvidersAtom,
    live,
  );
  const colors = useProviderColors();
  if (!live) return [];
  return limitsMeterGroups(
    collectLimitPools(collectLimitAccounts(presentations), now),
    (driver) => colors[usageProviderKind(driver) ?? "codex"],
  );
}

/** What a screen reader says after the Limits tab's name; nothing while no subscription reports. */
export function useLimitsMeterSummary(live: boolean): string | undefined {
  const now = useNowMinuteMs(live);
  const groups = useLimitsMeterGroups(now, live);
  const showUsed = useAtomValue(usageLimitsShowUsedAtom) === true;
  const m = useMessages();
  return limitsMeterSummary(groups, showUsed, m) ?? undefined;
}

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
                      height: limitsMeterBarHeight(bar.remainingPercent, showUsed),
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

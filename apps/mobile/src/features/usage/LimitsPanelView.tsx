import { useIsFocused } from "@react-navigation/native";
import { useGT } from "gt-react-native";
import { use, useLayoutEffect } from "react";
import { Platform, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { RefreshControl } from "../../components/ui/RefreshControl";
import { useContentBottomInset, useContentTopInset } from "../../components/ui/useBarInset";
import { NativeScrollView } from "../../native/NativeScrollViewMarker";
import { BotChatTabActionsContext, useInBotChatPanel } from "../bots/chat/botChatPanelContext";
import { UsageLimitsSection } from "./UsageLimitsPooled";
import { useRefreshLimits } from "./UsageLimitsSection";

/**
 * The Limits page's limits as a view of the chat's side panel: every connected computer's
 * subscriptions, pull to refresh. In a phone bot chat it scrolls under the panel's title row and
 * the composer, and Refresh is a row of its tab's menu too.
 */
export function LimitsPanelView() {
  const gt = useGT();
  const insets = useSafeAreaInsets();
  const inChatLayer = useInBotChatPanel();
  const contentTopInset = useContentTopInset();
  const contentBottomInset = useContentBottomInset();
  // The chat layer's floating controls, which UIKit's safe area doesn't know.
  const layerInsets = inChatLayer
    ? { top: contentTopInset, bottom: contentBottomInset }
    : undefined;
  const limits = useRefreshLimits(null, useIsFocused());
  const refresh = () => void limits.refresh();
  const toTabMenu = use(BotChatTabActionsContext);
  const refreshLabel = gt`Refresh`;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- hands this render's row to the tab's menu, which the row under the composer draws
  useLayoutEffect(() => {
    toTabMenu?.([{ id: "refresh", title: refreshLabel, icon: "rotate-cw", onPress: refresh }]);
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- takes the row back out of the tab's menu
  useLayoutEffect(() => (toTabMenu ? () => toTabMenu(null) : undefined), [toTabMenu]);
  return (
    <NativeScrollView
      className="flex-1"
      contentInsetAdjustmentBehavior={layerInsets ? "never" : "automatic"}
      contentInset={layerInsets}
      contentOffset={layerInsets && { x: 0, y: -layerInsets.top }}
      scrollIndicatorInsets={layerInsets}
      automaticallyAdjustsScrollIndicatorInsets={layerInsets === undefined}
      showsVerticalScrollIndicator={false}
      alwaysBounceVertical
      refreshControl={
        <RefreshControl
          refreshing={limits.refreshing}
          onRefresh={refresh}
          progressViewOffset={Platform.OS === "android" ? (layerInsets?.top ?? 0) : undefined}
        />
      }
      // Android has no content inset: the view pads clear of the panel's controls instead.
      contentContainerStyle={{
        paddingHorizontal: 16,
        paddingTop: 8 + (Platform.OS === "android" ? (layerInsets?.top ?? 0) : 0),
        paddingBottom:
          (layerInsets ? 24 : Math.max(insets.bottom, 18) + 18) +
          (Platform.OS === "android" ? (layerInsets?.bottom ?? 0) : 0),
      }}
    >
      <View className="w-full self-center" style={{ maxWidth: 720 }}>
        <UsageLimitsSection
          now={limits.now}
          failedLabels={limits.failedLabels}
          selectedEnvironmentIds={null}
        />
      </View>
    </NativeScrollView>
  );
}

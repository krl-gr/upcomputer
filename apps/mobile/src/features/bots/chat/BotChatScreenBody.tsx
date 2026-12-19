import type { EnvironmentId, ThreadId } from "@t3tools/contracts";
import type { ReactNode } from "react";
import { Platform } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ScreenContent } from "../../../components/ui/ScreenContent";
import { BOT_CHAT_TOP_BAR_HEIGHT, useBotChatChrome } from "./botChatChrome";
import { ContentUnderBarsContext } from "./contentUnderBars";

/**
 * The thread screen's body. On an Android phone's bot chat it runs full bleed, as on the iPhone:
 * no card set into a coloured bar, the messages start under the floating bot pill and scroll
 * under it and under the composer. Everywhere else it is the usual ScreenContent.
 */
export function BotChatScreenBody(props: {
  readonly environmentId: EnvironmentId | null;
  readonly threadId: ThreadId | null;
  readonly children: ReactNode;
}) {
  const chrome = useBotChatChrome(props.environmentId, props.threadId);
  const insets = useSafeAreaInsets();
  const body = <ScreenContent surface="canvas">{props.children}</ScreenContent>;
  if (Platform.OS !== "android" || chrome === null) return body;
  return (
    <ContentUnderBarsContext value={{ top: insets.top + BOT_CHAT_TOP_BAR_HEIGHT, bottom: 0 }}>
      {body}
    </ContentUnderBarsContext>
  );
}

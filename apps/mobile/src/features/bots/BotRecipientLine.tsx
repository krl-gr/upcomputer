import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { useGT } from "gt-react-native";
import { View } from "react-native";

import { AppText as Text } from "../../components/ui/AppText";
import { useComposerBots } from "./botsData";
import { botMentionMessage } from "./botState";
import { BotCharacter } from "./character/BotCharacter";

/** Says, before sending, that the draft goes to a bot instead of this chat, as the desktop does. */
export function BotRecipientLine(props: {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
  readonly draft: string;
}) {
  const gt = useGT();
  const bots = useComposerBots(props.draft.includes("@") ? props.environmentId : null);
  const message = botMentionMessage({
    draft: props.draft,
    hasAttachments: false,
    bots,
    threadId: props.threadId,
  });
  if (message === null || message.kind === "several" || message.kind === "ambiguous") return null;
  const { bot } = message;
  return (
    <View accessibilityLiveRegion="polite" className="flex-row items-center gap-2 px-4 pb-0.5 pt-3">
      <BotCharacter id={bot.agent.id} appearance={bot.appearance} size={16} />
      <Text className="min-w-0 flex-1 text-xs text-foreground-muted" numberOfLines={1}>
        <Text className="font-t3-medium text-xs text-foreground">
          {gt({
            context: "composer notice: the message being written will be sent to this bot",
          })`Goes to ${{ name: bot.agent.name }}`}
        </Text>
        {"  "}
        {gt`The answer comes here`}
      </Text>
    </View>
  );
}

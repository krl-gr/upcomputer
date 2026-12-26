import {
  Empty,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "../../../../apps/web/src/components/ui/empty.tsx";
import type { ExperimentalWebEmptyChatProps } from "../../../../apps/web/src/product/WebFeature.ts";
import { useStartReadyBot } from "./addReadyBots.ts";
import { BotAvatar, useBots } from "./botData.tsx";
import { readRememberedBotChats } from "./rememberedBotChats.ts";

/** A bot's chat before its first message: its face and name. An added ready bot starts here. */
export function BotEmptyChat({ environmentId, threadId, fallback }: ExperimentalWebEmptyChatProps) {
  const { bots, loaded } = useBots(environmentId);
  const bot = bots.find((item) => item.threadId === threadId);
  useStartReadyBot(environmentId, bot);
  if (bot === undefined) {
    // A reload knows the chat is a bot's before it knows which bot.
    const loadsBot = !loaded && readRememberedBotChats()[environmentId]?.includes(threadId);
    return loadsBot ? null : fallback;
  }
  return (
    <Empty size="compact" data-bot-empty-chat="">
      <EmptyMedia>
        <BotAvatar id={bot.agent.id} appearance={bot.appearance} state="idle" size={64} />
      </EmptyMedia>
      <EmptyHeader>
        <EmptyTitle>{bot.agent.name}</EmptyTitle>
      </EmptyHeader>
    </Empty>
  );
}

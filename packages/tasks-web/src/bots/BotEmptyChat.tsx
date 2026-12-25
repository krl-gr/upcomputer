import { useGT } from "gt-react";

import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "../../../../apps/web/src/components/ui/empty.tsx";
import type { ExperimentalWebEmptyChatProps } from "../../../../apps/web/src/product/WebFeature.ts";
import { BotAvatar, useBots } from "./botData.tsx";
import { useIsNewBotChat } from "./newBot.ts";
import { botIdOfChat } from "@t3tools/tasks-contracts/v1";

/** A bot's chat before its first message: who it is, and what a bot is for. */
export function BotEmptyChat({ environmentId, threadId, fallback }: ExperimentalWebEmptyChatProps) {
  const gt = useGT();
  const { bots, loaded } = useBots(environmentId);
  const isNew = useIsNewBotChat(environmentId, threadId);
  const bot = bots.find((item) => item.threadId === threadId);
  const id = bot?.agent.id ?? botIdOfChat(threadId);
  if (id === null || (bot === undefined && !isNew)) {
    // A saved bot's name comes with the list; a removed bot's chat is an ordinary one.
    return id !== null && !loaded ? null : fallback;
  }
  return (
    <Empty size="compact" data-bot-intro="">
      <EmptyMedia>
        <BotAvatar id={id} appearance={bot?.appearance} state="idle" size={64} />
      </EmptyMedia>
      <EmptyHeader>
        <EmptyTitle>{bot?.agent.name ?? gt`New bot`}</EmptyTitle>
        <EmptyDescription>
          {gt`A bot looks after one job, such as release notes or research, and remembers what you tell it.`}
        </EmptyDescription>
      </EmptyHeader>
    </Empty>
  );
}

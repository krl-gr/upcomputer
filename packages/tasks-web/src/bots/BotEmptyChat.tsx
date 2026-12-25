import { useEffect } from "react";
import { useNavigate } from "@tanstack/react-router";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { botIdOfChat, TaskAgentId } from "@t3tools/tasks-contracts/v1";
import { T, useGT, useMessages, Var } from "gt-react";

import { InlineButton } from "../../../../apps/web/src/components/ui/button.tsx";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "../../../../apps/web/src/components/ui/empty.tsx";
import {
  composerDraftHasUserContent,
  useComposerDraftStore,
} from "../../../../apps/web/src/composerDraftStore.ts";
import {
  useComposerShownModel,
  type ComposerShownModel,
} from "../../../../apps/web/src/composerFooter/composerShownModel.ts";
import { cn } from "../../../../apps/web/src/lib/utils.ts";
import type { ExperimentalWebEmptyChatProps } from "../../../../apps/web/src/product/WebFeature.ts";
import { useThreadShell } from "../../../../apps/web/src/state/entities.ts";
import { startReadyBot, useReadyBotWaits } from "./addReadyBots.ts";
import { BOT_MODEL_SECTION, BotAvatar, botPage, useBots } from "./botData.tsx";
import { useIsNewBotChat } from "./newBot.ts";
import { startAsReadyBot, useNewBotStart } from "./newBotStart.ts";
import { READY_BOT_STARTER, READY_BOTS, type ReadyBot } from "./readyBots.ts";

const NO_BOT = TaskAgentId.make("none");

/**
 * A bot's chat before its first message: who it is, what a bot is for and its model. A new bot's
 * also offers ready bots to start with. One added from the sidebar's card starts as it opens.
 */
export function BotEmptyChat({
  environmentId,
  threadId,
  fallback,
  onSend,
}: ExperimentalWebEmptyChatProps) {
  const m = useMessages();
  const gt = useGT();
  const { bots, loaded } = useBots(environmentId);
  const isNew = useIsNewBotChat(environmentId, threadId);
  const bot = bots.find((item) => item.threadId === threadId);
  const id = bot?.agent.id ?? botIdOfChat(threadId);
  const start = useNewBotStart(id ?? NO_BOT);
  const model = useComposerShownModel(environmentId, threadId);
  const canStart = model?.kind === "model" && model.name !== null && model.available;
  const waits = useReadyBotWaits(id ?? NO_BOT);
  const written = useIsWritten(environmentId, threadId);
  const thread = useThreadShell(scopeThreadRef(environmentId, threadId));
  const starts =
    bot !== undefined &&
    waits &&
    canStart &&
    !written &&
    onSend !== undefined &&
    thread?.latestUserMessageAt === null;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- opening the chat is what sends the added bot's first message
  useEffect(() => {
    if (!starts || id === null) return;
    // The composer takes over the chat's draft in this same commit; the message goes after it.
    const timer = setTimeout(() => {
      void startReadyBot(scopeThreadRef(environmentId, threadId), id, () =>
        onSend?.(m(READY_BOT_STARTER)),
      );
    }, 0);
    return () => clearTimeout(timer);
  }, [starts, id, environmentId, threadId, onSend, m]);
  if (id === null || (bot === undefined && !isNew)) {
    // A saved bot's name comes with the list; a removed bot's chat is an ordinary one.
    return id !== null && !loaded ? null : fallback;
  }
  return (
    <div className="@container/bot-intro max-h-full w-full overflow-y-auto" data-bot-intro="">
      <Empty size="compact">
        <EmptyMedia>
          <BotAvatar
            id={id}
            appearance={bot ? bot.appearance : start.look}
            state="idle"
            size={64}
          />
        </EmptyMedia>
        <EmptyHeader>
          <EmptyTitle>{bot?.agent.name ?? m(start.name)}</EmptyTitle>
          <EmptyDescription>
            {gt`A bot looks after one job and remembers what you tell it.`}
          </EmptyDescription>
          <BotModelHint environmentId={environmentId} botId={id} model={model} />
        </EmptyHeader>
        {bot === undefined && canStart && onSend ? (
          <ReadyBots
            environmentId={environmentId}
            threadId={threadId}
            onPick={(ready) => {
              startAsReadyBot(id, ready);
              onSend(m(READY_BOT_STARTER));
            }}
          />
        ) : null}
      </Empty>
    </div>
  );
}

/** Whether something waits in the chat's composer. */
function useIsWritten(environmentId: EnvironmentId, threadId: ThreadId): boolean {
  return useComposerDraftStore((store) =>
    composerDraftHasUserContent(store.getComposerDraft(scopeThreadRef(environmentId, threadId))),
  );
}

/** The model the bot's next message goes to, and the way to change it. */
function BotModelHint({
  environmentId,
  botId,
  model,
}: {
  readonly environmentId: EnvironmentId;
  readonly botId: TaskAgentId;
  readonly model: ComposerShownModel | null;
}) {
  const navigate = useNavigate();
  const openModel = () => void navigate(botPage(environmentId, { bot: botId }, BOT_MODEL_SECTION));
  return (
    <EmptyDescription data-bot-model-hint="">
      {model === null ? (
        // Holds the line, so the bot does not move once the model is known.
        "\u00a0"
      ) : model.kind === "none" ? (
        <T>This bot has no model yet, because no agent is ready.</T>
      ) : model.name === null ? (
        <T>
          This bot has no model yet. To choose one, go to{" "}
          <InlineButton onClick={openModel}>its settings</InlineButton>.
        </T>
      ) : model.available && model.defaultOf !== null ? (
        <T>
          This bot is on the default model of <Var>{model.defaultOf}</Var>. To change it, go to{" "}
          <InlineButton onClick={openModel}>its settings</InlineButton>.
        </T>
      ) : model.available ? (
        <T>
          This bot is on <Var>{model.name}</Var>. To change it, go to{" "}
          <InlineButton onClick={openModel}>its settings</InlineButton>.
        </T>
      ) : (
        <T>
          This bot's model, <Var>{model.name}</Var>, is not available now. To choose another, go to{" "}
          <InlineButton onClick={openModel}>its settings</InlineButton>.
        </T>
      )}
    </EmptyDescription>
  );
}

/** Bots to start with in one click. They leave their place empty while something is written. */
function ReadyBots({
  environmentId,
  threadId,
  onPick,
}: {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
  readonly onPick: (bot: ReadyBot) => void;
}) {
  const gt = useGT();
  const m = useMessages();
  const written = useIsWritten(environmentId, threadId);
  return (
    <div className={cn("mt-4 w-full", written && "invisible")} data-ready-bots="">
      <p className="mb-2 text-xs text-muted-foreground">{gt`Or start with a ready bot`}</p>
      <div
        role="group"
        aria-label={gt`Ready bots`}
        className={cn(
          "mx-auto grid max-w-md gap-1 @lg/bot-intro:max-w-lg @lg/bot-intro:grid-cols-2",
          READY_BOTS.length > 4 && "@3xl/bot-intro:max-w-3xl @3xl/bot-intro:grid-cols-3",
        )}
      >
        {READY_BOTS.map((bot) => (
          <button
            key={bot.id}
            type="button"
            data-ready-bot={bot.id}
            className="flex min-w-0 cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-left outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
            onClick={() => onPick(bot)}
          >
            <span className="flex size-8 shrink-0 items-center justify-center">
              <BotAvatar
                id={bot.id}
                appearance={{ ...bot.look, accessory: "none" }}
                state="idle"
                size={26}
              />
            </span>
            <span className="grid min-w-0">
              <span className="truncate text-[0.8125rem] font-medium">{m(bot.name)}</span>
              <span className="text-xs text-muted-foreground">{m(bot.line)}</span>
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

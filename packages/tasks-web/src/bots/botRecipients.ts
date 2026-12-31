import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { type Bot, BOTS_RPC_METHODS } from "@t3tools/tasks-contracts/v1";
import { addressableBots } from "@t3tools/tasks-client/bots/bots";
import { sameComposerRecipientName } from "@t3tools/tasks-client/composerRecipients";
import { type ComponentType, createElement } from "react";
import { cn, newMessageId } from "../../../../apps/web/src/lib/utils.ts";
import { readProject } from "../../../../apps/web/src/state/entities.ts";
import {
  readExperimentalFeatureRpcPermission,
  subscribeExperimentalFeatureRpcPermission,
} from "../../../../apps/web/src/extensionApi.ts";
import type {
  ExperimentalWebComposerRecipient,
  ExperimentalWebComposerRecipientContext,
  ExperimentalWebThreadAccessoryProps,
} from "../../../../apps/web/src/product/WebFeature.ts";
import {
  readTasksWebAccess,
  readTasksWebClient,
  subscribeTasksWebAccess,
} from "../environmentApi.ts";
import { BotAvatar, readShownBots, subscribeBots } from "./botData.tsx";

export { addressableBots };

/**
 * Follows the environment's bot list and mention permission while a composer is open, so `@`
 * offers the bots with the sidebar closed or showing other computers, and reacts when session
 * scopes settle. The list is the one the Bots section shares.
 */
export function subscribeBotRecipients(environmentId: EnvironmentId, onChange: () => void) {
  let stopBots: (() => void) | undefined;
  const sync = (notify: boolean) => {
    const canRead = readTasksWebAccess(environmentId).canReadAgents;
    if (canRead && stopBots === undefined) stopBots = subscribeBots(environmentId, onChange);
    if (!canRead && stopBots !== undefined) {
      stopBots();
      stopBots = undefined;
    }
    if (notify) onChange();
  };
  const stopAccess = subscribeTasksWebAccess(() => sync(true));
  const stopPermission = subscribeExperimentalFeatureRpcPermission(
    environmentId,
    BOTS_RPC_METHODS.mention,
    onChange,
  );
  sync(false);
  return () => {
    stopAccess();
    stopPermission();
    stopBots?.();
  };
}

/** The name of the bot whose own chat this is, by the bot list as last shown. */
export function readBotChatName({ environmentId, threadId }: ExperimentalWebThreadAccessoryProps) {
  return readShownBots(environmentId)?.find((bot) => bot.threadId === threadId)?.agent.name ?? null;
}

const faces = new Map<string, ComponentType<{ readonly className?: string }>>();

/** The bot's avatar as an icon: one component per look, so a new list does not remount it. */
function botFace({ agent, appearance }: Bot) {
  const key = JSON.stringify([agent.id, appearance]);
  let face = faces.get(key);
  if (face === undefined) {
    face = ({ className }) =>
      createElement(
        "span",
        { className: cn("inline-flex shrink-0 items-center justify-center", className) },
        createElement(BotAvatar, { id: agent.id, appearance, state: "idle", size: 20 }),
      );
    faces.set(key, face);
  }
  return face;
}

/**
 * Reads the shared bot list, so typing `@` needs no request. The message
 * goes to the bot's chat, queued behind a busy turn, and the server posts the bot's reply back
 * in the chat it was sent from.
 */
export function botComposerRecipients({
  environmentId,
  threadId,
}: ExperimentalWebComposerRecipientContext): ReadonlyArray<ExperimentalWebComposerRecipient> {
  if (
    !readTasksWebAccess(environmentId).canReadAgents ||
    !readExperimentalFeatureRpcPermission(environmentId, BOTS_RPC_METHODS.mention)
  ) {
    return [];
  }
  const bots = addressableBots(readShownBots(environmentId) ?? [], threadId);
  const sharesName = (bot: Bot) =>
    bots.some(
      (other) =>
        other.agent.id !== bot.agent.id &&
        sameComposerRecipientName(other.agent.name, bot.agent.name),
    );
  return bots.map((bot) => ({
    id: bot.agent.id,
    name: bot.agent.name,
    description: sharesName(bot)
      ? readProject({ environmentId, projectId: bot.projectId })?.title
      : undefined,
    icon: botFace(bot),
    chatThreadId: bot.threadId,
    send: (text) =>
      readTasksWebClient(environmentId).bots.mention({
        agentId: bot.agent.id,
        threadId: threadId ?? bot.threadId,
        messageId: newMessageId(),
        text,
      }),
    open: ({ navigate }) =>
      void navigate({
        to: "/$environmentId/$threadId",
        params: { environmentId, threadId: bot.threadId },
      }),
  }));
}

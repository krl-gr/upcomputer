import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { ScopedProjectRef } from "@t3tools/contracts/environment";
import type { BotList } from "@t3tools/tasks-client/bots/botList";
import type { TasksWebAvailability } from "@t3tools/tasks-client/rpc";
import { activeBots, addressableBots, withoutBotCopies } from "@t3tools/tasks-client/bots/bots";
import {
  botTaskRunRequest,
  botTaskRunRequestStatus,
  botTaskStatus,
  topBotStatus,
  type BotStatusCandidate,
} from "@t3tools/tasks-client/bots/botStatus";
import {
  composerRecipientMention,
  matchComposerRecipients,
  parseComposerRecipientMessage,
  sameComposerRecipientName,
} from "@t3tools/tasks-client/composerRecipients";
import { botMemoryContext, type Bot, type BotMemory } from "@t3tools/tasks-contracts/v1";

import { scopedThreadKey } from "../../lib/scopedEntities";
import {
  resolveThreadListRowStatus,
  threadHasUnseenCompletion,
} from "@t3tools/client-runtime/state/thread-list";

/** One computer's bots, or where its list stands. */
export type BotSection =
  | { readonly environmentId: EnvironmentId; readonly state: "loading" }
  | { readonly environmentId: EnvironmentId; readonly state: "failed" }
  | {
      readonly environmentId: EnvironmentId;
      readonly state: "ready";
      readonly bots: ReadonlyArray<Bot>;
      /** Shown from the phone's saved copy until the computer's list loads; not to edit from. */
      readonly saved?: true;
    };

/**
 * A computer's part of the Bots section. A computer without Tasks, or whose server predates
 * bots, has none; a list that loaded once keeps showing through a later failure. Until the list
 * loads, and while the computer is away, the bots saved on the phone stand in for it; a computer
 * away with none saved has no section.
 */
export function botSectionOf(
  environmentId: EnvironmentId,
  availability: TasksWebAvailability,
  list: BotList,
  known: { readonly saved?: ReadonlyArray<Bot> | null; readonly connected?: boolean } = {},
): BotSection | null {
  if (availability === "unavailable" || list.unsupported) return null;
  if (list.loaded) return { environmentId, state: "ready", bots: list.bots };
  if (known.saved) return { environmentId, state: "ready", bots: known.saved, saved: true };
  if (known.connected === false) return null;
  if (availability === "failed" || (availability === "enabled" && list.failed))
    return { environmentId, state: "failed" };
  return { environmentId, state: "loading" };
}

/**
 * Where New bot goes: the first computer shown that is connected, since one that is away cannot
 * take the new bot; the first shown when none is.
 */
export function newBotEnvironmentId(
  sections: ReadonlyArray<BotSection>,
  environments: ReadonlyArray<{
    readonly environmentId: EnvironmentId;
    readonly connectionState: string;
  }>,
): EnvironmentId | null {
  const connected = sections.find((section) =>
    environments.some(
      (environment) =>
        environment.environmentId === section.environmentId &&
        environment.connectionState === "connected",
    ),
  );
  return (connected ?? sections[0])?.environmentId ?? null;
}

export interface ShownBot {
  readonly environmentId: EnvironmentId;
  readonly bot: Bot;
}

/**
 * The bots the Chats list shows: those not archived, in the chosen project when one is chosen,
 * whose name matches the search. A shared bot shows once, from a connected computer if one has it.
 */
export function shownBots(
  sections: ReadonlyArray<BotSection>,
  filter: {
    readonly projectRefs: ReadonlyArray<ScopedProjectRef> | null;
    readonly query: string;
    readonly connected?: (environmentId: EnvironmentId) => boolean;
  },
): ReadonlyArray<ShownBot> {
  const query = filter.query.trim().toLocaleLowerCase();
  const shown = sections.flatMap((section) =>
    section.state !== "ready"
      ? []
      : activeBots(section.bots)
          .filter(
            (bot) =>
              (filter.projectRefs === null ||
                filter.projectRefs.some(
                  (ref) =>
                    ref.environmentId === section.environmentId && ref.projectId === bot.projectId,
                )) &&
              (query === "" || bot.agent.name.toLocaleLowerCase().includes(query)),
          )
          .map((bot) => ({ environmentId: section.environmentId, bot })),
  );
  return withoutBotCopies(shown, ({ environmentId }) => filter.connected?.(environmentId) ?? true);
}

/** The bot chats of the loaded lists, which Chats leaves to the Bots section as the desktop does. */
export function botChatKeys(sections: ReadonlyArray<BotSection>): ReadonlySet<string> {
  return new Set(
    sections.flatMap((section) =>
      section.state === "ready"
        ? section.bots.map((bot) => scopedThreadKey(section.environmentId, bot.threadId))
        : [],
    ),
  );
}

type BotChatShell = Parameters<typeof resolveThreadListRowStatus>[0] &
  Pick<EnvironmentThreadShell, "interactionMode" | "hasActionableProposedPlan">;

/** The bot chat's status as its thread row shows it; a reply reads Completed until it is opened. */
export function botChatStatus(chat: BotChatShell | null): BotStatusCandidate | null {
  if (!chat) return null;
  const status = resolveThreadListRowStatus(chat);
  // A connection state is the environment's, not the bot's.
  if (status === "connecting" || status === "reconnecting" || status === "offline") return null;
  if (status !== "ready") return { kind: status, detail: null };
  if (chat.interactionMode === "plan" && chat.hasActionableProposedPlan)
    return { kind: "input", detail: "planReview" };
  return threadHasUnseenCompletion(chat) ? { kind: "done", detail: null } : null;
}

/**
 * The bot's one status, as the desktop's Bots section decides it: its chat, its latest
 * background task, and any task from its chat that waits for the user.
 */
export function botStatusOf(
  bot: Bot,
  shell: (threadId: ThreadId) => EnvironmentThreadShell | null,
): BotStatusCandidate | null {
  const chat = shell(bot.threadId);
  const run = bot.latestTaskRun;
  return topBotStatus(
    botChatStatus(chat),
    botTaskStatus(run?.status, run ? shell(run.threadId) : null, {
      completedAt: run?.completedAt,
      lastVisitedAt: chat?.lastVisitedAt,
    }),
    botTaskRunRequestStatus(botTaskRunRequest((bot.activeTaskRunThreadIds ?? []).map(shell))),
  );
}

interface MentionableBot {
  readonly id: string;
  readonly name: string;
  readonly bot: Bot;
}

const mentionable = (bots: ReadonlyArray<Bot>, threadId: ThreadId): MentionableBot[] =>
  addressableBots(bots, threadId).map((bot) => ({ id: bot.agent.id, name: bot.agent.name, bot }));

/** The bots an `@` query in this thread's composer offers, best match first. */
export function matchMentionBots(
  bots: ReadonlyArray<Bot>,
  threadId: ThreadId,
  query: string,
): ReadonlyArray<Bot> {
  return matchComposerRecipients(mentionable(bots, threadId), query).map(({ bot }) => bot);
}

/** The other bots this thread's `@Name` could mean, since bot names need not be unique. */
export const botsSharingName = (bot: Bot, bots: ReadonlyArray<Bot>, threadId: ThreadId) =>
  addressableBots(bots, threadId).filter(
    (other) =>
      other.agent.id !== bot.agent.id &&
      sameComposerRecipientName(other.agent.name, bot.agent.name),
  );

/**
 * What the composer writes for a bot picked from the `@` menu: its name, or its id when another
 * bot here shares the name, so the message reaches the bot that was picked.
 */
export const botMentionText = (bot: Bot, bots: ReadonlyArray<Bot>, threadId: ThreadId) =>
  composerRecipientMention(
    botsSharingName(bot, bots, threadId).length > 0 ? bot.agent.id : bot.agent.name,
  );

const mentionsById = (draft: string, bot: Bot) => {
  const text = draft.normalize("NFC");
  return [bot.agent.id, `"${bot.agent.id}"`].some((key) => text.includes(`@${key}`));
};

export type BotMentionMessage =
  | { readonly kind: "send"; readonly bot: Bot; readonly text: string }
  | { readonly kind: "empty"; readonly bot: Bot }
  | { readonly kind: "attachments"; readonly bot: Bot }
  | { readonly kind: "several"; readonly bots: ReadonlyArray<Bot> }
  /** A typed `@Name` that more than one bot answers to. */
  | { readonly kind: "ambiguous"; readonly bot: Bot };

/**
 * Where a draft goes: to the bot whose `@Name` opens it, as on the desktop, or to this thread
 * (null). A message to a bot is text only and names one bot.
 */
export function botMentionMessage(input: {
  readonly draft: string;
  readonly hasAttachments: boolean;
  readonly bots: ReadonlyArray<Bot>;
  readonly threadId: ThreadId;
}): BotMentionMessage | null {
  const message = parseComposerRecipientMessage(
    input.draft,
    mentionable(input.bots, input.threadId),
  );
  if (message === null) return null;
  if ("recipients" in message)
    return { kind: "several", bots: message.recipients.map(({ bot }) => bot) };
  const { bot } = message.recipient;
  if (
    botsSharingName(bot, input.bots, input.threadId).length > 0 &&
    !mentionsById(input.draft, bot)
  )
    return { kind: "ambiguous", bot };
  if (input.hasAttachments) return { kind: "attachments", bot };
  if (message.text === "") return { kind: "empty", bot };
  return { kind: "send", bot, text: message.text };
}

/** A bot's memory as its turns see it: your entries, then the bot's, each newest first. */
export const orderedBotMemory = (memories: ReadonlyArray<BotMemory>) =>
  botMemoryContext(memories).entries;

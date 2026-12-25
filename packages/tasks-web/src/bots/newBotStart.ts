import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { DEFAULT_BOT_INSTRUCTIONS, newBotAppearance } from "@t3tools/tasks-client/bots/botForm";
import {
  BotAppearance,
  botIdOfChat,
  defaultBotAppearance,
  type Bot,
  type TaskAgentId,
} from "@t3tools/tasks-contracts/v1";
import { msg } from "gt-react";
import * as Schema from "effect/Schema";

import { useComposerDraftStore } from "../../../../apps/web/src/composerDraftStore.ts";
import {
  readLocalStorageValue,
  useLocalStorage,
  writeLocalStorageValue,
} from "../../../../apps/web/src/hooks/useLocalStorage.ts";
import { READY_BOTS, type ReadyBot } from "./readyBots.ts";

/*
 * What a new bot starts as: its look, chosen when its chat opens, and the ready bot picked there.
 * Kept here beside its unsent draft until its computer has the bot.
 */
const STORAGE_KEY = "upcomputer:new-bots";
const StoredStarts = Schema.Record(
  Schema.String,
  Schema.Struct({ look: BotAppearance, readyBot: Schema.optional(Schema.String) }),
);
type StoredStarts = typeof StoredStarts.Type;
const NO_STARTS: StoredStarts = {};
// With storage full or blocked, the start still holds until a reload.
const KEEP = { keepRejected: true };

export interface NewBotStart {
  /** `msg` copy: show it through `m()`. */
  readonly name: string;
  readonly look: BotAppearance;
  readonly instructions: string;
}

function startOf(starts: StoredStarts, id: TaskAgentId): NewBotStart {
  const stored = starts[id];
  const ready = READY_BOTS.find((bot) => bot.id === stored?.readyBot);
  return {
    name: ready?.name ?? msg("New bot"),
    look: stored?.look ?? defaultBotAppearance(id),
    instructions: ready?.instructions ?? DEFAULT_BOT_INSTRUCTIONS,
  };
}

export const readNewBotStart = (id: TaskAgentId): NewBotStart =>
  startOf(readLocalStorageValue(STORAGE_KEY, NO_STARTS, StoredStarts), id);

export function useNewBotStart(id: TaskAgentId): NewBotStart {
  const [starts] = useLocalStorage(STORAGE_KEY, NO_STARTS, StoredStarts);
  return startOf(starts, id);
}

/** Makes the unsaved new bot this ready one; its first message then creates it so. */
export function startAsReadyBot(id: TaskAgentId, ready: ReadyBot): void {
  const look: BotAppearance = { ...ready.look, accessory: "none" };
  writeLocalStorageValue(
    STORAGE_KEY,
    (starts) => ({ ...starts, [id]: { look, readyBot: ready.id } }),
    NO_STARTS,
    StoredStarts,
    KEEP,
  );
}

/**
 * Chooses the look of a new bot that has none yet, unlike the bots the sidebar's computers have
 * and the other new ones. Starts of bots saved or discarded since are dropped.
 */
export function chooseNewBotLook(
  id: TaskAgentId,
  lists: ReadonlyArray<{
    readonly environmentId: EnvironmentId;
    readonly bots: ReadonlyArray<Bot>;
  }>,
  isCreating: (id: TaskAgentId) => boolean,
): void {
  const saved = lists.flatMap(({ bots }) => bots);
  const savedIds = new Set<string>(saved.map((bot) => bot.agent.id));
  const drafts = new Set<string | null>(
    Object.values(useComposerDraftStore.getState().draftThreadsByThreadKey).map((session) =>
      botIdOfChat(session.threadId),
    ),
  );
  writeLocalStorageValue(
    STORAGE_KEY,
    (starts) => {
      const others = Object.fromEntries(
        Object.entries(starts).filter(
          ([other]) =>
            other !== id &&
            !savedIds.has(other) &&
            (drafts.has(other) || isCreating(other as TaskAgentId)),
        ),
      );
      const used = [
        ...saved.map((bot) => bot.appearance ?? defaultBotAppearance(bot.agent.id)),
        ...Object.values(others).map((start) => start.look),
      ];
      return { ...others, [id]: starts[id] ?? { look: newBotAppearance(used) } };
    },
    NO_STARTS,
    StoredStarts,
    KEEP,
  );
}

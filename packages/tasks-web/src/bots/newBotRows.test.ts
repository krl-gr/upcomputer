import { EnvironmentId, ProjectId } from "@t3tools/contracts/baseSchemas";
import { botChatThreadId, TaskAgentId } from "@t3tools/tasks-contracts/v1";
import { describe, expect, it } from "vite-plus/test";

import { DraftId } from "../../../../apps/web/src/composerDraftStore.ts";
import { shownNewBots, type NewBot } from "./newBotRows.ts";

const environmentId = EnvironmentId.make("mac");
const kite = ProjectId.make("kite");

function newBot(name: string, written: boolean): NewBot {
  const botId = TaskAgentId.make(`bot:${name}`);
  return {
    draftId: DraftId.make(name),
    environmentId,
    projectId: kite,
    threadId: botChatThreadId(botId),
    botId,
    written,
  };
}

const untouched = newBot("untouched", false);
const written = newBot("written", true);

const shown = (input: Partial<Parameters<typeof shownNewBots>[0]>) =>
  shownNewBots({
    newBots: [untouched, written],
    lists: [{ environmentId, bots: [] }],
    scope: null,
    isOpen: () => false,
    ...input,
  }).map((bot) => bot.draftId);

describe("shownNewBots", () => {
  // Threads leaves these drafts out, so a row missing here is text nobody can reach.
  it("keeps a new bot left with text and drops one left untouched", () => {
    expect(shown({})).toEqual(["written"]);
    expect(shown({ isOpen: (bot) => bot === untouched })).toEqual(["untouched", "written"]);
    expect(shown({ scope: [{ environmentId, projectId: kite }] })).toEqual(["written"]);
    expect(shown({ scope: [{ environmentId, projectId: ProjectId.make("site") }] })).toEqual([]);
  });

  it("hands the row over to the saved bot", () => {
    const lists = [{ environmentId, bots: [{ agent: { id: written.botId } }] }];
    expect(shown({ lists, isOpen: () => true })).toEqual(["untouched"]);
  });
});

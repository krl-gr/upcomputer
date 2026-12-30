import { ThreadId } from "@t3tools/contracts/baseSchemas";
import { TaskAgentId } from "@t3tools/tasks-contracts/v1";
import { describe, expect, it } from "vite-plus/test";
import { canBecomeBotChat, withoutBotCopies } from "./bots.ts";

const id = ThreadId.make("thread-chat");
const chat: Parameters<typeof canBecomeBotChat>[0] = {
  id,
  sidebarHidden: false,
  archivedAt: null,
  deletedAt: null,
  lineage: { parentThreadId: null, relationshipToParent: null, rootThreadId: id },
};

describe("turning a chat into a bot", () => {
  it("is offered for an ordinary chat, busy or not", () => {
    expect(canBecomeBotChat(chat, [])).toBe(true);
  });

  it("is not offered for chats the server always refuses", () => {
    expect(canBecomeBotChat({ ...chat, sidebarHidden: true }, [])).toBe(false);
    expect(canBecomeBotChat({ ...chat, archivedAt: "2026-10-23T10:00:00.000Z" }, [])).toBe(false);
    expect(
      canBecomeBotChat(
        {
          ...chat,
          lineage: { ...chat.lineage, parentThreadId: id, relationshipToParent: "subagent" },
        },
        [],
      ),
    ).toBe(false);
    expect(canBecomeBotChat(chat, [{ threadId: chat.id }])).toBe(false);
    expect(
      canBecomeBotChat(chat, [
        {
          threadId: ThreadId.make("bot-chat"),
          latestTaskRun: { threadId: chat.id, status: "completed" },
        },
      ]),
    ).toBe(false);
  });
});

describe("a shared bot's copies", () => {
  const copy = (environmentId: string, at: string | null, shared = true) => ({
    environmentId,
    bot: {
      shared,
      agent: { id: TaskAgentId.make("bot:nova") },
      lastMessage: at === null ? null : { role: "user" as const, text: "", at },
    },
  });
  const desktop = copy("desktop", "2026-12-30T10:00:00.000Z");
  const laptop = copy("laptop", "2026-12-30T09:00:00.000Z");
  const shown = (...input: Parameters<typeof withoutBotCopies>) =>
    withoutBotCopies(...input).map(({ environmentId }) => environmentId);

  it("show as one bot, where it was used last among the computers in reach", () => {
    expect(shown([laptop, copy("new", null), desktop])).toEqual(["desktop"]);
    expect(shown([laptop, desktop], ({ environmentId }) => environmentId !== "desktop")).toEqual([
      "laptop",
    ]);
  });

  it("show each on its own once the bot is not shared", () => {
    expect(shown([copy("laptop", null, false), copy("desktop", null, false)])).toEqual([
      "laptop",
      "desktop",
    ]);
  });
});

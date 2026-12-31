import { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { TasksWebRpcRequest } from "@t3tools/tasks-client/rpc";
import { expect, it, vi } from "vite-plus/test";

import { __setTasksServerForTests } from "../environmentApi.ts";
import { taskTabMenuActions } from "./taskTabMenu.ts";

const environmentId = EnvironmentId.make("task-tab-menu");
const chat = { environmentId, threadId: ThreadId.make("chat") };
const labels = async (taskId: string) =>
  (await taskTabMenuActions(`${environmentId}:${taskId}`, chat)).map((action) => action.label);

it("offers a task's source thread when it is another chat, and asks for it once", async () => {
  const sources: Record<string, string | null> = { "from-bot": "bot-chat", "from-here": "chat" };
  const asked: string[] = [];
  const answer = ({ id }: { readonly id?: string }) => {
    if (id !== undefined) asked.push(id);
    return { id, sourceThreadId: id === undefined ? null : (sources[id] ?? null) };
  };
  // Answers in place of the effect that a real client returns for each method.
  const client = new Proxy({}, { get: () => answer });
  const server: TasksWebRpcRequest = async (execute) => execute(client as never) as never;
  using _server = __setTasksServerForTests(server);

  // Until the computer's Tasks answer, a read fails; the next menu asks again.
  await vi.waitFor(async () => expect(await labels("from-bot")).toEqual(["Open source thread"]));
  expect(await labels("from-bot")).toEqual(["Open source thread"]);
  expect(asked).toEqual(["from-bot"]);

  expect(await labels("from-here")).toEqual([]);
  expect(await labels("no-source")).toEqual([]);
});

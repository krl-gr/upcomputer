import type { AssistantCitation } from "@t3tools/contracts/assistantCitations";
import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { serializeAssistantCitation } from "@t3tools/shared/assistantCitations";
import { describe, expect, it } from "vite-plus/test";

import { promptQuotesPassage } from "./promptQuotesPassage.ts";

const environmentId = EnvironmentId.make("environment-1");

describe("whether a prompt already quotes a passage", () => {
  const passage: AssistantCitation = {
    version: 1,
    environmentId,
    taskId: "task-1",
    taskTitle: "Undo notice",
    text: "A. Tile",
    start: 10,
    end: 17,
    prefix: "Pick one: ",
    suffix: " B. Banner",
  };
  const quote = (citation: AssistantCitation) => `${serializeAssistantCitation(citation)} `;

  it.each([
    { name: "an empty prompt", prompt: "", expected: false },
    {
      name: "the passage with the same comment",
      prompt: quote({ ...passage, comment: "ok" }),
      expected: true,
    },
    {
      name: "the passage with a comment the person changed",
      prompt: `Thanks. ${quote({ ...passage, comment: "ok, but keep undo" })}`,
      expected: true,
    },
    { name: "the passage without a comment", prompt: quote(passage), expected: true },
    {
      name: "another passage of the same task",
      prompt: quote({ ...passage, text: "B. Banner", start: 18, end: 27 }),
      expected: false,
    },
    {
      name: "the same text from another task",
      prompt: quote({ ...passage, taskId: "task-2" }),
      expected: false,
    },
  ])("$name: $expected", ({ prompt, expected }) => {
    expect(promptQuotesPassage(prompt, { ...passage, comment: "ok" })).toBe(expected);
  });
});

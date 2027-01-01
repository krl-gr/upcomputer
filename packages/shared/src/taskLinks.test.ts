import { describe, expect, it } from "vite-plus/test";

import { parseAssistantCitationHref } from "./assistantCitations.ts";
import { parseTaskLinkHref, taskMarkdownLink } from "./taskLinks.ts";
import { threadLinkLabelText } from "./threadLinks.ts";

const hrefOf = (link: string) => link.slice(link.lastIndexOf("](") + 2, -1);

describe("task links", () => {
  it("names the task by its title, its computer and its id, and reads back", () => {
    const task = { environmentId: "environment-box", taskId: "task-1" };
    const link = taskMarkdownLink({ ...task, title: "Пост: Worker Tasks" });
    expect(link).toBe("[Пост: Worker Tasks](t3-citation://v1/environment-box/task/task-1)");
    expect(parseTaskLinkHref(hrefOf(link))).toEqual(task);
  });

  it("keeps markup in a title and separators in an id from breaking the link", () => {
    const task = { environmentId: "a/b", taskId: "bot-task:dev:(1)?#" };
    const title = "Fix [draft] `search_index` *now*";
    const link = taskMarkdownLink({ ...task, title });
    expect(parseTaskLinkHref(hrefOf(link))).toEqual(task);
    expect(hrefOf(link)).not.toMatch(/[()\s]/);
    expect(threadLinkLabelText(link.slice(1, link.lastIndexOf("](")))).toBe(title);
  });

  it("leaves quotes and other links to their own readers", () => {
    const quote =
      "t3-citation://v1/a/task/t?text=quote&start=0&end=5&prefix=&suffix=&title=Fix+the+build";
    expect(parseAssistantCitationHref(quote)).not.toBeNull();
    for (const href of [
      quote,
      "t3-citation://v1/a/thread/message",
      "t3-citation://v1/a/task/",
      "t3-citation://v1/a/task/%",
      "t3-thread://v2/a/task",
      "https://example.com/t3-citation://v1/a/task/t",
    ]) {
      expect(parseTaskLinkHref(href)).toBeNull();
    }
    expect(parseAssistantCitationHref("t3-citation://v1/a/task/t")).toBeNull();
  });
});

import {
  ASSISTANT_CITATION_MAX_TEXT_LENGTH,
  ASSISTANT_CITATION_TASK_TITLE_LENGTH,
  type AssistantCitation,
  isTaskOutputCitation,
  TaskOutputCitation,
} from "@t3tools/contracts/assistantCitations";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import { splitsSurrogatePair } from "./assistantCitations.ts";

const decodeTaskOutputCitation = Schema.decodeOption(TaskOutputCitation);

function clipPreservingSurrogatePair(value: string, maxLength: number): string {
  if (value.length <= maxLength) return value;
  const end = splitsSurrogatePair(value, maxLength) ? maxLength - 1 : maxLength;
  return value.slice(0, end);
}

/** A whole task quoted by its title, as a task dragged to a composer is. */
export function taskTitleCitation(task: {
  readonly environmentId: string;
  readonly taskId: string;
  readonly title: string;
}): TaskOutputCitation | null {
  const title = task.title.trim();
  const text = clipPreservingSurrogatePair(title, ASSISTANT_CITATION_MAX_TEXT_LENGTH);
  return Option.getOrNull(
    decodeTaskOutputCitation({
      version: 1,
      environmentId: task.environmentId,
      taskId: task.taskId,
      taskTitle: clipPreservingSurrogatePair(title, ASSISTANT_CITATION_TASK_TITLE_LENGTH),
      text,
      start: 0,
      end: text.length,
      prefix: "",
      suffix: "",
    }),
  );
}

const flat = (text: string) => text.replace(/\s+/g, " ");

/** Whether a citation quotes a whole task by its title, not a passage of its output. */
export function isTaskTitleCitation(citation: AssistantCitation): boolean {
  return (
    isTaskOutputCitation(citation) &&
    citation.prefix === "" &&
    citation.suffix === "" &&
    flat(citation.text) === flat(citation.taskTitle)
  );
}

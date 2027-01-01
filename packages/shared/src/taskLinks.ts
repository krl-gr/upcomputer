import {
  TASK_CITATION_SOURCE,
  CITATION_HREF_PREFIX,
  encodePathPart,
} from "./assistantCitations.ts";
import { linkLabel } from "./threadLinks.ts";

/**
 * A link to a whole task, named by its title. The address is a task quote's without the quote,
 * so it stays short enough for an agent to repeat: a quote writes the title into it twice,
 * percent-encoded.
 */
export interface TaskLink {
  readonly environmentId: string;
  readonly taskId: string;
}

const TASK_LINK = new RegExp(
  `^${CITATION_HREF_PREFIX}([^/?#\\s]+)/${TASK_CITATION_SOURCE}/([^/?#\\s]+)$`,
);

/** The link an agent puts in a reply or a task: `[Fix the build](t3-citation://v1/<computer>/task/<id>)`. */
export function taskMarkdownLink(task: TaskLink & { readonly title: string }): string {
  const path = [task.environmentId, TASK_CITATION_SOURCE, task.taskId].map(encodePathPart);
  return `[${linkLabel(task.title) || task.taskId}](${CITATION_HREF_PREFIX}${path.join("/")})`;
}

export function parseTaskLinkHref(href: string): TaskLink | null {
  const [, environmentId, taskId] = TASK_LINK.exec(href) ?? [];
  if (environmentId === undefined || taskId === undefined) return null;
  try {
    return { environmentId: decodeURIComponent(environmentId), taskId: decodeURIComponent(taskId) };
  } catch {
    return null;
  }
}

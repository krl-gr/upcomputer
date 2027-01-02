import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { type TaskLink, taskMarkdownLink } from "@t3tools/shared/taskLinks";
import { Link } from "@tanstack/react-router";
import { useGT } from "gt-react";
import { ListTodoIcon } from "lucide-react";

import { ContextChip, ContextChipLabel } from "../../../../apps/web/src/components/ContextChip.tsx";
import { useOpenTask } from "./openTask.ts";

/** A task link in a reply, a task or a note: the title it was written with, opening the task. */
export function TaskMarkdownLink(props: { readonly link: TaskLink; readonly label: string }) {
  const gt = useGT();
  const { linkProps } = useOpenTask();
  const { environmentId, taskId } = props.link;
  const title = props.label || taskId;
  return (
    <ContextChip
      kind="thread"
      render={<Link {...linkProps(EnvironmentId.make(environmentId), taskId)} draggable={false} />}
      aria-label={gt`Task: ${{ title }}`}
      className="no-underline"
      data-task-chip={taskId}
      data-markdown-copy={taskMarkdownLink({ environmentId, taskId, title })}
    >
      <ListTodoIcon aria-hidden />
      <ContextChipLabel>{title}</ContextChipLabel>
    </ContextChip>
  );
}

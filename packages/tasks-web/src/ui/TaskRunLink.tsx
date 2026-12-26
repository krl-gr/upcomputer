import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { runChat } from "@t3tools/tasks-client/runs/remoteRun";
import { useNavigate } from "@tanstack/react-router";

import { useWorkflowThreadOpen } from "../../../../apps/web/src/components/workflows/useWorkflowThreadOpen.ts";
import { openLinkedThreadRead } from "../../../../apps/web/src/lib/sideChatPane.ts";
import type { ScopedTaskAgentRun } from "../state/index.ts";
import { TaskThreadLink, type TaskThreadLinkProps } from "./TaskThreadLink.tsx";

type TaskRunLinkProps = Pick<
  TaskThreadLinkProps,
  "title" | "label" | "detail" | "taskStatus" | "onOpen"
> & { readonly run: ScopedTaskAgentRun };

/**
 * One run of a task or a worker. A click opens its chat, on the computer the run works on; the
 * row looks the same wherever that is.
 */
export function TaskRunLink({ run, ...link }: TaskRunLinkProps) {
  return run.remoteEnvironmentId === null ? (
    <TaskThreadLink
      {...link}
      environmentId={run.environmentId}
      threadId={run.threadId}
      runStatus={run.status}
      timestamp={run.startedAt}
    />
  ) : (
    <LinkedRunLink {...link} run={run} computerId={run.remoteEnvironmentId} />
  );
}

function LinkedRunLink({
  run,
  computerId,
  ...link
}: TaskRunLinkProps & { readonly computerId: EnvironmentId }) {
  const navigate = useNavigate();
  const { open, label } = useWorkflowThreadOpen(run.environmentId, computerId);
  const { threadId } = runChat(run.environmentId, run);
  return (
    <TaskThreadLink
      {...link}
      environmentId={computerId}
      threadId={threadId ?? run.threadId}
      canOpen={threadId !== null}
      runStatus={run.status}
      waitingFor={run.remoteWaitingFor}
      timestamp={run.startedAt}
      onOpen={(environmentId, openedThreadId) => {
        if (open === "direct") {
          link.onOpen(environmentId, openedThreadId);
          return;
        }
        // Also without a link any more: that page says why the chat can't be read.
        openLinkedThreadRead({
          panelRef: null,
          target: {
            viaEnvironmentId: run.environmentId,
            environmentId,
            threadId: openedThreadId,
            label: label ?? "",
            title: link.label ?? link.title,
          },
          intent: "main",
          navigate,
        });
      }}
    />
  );
}

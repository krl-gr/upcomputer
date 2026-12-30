import { useGT, useMessages } from "gt-react";
import { BotIcon } from "lucide-react";

import { cn } from "../../../../../apps/web/src/lib/utils.ts";
import { TableRunCounts } from "../../ui/RunCountNumbers.tsx";
import { TablePill } from "../../ui/TablePill.tsx";
import { tagLabel } from "../../ui/tagSuggestions.ts";
import { TaskTagChips } from "../../ui/TaskTagChips.tsx";
import { groupTaskRunCounts, taskRunPresentation } from "../../ui/taskRunPresentation.ts";
import type { PlannerTask } from "@t3tools/tasks-client/planner/pendingOps";
import { usePlanner } from "./plannerContext.ts";

/**
 * What agents did and may do with a task, in its row and window: "Workers"
 * and the tags of an agent task (a window opened from an automation shows
 * one), the latest run's status and the run counts (a click opens the task
 * in the table, which lists its runs). A person task's tags stay hidden:
 * handing it to an agent is the window's "Hand to a worker".
 */
export function RunSummary(props: { readonly task: PlannerTask }) {
  const gt = useGT();
  const m = useMessages();
  const { triggerTags, agents, openInTable } = usePlanner();
  const { task } = props;
  const latest = taskRunPresentation(task.latestRunStatus ?? undefined, false, task.status);
  const groups = groupTaskRunCounts(task.runCounts, task.status);
  return (
    <>
      {task.audience === "agent" ? (
        <>
          <TablePill>
            <BotIcon className="size-3.5" aria-hidden />
            {gt`Workers`}
          </TablePill>
          <TaskTagChips
            tags={task.tags}
            triggerTags={triggerTags}
            labelOf={(tag) => tagLabel(tag, agents, gt`Bot`)}
          />
        </>
      ) : null}
      {latest ? (
        <span className={cn("text-xs", latest.className)} data-latest-run-status="">
          {m(latest.label)}
        </span>
      ) : null}
      {groups.length > 0 ? (
        <span className="text-xs" data-prevent-drag>
          <TableRunCounts groups={groups} onSelect={() => openInTable(task.id)} />
        </span>
      ) : null}
    </>
  );
}

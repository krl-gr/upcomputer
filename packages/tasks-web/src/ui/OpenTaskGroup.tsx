import { useState, type ReactNode } from "react";
import { useGT } from "gt-react";
import type { ScopedThreadRef } from "@t3tools/contracts";
import type { ScopedTaskListItem } from "@t3tools/tasks-client/state/taskPages";
import type { TaskStatusGroup } from "@t3tools/tasks-client/taskStatusGroups";

import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPopup,
  AlertDialogTitle,
} from "../../../../apps/web/src/components/ui/alert-dialog.tsx";
import { Button } from "../../../../apps/web/src/components/ui/button.tsx";
import { openTaskTabsBehind, type TaskTabTarget } from "./openTask.ts";
import { taskKey } from "./shared.ts";

/** A group with more tasks than this asks before it opens them all. */
const CONFIRM_ABOVE = 10;

/**
 * "Open all" on a status group in Worker tasks: each of the group's tasks opens as a tab
 * behind the list, after a confirmation for a large group.
 */
export function useOpenTaskGroup(panelRef: ScopedThreadRef): {
  readonly openGroup: (group: TaskStatusGroup<ScopedTaskListItem>) => void;
  readonly dialog: ReactNode;
} {
  const gt = useGT();
  const [asking, setAsking] = useState<{
    readonly title: string;
    readonly tasks: readonly TaskTabTarget[];
  } | null>(null);
  const openGroup = (group: TaskStatusGroup<ScopedTaskListItem>) => {
    const tasks = group.tasks.map((task) => ({ key: taskKey(task), title: task.title }));
    if (tasks.length > CONFIRM_ABOVE) setAsking({ title: group.title, tasks });
    else openTaskTabsBehind(panelRef, tasks);
  };
  const confirm = (count: number) => {
    if (asking) openTaskTabsBehind(panelRef, asking.tasks.slice(0, count));
    setAsking(null);
  };
  const dialog = (
    <AlertDialog
      open={asking !== null}
      onOpenChange={(next) => (next ? undefined : setAsking(null))}
    >
      <AlertDialogPopup data-task-open-all-dialog="">
        <AlertDialogHeader>
          <AlertDialogTitle>{gt`Open ${{ count: asking?.tasks.length ?? 0 }} tasks?`}</AlertDialogTitle>
          <AlertDialogDescription>
            {gt`Each task of ${{ title: asking?.title ?? "" }} opens in its own tab. You stay on the list.`}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogClose render={<Button variant="outline" />}>{gt`Cancel`}</AlertDialogClose>
          <Button variant="outline" onClick={() => confirm(CONFIRM_ABOVE)}>
            {gt`Open the first ${{ count: CONFIRM_ABOVE }}`}
          </Button>
          <Button onClick={() => confirm(asking?.tasks.length ?? 0)}>
            {gt`Open all ${{ count: asking?.tasks.length ?? 0 }}`}
          </Button>
        </AlertDialogFooter>
      </AlertDialogPopup>
    </AlertDialog>
  );
  return { openGroup, dialog };
}

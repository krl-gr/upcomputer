import { useState, type ReactNode } from "react";
import { useGT } from "gt-react";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import {
  OPEN_ALL_CONFIRM_ABOVE as CONFIRM_ABOVE,
  openAllOfGroup,
  type TaskStatusGroup,
} from "@t3tools/tasks-client/taskStatusGroups";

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

type GroupTask = {
  readonly environmentId: EnvironmentId;
  readonly id: string;
  readonly title: string;
};

/**
 * "Open all" on a status group in Tasks: each of the group's loaded tasks opens as a tab
 * behind the list. A group of more than ten asks first, and so does one whose list has not loaded
 * all of its tasks: the question says how many of them open.
 */
export function useOpenTaskGroup(panelRef: ScopedThreadRef): {
  readonly openGroup: (group: TaskStatusGroup<GroupTask>) => void;
  readonly dialog: ReactNode;
} {
  const gt = useGT();
  const [asking, setAsking] = useState<{
    readonly title: string;
    readonly total: number;
    readonly tasks: readonly TaskTabTarget[];
  } | null>(null);
  const openGroup = (group: TaskStatusGroup<GroupTask>) => {
    const { total, ask } = openAllOfGroup(group);
    const tasks = group.tasks.map((task) => ({ key: taskKey(task), title: task.title }));
    if (ask) setAsking({ title: group.title, total, tasks });
    else openTaskTabsBehind(panelRef, tasks);
  };
  const confirm = (count: number) => {
    if (asking) openTaskTabsBehind(panelRef, asking.tasks.slice(0, count));
    setAsking(null);
  };
  const loaded = asking?.tasks.length ?? 0;
  const total = asking?.total ?? 0;
  const groupTitle = asking?.title ?? "";
  const dialog = (
    <AlertDialog
      open={asking !== null}
      onOpenChange={(next) => (next ? undefined : setAsking(null))}
    >
      <AlertDialogPopup data-task-open-all-dialog="">
        <AlertDialogHeader>
          <AlertDialogTitle>{gt`Open ${{ count: loaded }} tasks?`}</AlertDialogTitle>
          <AlertDialogDescription>
            {loaded < total
              ? gt`The list has loaded ${{ count: loaded }} of the ${{ total }} tasks in ${{ title: groupTitle }}. Each of them opens in its own tab. You stay on the list.`
              : gt`Each task in ${{ title: groupTitle }} opens in its own tab. You stay on the list.`}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogClose render={<Button variant="outline" />}>{gt`Cancel`}</AlertDialogClose>
          {loaded > CONFIRM_ABOVE ? (
            <Button variant="outline" onClick={() => confirm(CONFIRM_ABOVE)}>
              {gt`Open the first ${{ count: CONFIRM_ABOVE }}`}
            </Button>
          ) : null}
          <Button data-task-open-all-confirm="" onClick={() => confirm(loaded)}>
            {loaded < total ? gt`Open ${{ count: loaded }}` : gt`Open all ${{ count: loaded }}`}
          </Button>
        </AlertDialogFooter>
      </AlertDialogPopup>
    </AlertDialog>
  );
  return { openGroup, dialog };
}

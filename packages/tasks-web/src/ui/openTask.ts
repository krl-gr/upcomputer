import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { useNavigate, useRouter } from "@tanstack/react-router";
import type { MouseEvent } from "react";

import { useComposerDraftStore } from "../../../../apps/web/src/composerDraftStore.ts";
import {
  selectThreadRightPanelState,
  useRightPanelStore,
} from "../../../../apps/web/src/rightPanelStore.ts";
import { resolveThreadRouteTarget } from "../../../../apps/web/src/threadRoutes.ts";
import { taskKey } from "./shared.ts";
import { TASK_TAB_FAMILY, taskTabTitles } from "./taskTabTitles.ts";

export interface TaskTabTarget {
  readonly key: string;
  readonly title?: string;
}

const taskTabSurface = (key: string) => `${TASK_TAB_FAMILY}:${key}`;

/** Opens a task as a side-panel tab of its own and shows it. A task that has a tab keeps it. */
export function openTaskTab(panelRef: ScopedThreadRef, task: TaskTabTarget) {
  if (task.title !== undefined) taskTabTitles.remember(task.key, task.title);
  useRightPanelStore.getState().openFeature(panelRef, taskTabSurface(task.key));
}

/** Opens each task as a tab of its own, behind the tab on screen. */
export function openTaskTabsBehind(panelRef: ScopedThreadRef, tasks: readonly TaskTabTarget[]) {
  const store = useRightPanelStore.getState();
  const shown = selectThreadRightPanelState(store.byThreadKey, panelRef).activeSurfaceId;
  for (const task of tasks) openTaskTab(panelRef, task);
  if (shown !== null) store.activateSurface(panelRef, shown);
}

/** Opens a task as a tab in `chatRef`'s side panel, which a side chat shares with its parent. */
export function openTaskInPanel(
  chatRef: ScopedThreadRef,
  environmentId: EnvironmentId,
  taskId: string,
) {
  openTaskTab(chatRef, { key: taskKey({ environmentId, id: taskId }) });
}

/**
 * Opens a task beside the chat on screen, or on the Tasks page where there is none. The link
 * still goes to the Tasks page, so a modified or middle click opens it there.
 */
export function useOpenTask() {
  const router = useRouter();
  const navigate = useNavigate();
  const chatRef = (): ScopedThreadRef | null => {
    const target = resolveThreadRouteTarget(router.state.matches.at(-1)?.params ?? {});
    if (target?.kind !== "draft") return target?.threadRef ?? null;
    const draft = useComposerDraftStore.getState().getDraftSession(target.draftId);
    return draft ? (draft.promotedTo ?? scopeThreadRef(draft.environmentId, draft.threadId)) : null;
  };
  const open = (environmentId: EnvironmentId, taskId: string) => {
    const ref = chatRef();
    if (ref) openTaskInPanel(ref, environmentId, taskId);
    else void navigate(taskPageLink(environmentId, taskId) as never);
  };
  return {
    open,
    linkProps: (environmentId: EnvironmentId, taskId: string) => ({
      ...taskPageLink(environmentId, taskId),
      onClick: (event: MouseEvent<HTMLAnchorElement>) => {
        if (
          event.button !== 0 ||
          event.metaKey ||
          event.ctrlKey ||
          event.shiftKey ||
          event.altKey
        ) {
          return;
        }
        event.preventDefault();
        open(environmentId, taskId);
      },
    }),
  };
}

const taskPageLink = (environmentId: EnvironmentId, taskId: string) => ({
  to: "/tasks" as string,
  search: { task: taskKey({ environmentId, id: taskId }) } as never,
});

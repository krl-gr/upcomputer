import { useCanGoBack, useNavigate } from "@tanstack/react-router";

import { useAnalyticsView } from "../../../../apps/web/src/uiAnalytics.ts";

import { PlannerView } from "../planner/ui/PlannerView.tsx";
import { taskKey } from "./shared.ts";
import { useTasksWorkspaceData } from "./useWorkspaceData.ts";

/** /planner: the person's own tasks and routines, with the week on top, in one environment. */
export default function PlannerRoute() {
  const navigate = useNavigate();
  const data = useTasksWorkspaceData(false);
  const canGoBack = useCanGoBack();
  useAnalyticsView("planner");
  return (
    <PlannerView
      projects={data.projects}
      taskTargets={data.taskTargets}
      agents={data.agents.agents}
      onShowTable={() => void navigate({ to: "/tasks" } as never)}
      onOpenTask={(environmentId, taskId) => {
        void navigate({
          to: "/tasks",
          search: { task: taskKey({ environmentId, id: taskId }) },
        } as never);
      }}
      onNavigateBack={() => {
        if (canGoBack) window.history.back();
        else void navigate({ to: "/" } as never);
      }}
    />
  );
}

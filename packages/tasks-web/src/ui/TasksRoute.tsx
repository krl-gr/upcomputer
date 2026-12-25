import { useCallback, useEffect, useMemo, type ReactNode } from "react";
import { useCanGoBack, useLocation, useNavigate } from "@tanstack/react-router";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";

import { deriveProviderInstanceEntries } from "../../../../apps/web/src/providerInstances.ts";
import { useEnvironmentProviders } from "../../../../apps/web/src/state/environments.ts";
import { useAnalyticsView } from "../../../../apps/web/src/uiAnalytics.ts";

import { useStoredPlannerEnvironment, useStoredTableSection } from "../planner/data/preferences.ts";
import { AutomationsView } from "../planner/ui/AutomationsView.tsx";
import { windowStoreFor } from "../planner/windows/windowStore.ts";
import { taskKey } from "./shared.ts";
import { TableSectionSwitch } from "./TableSectionSwitch.tsx";
import { useTaskList } from "./useTaskList.ts";
import { TasksView } from "./TasksView.tsx";
import { useTasksWorkspaceData } from "./useWorkspaceData.ts";
import { usePagesProjectFilter } from "./usePagesProjectFilter.ts";
import { ProjectFilterSelect } from "./ProjectFilterSelect.tsx";
import { useTasksPageFilters } from "./pageFilters.ts";

/**
 * /tasks lists the workers' tasks of every environment, or the automations that create them.
 * A `task` link opens that task's details, whatever its audience. The person's own tasks and
 * routines are the planner's, at /planner, and an old `?view=planner` link goes there.
 */
export default function TasksRoute() {
  const navigate = useNavigate();
  const [storedSection, setSection] = useStoredTableSection();
  const [, setPlannerEnvironment] = useStoredPlannerEnvironment();
  const oldPlannerLink = useLocation({
    select: (location) => (location.search as Record<string, unknown>).view === "planner",
  });
  const hasTask = useLocation({
    select: (location) => {
      const task = (location.search as Record<string, unknown>).task;
      return typeof task === "string" && task.length > 0;
    },
  });
  const section = hasTask ? "tasks" : storedSection;
  useAnalyticsView(section === "automations" ? "automations" : "tasks");
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- an old planner link is a URL to replace, not state
  useEffect(() => {
    if (oldPlannerLink && !hasTask) void navigate({ to: "/planner", replace: true } as never);
  }, [hasTask, navigate, oldPlannerLink]);
  // A task taken back from workers: its window in the planner, in its environment.
  const openInPlanner = useCallback(
    (environmentId: EnvironmentId, taskId: string) => {
      setPlannerEnvironment(environmentId);
      windowStoreFor(environmentId).openDetail(taskId);
      void navigate({ to: "/planner" } as never);
    },
    [navigate, setPlannerEnvironment],
  );
  if (oldPlannerLink && !hasTask) return null;
  const viewSwitch = <TableSectionSwitch value={section} onChange={setSection} />;
  return section === "automations" ? (
    <AutomationsRoute viewSwitch={viewSwitch} onOpenInPlanner={openInPlanner} />
  ) : (
    <TasksTableRoute viewSwitch={viewSwitch} onOpenInPlanner={openInPlanner} />
  );
}

function useNavigateBack() {
  const navigate = useNavigate();
  const canGoBack = useCanGoBack();
  return useCallback(() => {
    if (canGoBack) window.history.back();
    else void navigate({ to: "/" } as never);
  }, [canGoBack, navigate]);
}

function AutomationsRoute(props: {
  readonly viewSwitch: ReactNode;
  readonly onOpenInPlanner: (environmentId: EnvironmentId, taskId: string) => void;
}) {
  const navigate = useNavigate();
  const data = useTasksWorkspaceData(false);
  const navigateBack = useNavigateBack();
  return (
    <AutomationsView
      viewSwitch={props.viewSwitch}
      projects={data.projects}
      taskTargets={data.taskTargets}
      agents={data.agents.agents}
      onOpenTask={(environmentId, taskId) => {
        void navigate({
          to: "/tasks",
          search: { task: taskKey({ environmentId, id: taskId }) },
        } as never);
      }}
      onOpenInPlanner={props.onOpenInPlanner}
      onNavigateBack={navigateBack}
    />
  );
}

function TasksTableRoute(props: {
  readonly viewSwitch: ReactNode;
  readonly onOpenInPlanner: (environmentId: EnvironmentId, taskId: string) => void;
}) {
  const navigate = useNavigate();
  const canGoBack = useCanGoBack();
  const selectedTaskKey = useLocation({
    select: (location) => {
      const task = (location.search as Record<string, unknown>).task;
      return typeof task === "string" && task.length > 0 ? task : undefined;
    },
  });
  const data = useTasksWorkspaceData(false);
  const { projectFilter, projectGroups, setProjectKey } = usePagesProjectFilter();
  const [filters, setFilters] = useTasksPageFilters();
  const { pages, grouping } = useTaskList(data.taskTargets, projectFilter, filters);
  const providersByEnvironment = useEnvironmentProviders();
  const providerEntriesByEnvironment = useMemo(
    () =>
      new Map(
        [...providersByEnvironment].map(([environmentId, providers]) => [
          environmentId,
          deriveProviderInstanceEntries(providers),
        ]),
      ),
    [providersByEnvironment],
  );
  const navigateBack = useCallback(() => {
    if (canGoBack) {
      window.history.back();
      return;
    }
    void navigate({
      to: selectedTaskKey ? "/tasks" : "/",
      ...(selectedTaskKey ? { search: {}, replace: true } : {}),
    } as never);
  }, [canGoBack, navigate, selectedTaskKey]);

  return (
    <TasksView
      projects={data.projects}
      tasks={pages.tasks}
      statuses={pages.statuses}
      projectFilter={projectFilter}
      viewSwitch={props.viewSwitch}
      projectSelect={
        <ProjectFilterSelect
          projectGroups={projectGroups}
          value={projectFilter?.key ?? null}
          onChange={setProjectKey}
        />
      }
      onProjectFilterReset={() => setProjectKey(null)}
      filters={filters}
      onFiltersChange={setFilters}
      hasMore={pages.hasMore}
      loadingMore={pages.loadingMore}
      onLoadMore={pages.loadMore}
      grouping={grouping}
      agents={data.agents.agents}
      runs={data.agents.runs}
      providerEntriesByEnvironment={providerEntriesByEnvironment}
      status={pages.status}
      offlineEnvironmentIds={pages.offlineEnvironmentIds}
      {...(selectedTaskKey === undefined ? {} : { initialSelectedTaskKey: selectedTaskKey })}
      canMutateEnvironment={data.canMutateTasks}
      getClient={data.getClient}
      onReload={pages.reload}
      onNavigateBack={navigateBack}
      onSelectedTaskKeyChange={(taskKey) => {
        void navigate({
          to: "/tasks",
          search: taskKey ? { task: taskKey } : {},
          ...(taskKey ? {} : { replace: true }),
        } as never);
      }}
      onOpenThread={(environmentId, threadId) => {
        void navigate({
          to: "/$environmentId/$threadId",
          params: { environmentId, threadId },
        });
      }}
      onOpenInPlanner={props.onOpenInPlanner}
    />
  );
}

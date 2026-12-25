import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { useNavigate } from "@tanstack/react-router";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { ExperimentalWebRightPanelSurfaceProps } from "../../../../apps/web/src/product/WebFeature.ts";

import { deriveProviderInstanceEntries } from "../../../../apps/web/src/providerInstances.ts";
import { useEnvironmentProviders } from "../../../../apps/web/src/state/environments.ts";
import { useRightPanelStore } from "../../../../apps/web/src/rightPanelStore.ts";
import { useHiddenRightPanelSurfaces } from "../../../../apps/web/src/product/rightPanelSurfaceVisibility.ts";

import { type PlannerKind, useStoredPlannerEnvironment } from "../planner/data/preferences.ts";
import { AutomationsView } from "../planner/ui/AutomationsView.tsx";
import { PlannerView } from "../planner/ui/PlannerView.tsx";
import { windowStoreFor } from "../planner/windows/windowStore.ts";
import { openTaskTab } from "./openTask.ts";
import { useOpenTaskGroup } from "./OpenTaskGroup.tsx";
import { taskTabTitles } from "./taskTabTitles.ts";
import { taskKey } from "./shared.ts";
import { useTaskList } from "./useTaskList.ts";
import { TasksView } from "./TasksView.tsx";
import { useTasksWorkspaceData } from "./useWorkspaceData.ts";
import { type TaskFiltersScope, useTasksPageFilters } from "./pageFilters.ts";
import { usePagesProjectFilter } from "./usePagesProjectFilter.ts";
import { ProjectFilterSelect } from "./ProjectFilterSelect.tsx";

/** The Planner tab: the person's tasks and routines with the week on top, and the Tasks / Routines switch. */
export default function PlannerSurfacePanel(props: ExperimentalWebRightPanelSurfaceProps) {
  return <TasksEntryPanel {...props} entry="planner" />;
}

/**
 * Which list a panel entry opens. The planner keeps its header with the Tasks / Routines
 * switch; the others show one list with no header, their buttons floating over it.
 */
type TasksPanelEntry = "planner" | "my-tasks" | "worker-tasks" | "automations" | "routines";

/** The surface ids `feature.tsx` gives My tasks and the Planner tab. */
const MY_TASKS_SURFACE_ID = "tasks.mine";
const PLANNER_SURFACE_ID = "tasks";

/**
 * One Tasks view as its own right-panel surface. A task opened from the person's lists or
 * from an automation shows its details here, with Back.
 */
function TasksEntryPanel(
  props: ExperimentalWebRightPanelSurfaceProps & {
    readonly entry: TasksPanelEntry;
    /** The panel is this task's own tab, opened from Tasks. */
    readonly tabTaskKey?: string;
  },
) {
  const [selectedTaskKey, setSelectedTaskKey] = useState<string | undefined>(undefined);
  const openTask = useCallback(
    (environmentId: EnvironmentId, taskId: string) =>
      setSelectedTaskKey(taskKey({ environmentId, id: taskId })),
    [],
  );
  const [, setPlannerEnvironment] = useStoredPlannerEnvironment();
  const { hidden } = useHiddenRightPanelSurfaces();
  const panelRef = useMemo(
    () => scopeThreadRef(props.environmentId, props.threadId),
    [props.environmentId, props.threadId],
  );
  const { entry } = props;
  // The task's window opens in the panel's planner: here in Planner, My tasks or My routines,
  // or in the My tasks tab, which opens beside this one, from Tasks or Automations. With
  // My tasks switched off in Settings, the Planner tab takes it.
  const plannerSurfaceId =
    hidden.includes(MY_TASKS_SURFACE_ID) && !hidden.includes(PLANNER_SURFACE_ID)
      ? PLANNER_SURFACE_ID
      : MY_TASKS_SURFACE_ID;
  const openInPlanner = useCallback(
    (environmentId: EnvironmentId, taskId: string) => {
      setPlannerEnvironment(environmentId);
      windowStoreFor(environmentId, "panel").openDetail(taskId);
      setSelectedTaskKey(undefined);
      if (entry !== "worker-tasks" && entry !== "automations") return;
      useRightPanelStore.getState().openFeature(panelRef, plannerSurfaceId);
    },
    [entry, panelRef, plannerSurfaceId, setPlannerEnvironment],
  );
  if (props.tabTaskKey !== undefined) {
    return (
      <TablePanel
        viewSwitch={null}
        filtersScope="panel.workers"
        filePanelRef={panelRef}
        selectedTaskKey={props.tabTaskKey}
        // A tab has no Back: Escape and the like leave it as it is.
        onSelectedTaskKeyChange={() => undefined}
        onOpenInPlanner={openInPlanner}
        taskTabs="task"
      />
    );
  }
  if (props.entry === "worker-tasks" || selectedTaskKey !== undefined)
    return (
      <TablePanel
        viewSwitch={null}
        floatingControls
        filtersScope="panel.workers"
        filePanelRef={panelRef}
        selectedTaskKey={selectedTaskKey}
        onSelectedTaskKeyChange={setSelectedTaskKey}
        onOpenInPlanner={openInPlanner}
        {...(props.entry === "worker-tasks" ? { taskTabs: "list" as const } : {})}
      />
    );
  if (props.entry === "automations")
    return (
      <AutomationsPanel
        viewSwitch={null}
        floatingControls
        onOpenTask={openTask}
        onOpenInPlanner={openInPlanner}
      />
    );
  return (
    <PlannerPanel
      {...(props.entry === "planner"
        ? {}
        : { fixedKind: props.entry === "routines" ? ("routine" as const) : ("task" as const) })}
      onOpenTask={openTask}
    />
  );
}

export function MyTasksPanel(props: ExperimentalWebRightPanelSurfaceProps) {
  return <TasksEntryPanel {...props} entry="my-tasks" />;
}

export function WorkerTasksPanel(props: ExperimentalWebRightPanelSurfaceProps) {
  return <TasksEntryPanel {...props} entry="worker-tasks" />;
}

/** One task as a side-panel tab of its own: its details, as Tasks shows them. */
export function TaskTabPanel(
  props: ExperimentalWebRightPanelSurfaceProps & { readonly instanceId: string },
) {
  return <TasksEntryPanel {...props} entry="worker-tasks" tabTaskKey={props.instanceId} />;
}

export function AutomationsEntryPanel(props: ExperimentalWebRightPanelSurfaceProps) {
  return <TasksEntryPanel {...props} entry="automations" />;
}

export function RoutinesPanel(props: ExperimentalWebRightPanelSurfaceProps) {
  return <TasksEntryPanel {...props} entry="routines" />;
}

function AutomationsPanel(props: {
  readonly viewSwitch: ReactNode;
  readonly floatingControls?: boolean;
  readonly onOpenTask: (environmentId: EnvironmentId, taskId: string) => void;
  readonly onOpenInPlanner: (environmentId: EnvironmentId, taskId: string) => void;
}) {
  const data = useTasksWorkspaceData(false);
  return (
    <AutomationsView
      panel
      floatingControls={props.floatingControls === true}
      viewSwitch={props.viewSwitch}
      projects={data.projects}
      taskTargets={data.taskTargets}
      agents={data.agents.agents}
      onOpenTask={props.onOpenTask}
      onOpenInPlanner={props.onOpenInPlanner}
      onNavigateBack={() => undefined}
    />
  );
}

function PlannerPanel(props: {
  readonly fixedKind?: PlannerKind;
  readonly onOpenTask: (environmentId: EnvironmentId, taskId: string) => void;
}) {
  const data = useTasksWorkspaceData(false);
  return (
    <PlannerView
      panel
      projects={data.projects}
      taskTargets={data.taskTargets}
      agents={data.agents.agents}
      {...(props.fixedKind === undefined ? {} : { fixedKind: props.fixedKind })}
      onOpenTask={props.onOpenTask}
      onNavigateBack={() => undefined}
    />
  );
}

function TablePanel(props: {
  readonly viewSwitch: ReactNode;
  readonly floatingControls?: boolean;
  /** Filters of the panel entry's own, apart from the Tasks page's. */
  readonly filtersScope?: TaskFiltersScope;
  readonly filePanelRef: ScopedThreadRef;
  readonly selectedTaskKey: string | undefined;
  readonly onSelectedTaskKeyChange: (taskKey: string | undefined) => void;
  readonly onOpenInPlanner: (environmentId: EnvironmentId, taskId: string) => void;
  /**
   * Tasks. "list": a task opens as a tab of its own, and a group's header opens all of
   * its tasks. "task": the panel is one task's tab.
   */
  readonly taskTabs?: "list" | "task";
}) {
  const navigate = useNavigate();
  const panelRef = props.filePanelRef;
  const { openGroup, dialog } = useOpenTaskGroup(panelRef);
  const { selectedTaskKey } = props;
  const rememberTitle = useCallback(
    (title: string) => {
      if (selectedTaskKey !== undefined) taskTabTitles.remember(selectedTaskKey, title);
    },
    [selectedTaskKey],
  );
  const openTab = useCallback(
    (task: { readonly key: string; readonly title?: string }) => openTaskTab(panelRef, task),
    [panelRef],
  );
  const data = useTasksWorkspaceData(false);
  const providersByEnvironment = useEnvironmentProviders();
  const { projectFilter, projectGroups, setProjectKey } = usePagesProjectFilter(props.filtersScope);
  const [filters, setFilters] = useTasksPageFilters(props.filtersScope);
  const { pages, grouping } = useTaskList(data.taskTargets, projectFilter, filters);
  const listTasks = pages.tasks;
  const withTaskTabs = props.taskTabs !== undefined;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the tab strip reads task tab titles from the tab titles store, outside React
  useEffect(() => {
    if (withTaskTabs)
      taskTabTitles.refresh(listTasks.map((task) => ({ key: taskKey(task), title: task.title })));
  }, [listTasks, withTaskTabs]);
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

  return (
    <>
      {dialog}
      <TasksView
        {...(props.taskTabs === undefined ? {} : { onOpenTaskTab: openTab })}
        {...(props.taskTabs === "list" ? { onOpenGroup: openGroup } : {})}
        {...(props.taskTabs === "task" ? { onTaskTabTitle: rememberTitle } : {})}
        layout="panel"
        floatingControls={props.floatingControls === true}
        filePanelRef={props.filePanelRef}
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
        {...(props.selectedTaskKey === undefined
          ? {}
          : { initialSelectedTaskKey: props.selectedTaskKey })}
        canMutateEnvironment={data.canMutateTasks}
        getClient={data.getClient}
        onReload={pages.reload}
        onNavigateBack={() => props.onSelectedTaskKeyChange(undefined)}
        onSelectedTaskKeyChange={(taskKey) => props.onSelectedTaskKeyChange(taskKey ?? undefined)}
        onOpenThread={(environmentId, threadId) => {
          void navigate({
            to: "/$environmentId/$threadId",
            params: { environmentId, threadId },
          });
        }}
        onOpenInPlanner={props.onOpenInPlanner}
      />
    </>
  );
}

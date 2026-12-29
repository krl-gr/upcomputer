import {
  disposeLoaders,
  laneOfStatus,
  planStatusGroupLanes,
  syncLoaders,
  type LiveLane,
  type TaskQueryLane,
} from "./taskLanes.ts";
import { filtersByLastRun, TaskPageLoader, type TaskPageLoadState } from "./taskPageLoader.ts";
import { recentTaskPages, type ScopedTaskListItem } from "./taskPages.ts";
import {
  recentStatusCounts,
  TaskStatusCountsLoader,
  type TaskStatusCountsState,
} from "./taskStatusCounts.ts";
import type { TasksStateTarget } from "./tasksState.ts";
import { choiceShowsTags } from "../filterChoice.ts";
import { foldedStatusGroups, isStatusGroupOpen, statusGroupKey } from "../taskStatusGroups.ts";
import type {
  TaskChange,
  TaskListSettings,
  TaskPageInput,
  TaskStatusCount,
  TaskStatusCountsInput,
} from "@t3tools/tasks-contracts/v1";

const PAGE_SIZE = 50;

/** The paging key of a list that loads as one, not a group at a time. */
export const WHOLE_LIST = "";

/** How long one change may wait for its slowest request before the list shows what it has. */
const HOLD_MS = 1_000;

export interface TaskListQuery {
  /** Every filter but the status, which the counts choose from. */
  readonly filter: TaskStatusCountsInput;
  /** The one status shown, or null for every one. */
  readonly status: string | null;
  readonly settings: Pick<TaskListSettings, "groupByStatus" | "statusGroupOpen">;
}

export interface TaskListView {
  /** The filters and grouping these rows answer, but not which groups are open. */
  readonly scope: string;
  /** The Status filter these rows answer. */
  readonly status: string | null;
  readonly tasks: readonly ScopedTaskListItem[];
  readonly statuses: readonly string[];
  readonly counts: readonly TaskStatusCount[];
  /** By status key, or `WHOLE_LIST`. */
  readonly paging: ReadonlyMap<string, { readonly hasMore: boolean; readonly loading: boolean }>;
  readonly error: string | undefined;
}

type PageStates = ReadonlyMap<string, TaskPageLoadState>;

const FIRST_LOAD: TaskPageLoadState = {
  page: undefined,
  initialLoading: true,
  loadingMore: false,
  error: undefined,
  disconnected: false,
};

/** The query without its status and open groups: what the counts cover. */
function baseLane(
  target: TasksStateTarget,
  filter: TaskStatusCountsInput,
  excludeStatuses: readonly string[] = [],
): TaskQueryLane {
  const search: TaskPageInput = {
    ...filter,
    omitText: true,
    limit: PAGE_SIZE,
    ...(excludeStatuses.length > 0 ? { excludeStatuses } : {}),
  };
  return {
    key: JSON.stringify([target.environmentId, search.projectId ?? null, search]),
    target,
    search,
  };
}

export function taskListScope(
  target: Pick<TasksStateTarget, "environmentId">,
  query: TaskListQuery,
) {
  return JSON.stringify([
    target.environmentId,
    query.filter,
    query.status,
    query.settings.groupByStatus,
  ]);
}

/** One lane per open group, as on the desktop, so opening one never takes another's places. */
function planLanes(
  base: TaskQueryLane,
  { filter, status, settings }: TaskListQuery,
  counts: readonly TaskStatusCount[] | null | undefined,
): readonly TaskQueryLane[] {
  if (status !== null)
    return [
      laneOfStatus(base, status, settings.groupByStatus ? statusGroupKey(status) : undefined),
    ];
  if (!settings.groupByStatus) return [base];
  // Without counts the open groups load as one, and folded ones must not take their places.
  if (counts === null)
    return [baseLane(base.target, filter, foldedStatusGroups(settings.statusGroupOpen))];
  return planStatusGroupLanes({
    lanes: [base],
    counts: counts === undefined ? {} : { [base.key]: counts },
    open: (key) => isStatusGroupOpen(settings.statusGroupOpen, key),
    statusFilter: null,
  });
}

/** Each task once: one that just changed groups can be in both until the older one reloads. */
function tasksOf(pages: readonly TaskPageLoadState[]): readonly ScopedTaskListItem[] {
  const tasks = pages.flatMap((state) => state.page?.tasks ?? []);
  if (pages.length < 2) return tasks;
  const newest = new Map<string, ScopedTaskListItem>();
  for (const task of tasks) {
    const other = newest.get(task.id);
    if (other === undefined || task.updatedAt > other.updatedAt) newest.set(task.id, task);
  }
  return newest.size === tasks.length
    ? tasks
    : tasks.filter((task) => newest.get(task.id) === task);
}

function viewOf(
  scope: string,
  query: TaskListQuery,
  lanes: readonly TaskQueryLane[],
  pages: PageStates,
  counts: Pick<TaskStatusCountsState, "counts" | "error">,
): TaskListView {
  const states = lanes.map((lane) => pages.get(lane.key) ?? FIRST_LOAD);
  const { tagChoice } = query.filter;
  return {
    scope,
    status: query.status,
    tasks: tasksOf(states).filter(({ tags }) => !tagChoice || choiceShowsTags(tagChoice, tags)),
    statuses: [
      ...new Set([
        ...states.flatMap((state) => state.page?.statuses ?? []),
        ...(counts.counts ?? []).map((count) => count.status),
      ]),
    ],
    counts: counts.counts ?? [],
    paging: new Map(
      lanes.map((lane, index) => [
        lane.group ?? WHOLE_LIST,
        {
          hasMore: states[index]!.page?.nextCursor != null,
          loading: states[index]!.loadingMore,
        },
      ]),
    ),
    error: states.find((state) => state.error !== undefined)?.error ?? counts.error,
  };
}

function loadedState(lane: TaskQueryLane): TaskPageLoadState {
  const page = recentTaskPages.get(lane.key);
  return page ? { ...FIRST_LOAD, page, initialLoading: false } : FIRST_LOAD;
}

/** What this query showed last, if all of it is still kept: a list opened again starts from it. */
export function recentTaskListView(
  target: TasksStateTarget,
  query: TaskListQuery,
): TaskListView | null {
  const base = baseLane(target, query.filter);
  const counts = recentStatusCounts.get(base.key);
  if (counts === undefined) return null;
  const lanes = planLanes(base, query, counts);
  const pages = new Map(lanes.map((lane) => [lane.key, loadedState(lane)]));
  return [...pages.values()].every((state) => state.page !== undefined)
    ? viewOf(taskListScope(target, query), query, lanes, pages, { counts, error: undefined })
    : null;
}

/**
 * One computer's task list on screen, kept so that nothing on it blinks. Each open group loads by
 * itself; new filters show once all their rows are there, and the old rows stay until then; and a
 * change that moves a task between groups shows in both at once.
 */
export class TaskListStore {
  private view: TaskListView | null = null;
  private query: TaskListQuery | null = null;
  private base: TaskQueryLane | null = null;
  private scope = "";
  private lanes: readonly TaskQueryLane[] = [];
  private counts: TaskStatusCountsState | null = null;
  private pages = new Map<string, TaskPageLoadState>();
  private readonly countLoaders = new Map<string, LiveLane<TaskStatusCountsLoader>>();
  private readonly pageLoaders = new Map<string, LiveLane<TaskPageLoader>>();
  /** What the list shows while the lanes read one change; a group the person opens is not in it. */
  private held: {
    readonly counts: TaskStatusCountsState;
    readonly lanes: readonly TaskQueryLane[];
    readonly pages: Map<string, TaskPageLoadState>;
    readonly timer: ReturnType<typeof setTimeout>;
  } | null = null;
  private readonly unsubscribe: () => void;
  private readonly target: TasksStateTarget;
  private readonly publish: (view: TaskListView) => void;

  constructor(target: TasksStateTarget, publish: (view: TaskListView) => void) {
    this.target = target;
    this.publish = publish;
    this.unsubscribe = target.client.tasks.subscribe((change) => this.change(change));
  }

  show(query: TaskListQuery) {
    const scope = taskListScope(this.target, query);
    if (scope !== this.scope) this.dropHold();
    this.scope = scope;
    this.query = query;
    const base = baseLane(this.target, query.filter);
    if (base.key !== this.base?.key) {
      this.base = base;
      const recent = recentStatusCounts.get(base.key);
      this.counts = {
        counts: recent,
        initialLoading: recent === undefined,
        error: undefined,
        disconnected: false,
      };
      syncLoaders(
        this.countLoaders,
        [base],
        () =>
          new TaskStatusCountsLoader(
            this.target,
            query.filter,
            (state) => {
              if (state.counts) recentStatusCounts.set(base.key, state.counts);
              this.counts = state;
              this.syncPages();
              if (this.held === null) this.update();
            },
            150,
            recent,
          ),
      );
    }
    this.syncPages(true);
    this.update();
  }

  loadMore(key: string) {
    // A kept loader's own lane can carry the group it had under another grouping.
    for (const lane of this.lanes)
      if ((lane.group ?? WHOLE_LIST) === key) this.pageLoaders.get(lane.key)?.loader.loadMore();
  }

  refresh() {
    for (const { loader } of this.countLoaders.values()) loader.refresh();
    for (const { loader } of this.pageLoaders.values()) loader.refresh();
    this.hold();
  }

  dispose() {
    this.unsubscribe();
    this.dropHold();
    disposeLoaders(this.countLoaders);
    disposeLoaders(this.pageLoaders);
  }

  private syncPages(byPerson = false) {
    if (this.query === null || this.base === null || this.counts === null) return;
    const { counts, error } = this.counts;
    // As the plan reads them: absent while loading, null when the server gave none.
    this.lanes = planLanes(
      this.base,
      this.query,
      counts ?? (error === undefined ? undefined : null),
    );
    const pages = new Map<string, TaskPageLoadState>();
    for (const lane of this.lanes) {
      const known = this.pages.get(lane.key);
      pages.set(lane.key, known ?? loadedState(lane));
      if (known === undefined && !byPerson) this.held?.pages.set(lane.key, FIRST_LOAD);
    }
    this.pages = pages;
    syncLoaders(
      this.pageLoaders,
      this.lanes,
      (lane) =>
        new TaskPageLoader(
          lane.target,
          lane.search,
          (state) => {
            if (state.page) recentTaskPages.set(lane.key, state.page);
            this.pages.set(lane.key, state);
            this.update(lane);
          },
          150,
          pages.get(lane.key)?.page,
        ),
    );
  }

  private change(change: TaskChange) {
    // The changes that make a lane read its rows again; see TaskPageLoader.change.
    if (
      change.kind === "sync" ||
      change.listChanged ||
      (change.runsChanged && this.query !== null && filtersByLastRun(this.query.filter))
    )
      this.hold();
  }

  /** Keeps the rows on screen until every lane has read the change it was just told about. */
  private hold() {
    if (this.held !== null || this.counts === null || this.view?.scope !== this.scope) return;
    const held = {
      counts: this.counts,
      lanes: this.lanes,
      pages: new Map(this.pages),
      timer: setTimeout(() => this.release(held), HOLD_MS),
    };
    this.held = held;
    void this.settled().then(() => this.release(held));
  }

  private async settled() {
    // The loaders hear of the change after this store does.
    await Promise.resolve();
    for (;;) {
      const busy = [...this.countLoaders.values(), ...this.pageLoaders.values()].filter(
        ({ loader }) => !loader.idle,
      );
      if (busy.length === 0) return;
      await Promise.all(busy.map(({ loader }) => loader.whenIdle()));
    }
  }

  private release(held: NonNullable<typeof this.held>) {
    if (this.held !== held) return;
    this.dropHold();
    this.update();
  }

  private dropHold() {
    if (this.held !== null) clearTimeout(this.held.timer);
    this.held = null;
  }

  private update(changed?: TaskQueryLane) {
    if (this.query === null || this.counts === null) return;
    const { held } = this;
    if (changed && held?.pages.has(changed.key)) return;
    // Rows that load as one are replaced as one, also when the counts they lacked arrive.
    if (this.view?.scope !== this.scope || this.view.paging.has(WHOLE_LIST)) {
      const loading = [this.counts, ...this.pages.values()].some((state) => state.initialLoading);
      if (loading) return;
    }
    this.view = viewOf(
      this.scope,
      this.query,
      held
        ? [...held.lanes, ...this.lanes.filter((lane) => !held.pages.has(lane.key))]
        : this.lanes,
      held ? new Map([...this.pages, ...held.pages]) : this.pages,
      held?.counts ?? this.counts,
    );
    this.publish(this.view);
  }
}

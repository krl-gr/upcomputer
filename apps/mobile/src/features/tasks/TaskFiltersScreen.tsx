import { useNavigation } from "@react-navigation/native";
import { tagFilterOptions } from "@t3tools/tasks-client/tags/tagSuggestions";
import { CURRENT_TASK_WORKFLOW_VERSION } from "@t3tools/tasks-contracts/v1";
import { part, plural, useGT, useMessages } from "gt-react-native";
import { useState, type ReactNode } from "react";
import { Platform, Pressable, View } from "react-native";
import Animated, { FadeIn, LayoutAnimationConfig, LinearTransition } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AppActivityIndicator } from "../../components/ui/AppActivityIndicator";
import { SymbolView } from "../../components/ui/AppSymbol";
import { AppText as Text } from "../../components/ui/AppText";
import { Button } from "../../components/ui/Button";
import { ListChoiceRow } from "../../components/ui/ListChoiceRow";
import { LIST_SECTION_RADIUS } from "../../components/ui/ListSection";
import { RowPressable } from "../../components/ui/RowPressable";
import { ScreenScrollView } from "../../components/ui/ScreenScrollView";
import { SegmentedControl } from "../../components/ui/SegmentedControl";
import { Toolbar } from "../../components/ui/Toolbar";
import { UpIcon } from "../../components/up-icons/UpIcon";
import { cn } from "../../lib/cn";
import { useProjects } from "../../state/entities";
import { SettingsScreen } from "../settings/components/SettingsScreen";
import { TaskProjectBadge } from "./TaskProjectBadge";
import {
  appliedWorkerTaskFilterCount,
  ARCHIVE_OPTIONS,
  DEFAULT_WORKER_TASK_FILTERS,
  LAST_RUN_OPTIONS,
  projectsForFilter,
  taskListQuery,
  toggledTag,
  workerFiltersFor,
  workerStatusOptions,
  type WorkerTaskFilters,
} from "./taskListState";
import { TASKS_VIEWS } from "./TasksHeader";
import {
  chooseTasksView,
  chooseWorkerFilters,
  resetWorkerFilters,
  toggleFilterSection,
  updateTasksPreferences,
  useTasksPreferences,
} from "./tasksPreferences";
import { useTasksAccess } from "./tasksRpc";
import { useTagLabelOf } from "./useTagLabelOf";
import { useTaskAgents, useTaskList, useTaskListSettings } from "./useTasks";
import { useTasksEnvironment } from "./useTasksEnvironment";

/** The parts that unfold here, by the names `openFilterSections` keeps. */
type FilterSectionId =
  | "project"
  /** The projects without tasks, inside Project. */
  | "otherProjects"
  | "status"
  | "lastRun"
  | "tags"
  | "show"
  | "environment";

const LAYOUT = LinearTransition.duration(180);
const GAP = Platform.OS === "android" ? 12 : 10;

/**
 * What the sliders button of Tasks and Automations opens: every filter on one full-height screen,
 * its choices unfolding in place. A choice applies at once and the screen stays open for the next.
 */
export function TaskFiltersScreen() {
  const gt = useGT();
  const messages = useMessages();
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const { view, workerFilters, projectsWithTasks, openFilterSections } = useTasksPreferences();
  const { choices: computers, environmentId, environment, connected } = useTasksEnvironment();
  const allProjects = useProjects();
  const projects = allProjects.filter((project) => project.environmentId === environmentId);
  const filters = workerFiltersFor(workerFilters, projects);

  // Without the chosen tags and last run, so neither hides the other tags and statuses. The chosen
  // status stays: tasks of a folded group, such as Done, load only with their status.
  const choicesOf: WorkerTaskFilters = {
    ...DEFAULT_WORKER_TASK_FILTERS,
    projectId: filters.projectId,
    status: filters.status,
    archive: filters.archive,
  };
  const inTasks = view === "workers";
  const access = useTasksAccess(connected ? environmentId : null);
  const { workflowVersion, settings } = useTaskListSettings(environmentId, access);
  const list = useTaskList(
    connected && inTasks ? environmentId : null,
    access,
    workflowVersion === null ? null : taskListQuery(choicesOf, settings),
  );
  const statuses = workerStatusOptions(
    list.view?.counts ?? [],
    workflowVersion ?? CURRENT_TASK_WORKFLOW_VERSION,
    filters.status,
  );
  const tagLabelOf = useTagLabelOf(environmentId);
  const agents = useTaskAgents(environmentId, access);
  const tags = tagFilterOptions({
    taskTags: list.view?.tasks.flatMap((task) => task.tags) ?? [],
    agents,
    chosen: filters.tags,
  }).sort((left, right) => tagLabelOf(left).localeCompare(tagLabelOf(right)));
  const loadingTags =
    connected &&
    access?.availability !== "unavailable" &&
    access?.availability !== "failed" &&
    list.view === null;

  // Kept while the rows are on screen: a choice never moves the row under the finger. The saved
  // project rather than this computer's, so it also comes first on the computer it belongs to.
  const [order, setOrder] = useState({
    known: projectsWithTasks,
    chosen: workerFilters.projectId,
  });
  const { withTasks, others } = projectsForFilter(projects, order.known, order.chosen);
  const isOpen = (id: FilterSectionId) => openFilterSections.includes(id);
  const toggle = (id: FilterSectionId) => {
    // Folding or unfolding redraws the rows anyway, and a chosen project never folds away.
    setOrder({ known: projectsWithTasks, chosen: workerFilters.projectId });
    toggleFilterSection(id);
  };
  const section = (id: FilterSectionId) => ({ open: isOpen(id), onToggle: () => toggle(id) });
  // Projects the list has shown no tasks of fold away, once there are others to put first.
  const foldsOthers = withTasks.length > 0 && others.length > 0;
  const shownProjects =
    !foldsOthers || isOpen("otherProjects") ? [...withTasks, ...others] : withTasks;

  const labelOf = (
    options: ReadonlyArray<{ readonly value: string; readonly label: string }>,
    value: string | null,
  ) => {
    const option = options.find((candidate) => candidate.value === value);
    return option === undefined ? null : messages(option.label);
  };
  const canReset = inTasks && appliedWorkerTaskFilterCount(filters) > 0;

  return (
    <SettingsScreen
      title={gt`Filters`}
      onClose={() => navigation.goBack()}
      trailing={
        Platform.OS === "ios" ? (
          <Toolbar.Button label={gt`Reset`} disabled={!canReset} onPress={resetWorkerFilters} />
        ) : (
          <Button label={gt`Reset`} tone="text" disabled={!canReset} onPress={resetWorkerFilters} />
        )
      }
    >
      <ScreenScrollView
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{
          paddingHorizontal: Platform.OS === "android" ? 16 : 20,
          paddingTop: 12,
          paddingBottom: Math.max(insets.bottom, 18) + 18,
          gap: GAP,
        }}
      >
        <SegmentedControl
          options={TASKS_VIEWS.map((entry) => ({
            value: entry.view,
            label: messages(entry.title),
          }))}
          selected={view}
          onSelect={(next) => chooseTasksView(next, () => navigation.goBack())}
          className="pb-1"
        />
        <LayoutAnimationConfig skipEntering>
          <View style={{ gap: GAP }}>
            {inTasks ? (
              <>
                <FilterSection
                  {...section("project")}
                  title={gt`Project`}
                  none={gt`All projects`}
                  value={
                    projects.find((project) => project.id === filters.projectId)?.title ?? null
                  }
                >
                  {environmentId === null ? null : (
                    <>
                      <ListChoiceRow
                        separated
                        label={gt`All projects`}
                        leading={
                          <TaskProjectBadge
                            environmentId={environmentId}
                            project={null}
                            size={20}
                          />
                        }
                        selected={filters.projectId === null}
                        onPress={() => chooseWorkerFilters({ projectId: null })}
                      />
                      {shownProjects.map((project) => (
                        <ListChoiceRow
                          key={project.id}
                          separated
                          label={project.title}
                          leading={
                            <TaskProjectBadge
                              environmentId={environmentId}
                              project={project}
                              size={20}
                            />
                          }
                          selected={filters.projectId === project.id}
                          onPress={() => chooseWorkerFilters({ projectId: project.id })}
                        />
                      ))}
                      {foldsOthers ? (
                        <MoreRow
                          open={isOpen("otherProjects")}
                          count={others.length}
                          onPress={() => toggle("otherProjects")}
                        />
                      ) : null}
                    </>
                  )}
                </FilterSection>
                <FilterSection
                  {...section("status")}
                  title={gt`Status`}
                  none={gt`All statuses`}
                  value={filters.status}
                >
                  <Choices>
                    <Choice
                      off
                      label={gt`All statuses`}
                      selected={filters.status === null}
                      onPress={() => chooseWorkerFilters({ status: null })}
                    />
                    {statuses.map((status) => (
                      <Choice
                        key={status}
                        label={status}
                        selected={filters.status === status}
                        onPress={() => chooseWorkerFilters({ status })}
                      />
                    ))}
                  </Choices>
                </FilterSection>
                <FilterSection
                  {...section("lastRun")}
                  title={gt`Last run`}
                  none={gt`Any last run`}
                  value={labelOf(LAST_RUN_OPTIONS, filters.lastRun)}
                >
                  <Choices>
                    <Choice
                      off
                      label={gt`Any last run`}
                      selected={filters.lastRun === null}
                      onPress={() => chooseWorkerFilters({ lastRun: null })}
                    />
                    {LAST_RUN_OPTIONS.map((option) => (
                      <Choice
                        key={option.value}
                        label={messages(option.label)}
                        selected={filters.lastRun === option.value}
                        onPress={() => chooseWorkerFilters({ lastRun: option.value })}
                      />
                    ))}
                  </Choices>
                </FilterSection>
                <FilterSection
                  {...section("tags")}
                  title={gt`Tags`}
                  none={gt`All tags`}
                  value={filters.tags.length > 0 ? filters.tags.map(tagLabelOf).join(", ") : null}
                >
                  <Choices>
                    <Choice
                      off
                      label={gt`All tags`}
                      selected={filters.tags.length === 0}
                      onPress={() => chooseWorkerFilters({ tags: [] })}
                    />
                    {tags.map((tag) => (
                      <Choice
                        key={tag}
                        several
                        label={tagLabelOf(tag)}
                        selected={filters.tags.includes(tag)}
                        onPress={() => chooseWorkerFilters({ tags: toggledTag(filters.tags, tag) })}
                      />
                    ))}
                    {loadingTags ? (
                      <AppActivityIndicator
                        size="small"
                        colorClassName="accent-icon-muted"
                        accessibilityLabel={gt`Loading tags`}
                      />
                    ) : null}
                  </Choices>
                </FilterSection>
                <FilterSection
                  {...section("show")}
                  title={gt({
                    context: "filter label: which tasks to show, active or archived",
                  })`Show`}
                  none={labelOf(ARCHIVE_OPTIONS, "active") ?? ""}
                  value={
                    filters.archive === "active" ? null : labelOf(ARCHIVE_OPTIONS, filters.archive)
                  }
                >
                  <Choices>
                    {ARCHIVE_OPTIONS.map((option) => (
                      <Choice
                        key={option.value}
                        off={option.value === "active"}
                        label={messages(option.label)}
                        selected={filters.archive === option.value}
                        onPress={() => chooseWorkerFilters({ archive: option.value })}
                      />
                    ))}
                  </Choices>
                </FilterSection>
              </>
            ) : (
              <Text className="px-4 py-2 text-base text-foreground-muted">
                {gt`Automations have no filters.`}
              </Text>
            )}
            {computers.length > 1 ? (
              <FilterSection
                {...section("environment")}
                title={gt`Environment`}
                none={environment?.environmentLabel ?? ""}
                value={null}
              >
                {computers.map((computer) => (
                  <ListChoiceRow
                    key={computer.environmentId}
                    separated
                    label={computer.environmentLabel}
                    leading={
                      <SymbolView
                        name="desktopcomputer"
                        size={20}
                        tintColorClassName="accent-icon-muted"
                      />
                    }
                    description={computer.connectionState === "connected" ? undefined : gt`Offline`}
                    selected={computer.environmentId === environmentId}
                    onPress={() =>
                      updateTasksPreferences({ environmentId: computer.environmentId })
                    }
                  />
                ))}
              </FilterSection>
            ) : null}
          </View>
        </LayoutAnimationConfig>
      </ScreenScrollView>
    </SettingsScreen>
  );
}

/** One filter: its name, what it is set to while folded, and its choices unfolded below. */
function FilterSection(props: {
  readonly title: string;
  /** What the filter shows while it is off. */
  readonly none: string;
  /** Null while the filter is off. */
  readonly value: string | null;
  readonly open: boolean;
  readonly onToggle: () => void;
  readonly children: ReactNode;
}) {
  const { open, value } = props;
  return (
    <Animated.View
      layout={LAYOUT}
      className="overflow-hidden border-continuous bg-grouped-card"
      style={{ borderRadius: LIST_SECTION_RADIUS }}
    >
      <RowPressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`${props.title}, ${value ?? props.none}`}
        onPress={props.onToggle}
      >
        <View className="min-h-14 flex-row items-center gap-3 px-4 py-3">
          <Text className="shrink-0 text-base font-t3-medium text-foreground">{props.title}</Text>
          <Text
            numberOfLines={1}
            className={cn(
              "min-w-0 flex-1 text-right text-base",
              value === null ? "text-foreground-muted" : "font-t3-medium text-primary-text",
            )}
          >
            {open ? "" : (value ?? props.none)}
          </Text>
          <UpIcon
            name={open ? "chevron-down" : "chevron-right"}
            size={18}
            tintColorClassName="accent-icon-muted"
          />
        </View>
      </RowPressable>
      {open ? (
        <Animated.View entering={FadeIn.duration(140)}>{props.children}</Animated.View>
      ) : null}
    </Animated.View>
  );
}

/** Unfolds the rest of the projects in place. */
function MoreRow(props: {
  readonly open: boolean;
  readonly count: number;
  readonly onPress: () => void;
}) {
  const gt = useGT();
  const { count } = props;
  return (
    <RowPressable
      accessibilityRole="button"
      accessibilityState={{ expanded: props.open }}
      onPress={props.onPress}
      className="border-t border-border-subtle"
    >
      <View className="min-h-14 flex-row items-center gap-3 px-4 py-3">
        <View className="size-6 items-center justify-center">
          <UpIcon
            name={props.open ? "chevron-up" : "chevron-down"}
            size={18}
            tintColorClassName="accent-icon-muted"
          />
        </View>
        <Text className="min-w-0 flex-1 text-base text-foreground-muted">
          {props.open
            ? gt`Show fewer projects`
            : gt`${plural({ count }, { one: part`Show ${{ count }} more project`, other: part`Show ${{ count }} more projects` })}`}
        </Text>
      </View>
    </RowPressable>
  );
}

function Choices(props: { readonly children: ReactNode }) {
  return (
    <View className="flex-row flex-wrap items-center gap-2 px-4 pt-1 pb-4">{props.children}</View>
  );
}

/** A short choice, several to a line. */
function Choice(props: {
  readonly label: string;
  readonly selected: boolean;
  /** Leaves the filter off, so it never looks like one that is on. */
  readonly off?: boolean;
  /** One of several that can be on together, rather than the only one. */
  readonly several?: boolean;
  readonly onPress: () => void;
}) {
  const on = props.selected && !props.off;
  return (
    <Pressable
      accessibilityRole={props.several ? "checkbox" : "radio"}
      accessibilityLabel={props.label}
      accessibilityState={{ checked: props.selected }}
      onPress={props.onPress}
      hitSlop={4}
      className={cn(
        "min-h-11 max-w-full justify-center rounded-full border px-4 active:opacity-70",
        props.selected ? "border-primary" : "border-border-subtle",
        on ? "bg-primary" : "bg-sheet-solid",
      )}
    >
      <Text
        numberOfLines={1}
        className={cn(
          "text-[15px]",
          on ? "text-primary-foreground" : props.selected ? "text-primary-text" : "text-foreground",
        )}
      >
        {props.label}
      </Text>
    </Pressable>
  );
}

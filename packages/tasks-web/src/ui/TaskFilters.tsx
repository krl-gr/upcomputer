import { useState, type ReactNode } from "react";
import { CheckIcon, ChevronDownIcon, ChevronUpIcon, ListFilterIcon } from "lucide-react";
import { part, plural, useGT, useMessages } from "gt-react";
import { TASK_TAG_NONE } from "@t3tools/tasks-contracts/v1";

import { Button, InlineButton } from "../../../../apps/web/src/components/ui/button.tsx";
import {
  Collapsible,
  CollapsiblePanel,
} from "../../../../apps/web/src/components/ui/collapsible.tsx";
import {
  Popover,
  PopoverPopup,
  PopoverTitle,
  PopoverTrigger,
} from "../../../../apps/web/src/components/ui/popover.tsx";
import { Toggle } from "../../../../apps/web/src/components/ui/toggle.tsx";
import {
  SIDEBAR_ROW_HEIGHT,
  SIDEBAR_ROW_INSET,
  SIDEBAR_SECTION_GAP,
  SIDEBAR_SECTION_HEADER_GAP,
} from "../../../../apps/web/src/sidebarMetrics/sidebarMetrics.ts";
import { SidebarSectionHeader } from "../../../../apps/web/src/sidebarProjects/SidebarSectionHeader.tsx";
import { cn } from "../../../../apps/web/src/lib/utils.ts";
import {
  ALL_CHOICE,
  choiceShows,
  type FilterChoice,
  isAllChoice,
  isNoChoice,
  NO_CHOICE,
  toggledChoice,
} from "@t3tools/tasks-client/filterChoice";
import {
  ARCHIVE_OPTIONS,
  DEFAULT_TASKS_PAGE_FILTERS,
  LAST_RUN_OPTIONS,
  appliedTaskFilterCount,
  type TasksPageFilters,
  useOpenFilterSections,
} from "./pageFilters.ts";
import { useFloatingActions } from "./FloatingActions.tsx";

export interface ProjectFilterOption {
  readonly value: string;
  readonly label: string;
  readonly icon: ReactNode;
  /** The list has shown tasks of it; the others fold under More. */
  readonly used: boolean;
}

/** The projects the filters offer, and which of them show. */
export interface TaskProjectFilter {
  readonly options: readonly ProjectFilterOption[];
  readonly choice: FilterChoice;
  readonly onChange: (choice: FilterChoice) => void;
}

interface TaskFiltersProps {
  readonly filters: TasksPageFilters;
  readonly onFiltersChange: (filters: TasksPageFilters) => void;
  readonly projects?: TaskProjectFilter | undefined;
  readonly statusOptions: readonly string[];
  readonly tagOptions: readonly string[];
  /** A tag as people read it. */
  readonly tagLabelOf: (tag: string) => string;
  /**
   * Groups the list by status, when the list can be grouped. A view choice,
   * not a filter: Reset and the button's number leave it out.
   */
  readonly groupByStatus?: boolean;
  readonly onGroupByStatusChange?: (groupByStatus: boolean) => void;
}

interface Option {
  readonly value: string;
  readonly label: string;
}

/**
 * The one Filters button of every Tasks list: how many filters are on, opening
 * them in one column of sections that unfold in place, as on the phone.
 */
export function TaskFiltersButton(
  props: TaskFiltersProps & {
    /** Says "Filters" beside the icon, where the header has the room. */
    readonly labelled?: boolean;
  },
) {
  const gt = useGT();
  const floating = useFloatingActions();
  const count = appliedTaskFilterCount(
    props.filters,
    props.projects !== undefined && !isAllChoice(props.projects.choice),
  );
  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button
            variant={floating ? "floating" : "outline"}
            size={floating ? "icon-floating" : props.labelled || count > 0 ? "sm" : "icon-sm"}
            aria-label={count > 0 ? gt`Filters, ${{ count }} applied` : gt`Filters`}
            data-task-filters-button=""
          />
        }
      >
        <ListFilterIcon />
        {props.labelled && !floating ? gt`Filters` : null}
        {count === 0 ? null : floating ? (
          // A round button has no room beside its icon: the count sits on its edge.
          <span className="absolute -top-1 -right-1 flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-foreground px-1 text-[11px] leading-none font-medium text-background tabular-nums">
            {count}
          </span>
        ) : (
          <span className="text-muted-foreground tabular-nums">{count}</span>
        )}
      </PopoverTrigger>
      <PopoverPopup align="end" width="md" padding="none">
        <TaskFiltersPanel {...props} canReset={count > 0} />
      </PopoverPopup>
    </Popover>
  );
}

/** Every filter in one column. A choice applies at once and the popover stays open for the next. */
function TaskFiltersPanel(props: TaskFiltersProps & { readonly canReset: boolean }) {
  const gt = useGT();
  const m = useMessages();
  const { filters, onFiltersChange, projects } = props;
  const [openSections, setOpenSections] = useOpenFilterSections();
  const section = (id: string) => ({
    open: openSections.includes(id),
    onOpenChange: (open: boolean) =>
      setOpenSections((ids) => [...ids.filter((other) => other !== id), ...(open ? [id] : [])]),
  });
  // Tasks without tags are an option too, so what is lit says it all.
  const tagOptions =
    props.tagOptions.length === 0
      ? []
      : [
          ...props.tagOptions
            .map((value) => ({ value, label: props.tagLabelOf(value) }))
            .sort((left, right) => left.label.localeCompare(right.label)),
          { value: TASK_TAG_NONE, label: gt`No tags` },
        ];
  const plainOptions = (values: readonly string[]): readonly Option[] =>
    values.map((value) => ({ value, label: value }));
  const lastRunOptions = LAST_RUN_OPTIONS.map(({ value, label }) => ({ value, label: m(label) }));
  const archive = filters.archive ?? "active";
  const archiveOptions = ARCHIVE_OPTIONS.map(({ value, label }) => ({ value, label: m(label) }));
  const groupOptions = [
    { value: "status", label: gt`Status` },
    { value: "none", label: gt({ context: "the task list is not grouped" })`None` },
  ];
  return (
    <div className="flex flex-col p-2">
      <div
        className={cn(
          "flex items-center justify-between text-xs",
          SIDEBAR_ROW_HEIGHT,
          SIDEBAR_ROW_INSET,
        )}
      >
        <PopoverTitle>{gt`Filters`}</PopoverTitle>
        <InlineButton
          tone="muted"
          touchTarget="padded"
          disabled={!props.canReset}
          onClick={() => {
            onFiltersChange(DEFAULT_TASKS_PAGE_FILTERS);
            projects?.onChange(ALL_CHOICE);
          }}
        >
          {gt`Reset`}
        </InlineButton>
      </div>
      {projects === undefined ? null : (
        <ChoiceSection
          {...section("project")}
          title={gt`Project`}
          all={gt`All projects`}
          options={projects.options}
          choice={projects.choice}
          onChange={projects.onChange}
        >
          <ProjectRows {...projects} more={section("otherProjects")} />
        </ChoiceSection>
      )}
      <ChoiceSection
        {...section("status")}
        title={gt`Status`}
        all={gt`All statuses`}
        options={plainOptions(props.statusOptions)}
        choice={filters.status}
        onChange={(status) => onFiltersChange({ ...filters, status })}
      />
      <ChoiceSection
        {...section("lastRun")}
        title={gt`Last run`}
        all={gt`Any last run`}
        options={lastRunOptions}
        choice={filters.lastRun}
        onChange={(lastRun) => onFiltersChange({ ...filters, lastRun })}
      />
      <ChoiceSection
        {...section("tags")}
        title={gt`Tags`}
        all={gt`All tags`}
        options={tagOptions}
        choice={filters.tags}
        onChange={(tags) => onFiltersChange({ ...filters, tags })}
      />
      <FilterSection
        {...section("show")}
        title={gt({ context: "filter label: which tasks to show, active or archived" })`Show`}
        summary={archiveOptions.find((option) => option.value === archive)?.label ?? ""}
        applied={archive !== "active"}
      >
        <Pills>
          {ARCHIVE_OPTIONS.map(({ value, label }) => (
            <Pill
              key={value}
              label={m(label)}
              on={value === archive}
              onPress={() => onFiltersChange({ ...filters, archive: value })}
            />
          ))}
        </Pills>
      </FilterSection>
      {props.onGroupByStatusChange === undefined ? null : (
        <FilterSection
          {...section("group")}
          title={gt({ context: "label: what the task list is grouped by" })`Group`}
          summary={groupOptions[props.groupByStatus ? 0 : 1]!.label}
        >
          <Pills>
            {groupOptions.map(({ value, label }) => (
              <Pill
                key={value}
                label={label}
                on={(value === "status") === (props.groupByStatus ?? false)}
                onPress={() => props.onGroupByStatusChange?.(value === "status")}
              />
            ))}
          </Pills>
        </FilterSection>
      )}
    </div>
  );
}

interface SectionProps {
  readonly title: string;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
}

/**
 * One filter, under the header the sidebar and the grouped list give their sections. While
 * folded, the header ends in what the filter shows.
 */
function FilterSection(
  props: SectionProps & {
    readonly summary: string;
    /** The filter narrows the list, so its summary stands out. */
    readonly applied?: boolean;
    /** Ends the header while the section is open. */
    readonly action?: ReactNode;
    readonly children: ReactNode;
  },
) {
  const { open } = props;
  return (
    <div role="group" aria-label={props.title} className={SIDEBAR_SECTION_GAP}>
      <SidebarSectionHeader
        title={props.title}
        open={open}
        onToggle={() => props.onOpenChange(!open)}
        detail={
          open ? null : (
            <span
              dir="auto"
              className={cn(
                "min-w-0 flex-1 truncate ps-3 text-end",
                props.applied && "text-foreground",
              )}
            >
              {props.summary}
            </span>
          )
        }
        action={
          open && props.action ? (
            <span className="flex shrink-0 items-center text-xs">{props.action}</span>
          ) : null
        }
      />
      <Collapsible open={open}>
        <CollapsiblePanel>
          <div className={SIDEBAR_SECTION_HEADER_GAP}>{props.children}</div>
        </CollapsiblePanel>
      </Collapsible>
    </div>
  );
}

/** A filter that shows any number of its options, with one button for all of them or none. */
function ChoiceSection(
  props: SectionProps & {
    /** What the filter is called while it is off. */
    readonly all: string;
    readonly options: readonly Option[];
    readonly choice: FilterChoice;
    readonly onChange: (choice: FilterChoice) => void;
    /** Shows the options another way than as pills. */
    readonly children?: ReactNode;
  },
) {
  const gt = useGT();
  const { all, options, choice, onChange, children, ...section } = props;
  const values = options.map((option) => option.value);
  const isAll = isAllChoice(choice);
  const names = choice.values
    .map((value) => options.find((option) => option.value === value)?.label ?? value)
    .join(", ");
  return (
    <FilterSection
      {...section}
      summary={
        isAll
          ? all
          : isNoChoice(choice)
            ? gt({ context: "a filter with none of its options selected" })`None`
            : choice.mode === "only"
              ? names
              : gt`All except ${{ names }}`
      }
      applied={!isAll}
      action={
        options.length === 0 ? null : (
          <InlineButton
            tone="muted"
            touchTarget="padded"
            onClick={() => onChange(isAll ? NO_CHOICE : ALL_CHOICE)}
          >
            {isAll ? gt`Deselect all` : gt`Select all`}
          </InlineButton>
        )
      }
    >
      {options.length === 0 ? (
        <p className={cn("pb-1 text-sm text-muted-foreground", SIDEBAR_ROW_INSET)}>
          {gt({
            context: "a filter without options, such as Tags before any task has one",
          })`None yet`}
        </p>
      ) : (
        (children ?? (
          <Pills>
            {options.map((option) => (
              <Pill
                key={option.value}
                label={option.label}
                on={choiceShows(choice, option.value)}
                onPress={() => onChange(toggledChoice(choice, option.value, values))}
              />
            ))}
          </Pills>
        ))
      )}
    </FilterSection>
  );
}

function Pills(props: { readonly children: ReactNode }) {
  return (
    <div className={cn("flex flex-wrap gap-1.5 pb-1", SIDEBAR_ROW_INSET)}>{props.children}</div>
  );
}

function Pill(props: {
  readonly label: string;
  readonly on: boolean;
  readonly onPress: () => void;
}) {
  return (
    <Toggle variant="choice" size="compact" pressed={props.on} onPressedChange={props.onPress}>
      <span className="max-w-60 truncate">{props.label}</span>
    </Toggle>
  );
}

/** The projects as rows with their badges, those without tasks folded under More. */
function ProjectRows(
  props: TaskProjectFilter & {
    readonly more: Pick<SectionProps, "open" | "onOpenChange">;
  },
) {
  const gt = useGT();
  const { options, choice, onChange, more } = props;
  const values = options.map((option) => option.value);
  // Kept while the rows are on screen: a pick never moves the row under the pointer.
  const [first] = useState(
    () =>
      new Set(
        options
          .filter((option) => option.used || choice.values.includes(option.value))
          .map((option) => option.value),
      ),
  );
  const used = options.filter((option) => first.has(option.value));
  const others = options.filter((option) => !first.has(option.value));
  const folds = used.length > 0 && others.length > 0;
  const count = others.length;
  return (
    <div className="flex flex-col">
      {(folds && !more.open ? used : [...used, ...others]).map((option) => (
        <ProjectRow
          key={option.value}
          label={option.label}
          icon={option.icon}
          on={choiceShows(choice, option.value)}
          onPress={() => onChange(toggledChoice(choice, option.value, values))}
        />
      ))}
      {folds ? (
        <button
          type="button"
          aria-expanded={more.open}
          onClick={() => more.onOpenChange(!more.open)}
          className={cn(ROW_CLASS, "text-muted-foreground")}
        >
          <span className="flex size-4 shrink-0 items-center justify-center">
            {more.open ? (
              <ChevronUpIcon className="size-3.5" />
            ) : (
              <ChevronDownIcon className="size-3.5" />
            )}
          </span>
          {more.open
            ? gt`Show fewer projects`
            : gt`${plural({ count }, { one: part`Show ${{ count }} more project`, other: part`Show ${{ count }} more projects` })}`}
        </button>
      ) : null}
    </div>
  );
}

const ROW_CLASS =
  "flex h-8 w-full cursor-pointer items-center gap-2 rounded-md px-2 text-start text-sm outline-none hover:bg-sidebar-row-hover focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring pointer-coarse:h-11";

function ProjectRow(props: {
  readonly label: string;
  readonly icon: ReactNode;
  readonly on: boolean;
  readonly onPress: () => void;
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={props.on}
      onClick={props.onPress}
      className={cn(ROW_CLASS, !props.on && "text-muted-foreground")}
    >
      <span className="flex size-4 shrink-0 items-center justify-center">{props.icon}</span>
      <span className="min-w-0 flex-1 truncate">{props.label}</span>
      {props.on ? <CheckIcon aria-hidden className="size-3.5 shrink-0" /> : null}
    </button>
  );
}

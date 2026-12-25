import { msg, n, part as gtPart, plural, useGT, useLocale, useMessages } from "gt-react";
import { useState } from "react";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  ChevronsLeftIcon,
  ChevronsRightIcon,
  MoreHorizontalIcon,
  XIcon,
} from "lucide-react";

import { Button } from "../../../../../apps/web/src/components/ui/button.tsx";
import { Calendar } from "../../../../../apps/web/src/components/ui/calendar.tsx";
import { Label } from "../../../../../apps/web/src/components/ui/label.tsx";
import {
  Popover,
  PopoverPopup,
  PopoverTrigger,
} from "../../../../../apps/web/src/components/ui/popover.tsx";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "../../../../../apps/web/src/components/ui/select.tsx";
import { Switch } from "../../../../../apps/web/src/components/ui/switch.tsx";
import { isElectron } from "../../../../../apps/web/src/env.ts";
import { WorkspacePageHeader } from "../../../../../apps/web/src/extensionApi.ts";
import {
  ToggleGroup,
  ToggleGroupItem,
} from "../../../../../apps/web/src/components/ui/toggle-group.tsx";
import type { PlannerPreferences } from "../data/preferences.ts";
import {
  DAY_COUNT_OPTIONS,
  dateKeyOf,
  dateOfKey,
  type DayCount,
} from "@t3tools/tasks-client/planner/dates";
import { formatDuration } from "../logic/time.ts";
import { IconAction } from "./IconAction.tsx";
import { usePlanner } from "./plannerContext.ts";
import { ReminderSettings } from "./ReminderSettings.tsx";
import { ConfirmDeleteDialog } from "./TaskDialogs.tsx";

/** By `Date.getDay`, Sunday first. */
const WEEKDAYS = [
  msg("Sunday"),
  msg("Monday"),
  msg("Tuesday"),
  msg("Wednesday"),
  msg("Thursday"),
  msg("Friday"),
  msg("Saturday"),
];
const DEFAULT_DURATIONS = [15, 20, 30, 45, 60, 90, 120];

/**
 * The planner settings (wande's Settings tab, the planner part): view
 * preferences per device, then the server's reminder settings. A submenu of
 * the week header's menu.
 */
function PlannerSettings(props: {
  readonly onChange: (patch: Partial<PlannerPreferences>) => void;
}) {
  const gt = useGT();
  const m = useMessages();
  const { preferences } = usePlanner();
  return (
    <Popover>
      <PopoverTrigger render={<Button size="sm" variant="ghost" className="justify-start" />}>
        {gt`Settings`}
      </PopoverTrigger>
      <PopoverPopup align="end" side="left" width="sm">
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <Label>{gt`Week starts on`}</Label>
            <Select
              value={String(preferences.weekStartDay)}
              onValueChange={(value) => {
                if (value !== null) props.onChange({ weekStartDay: Number(value) });
              }}
            >
              <SelectTrigger size="sm">
                <SelectValue>{m(WEEKDAYS[preferences.weekStartDay])}</SelectValue>
              </SelectTrigger>
              <SelectPopup>
                {WEEKDAYS.map((day, index) => (
                  <SelectItem key={day} value={String(index)}>
                    {m(day)}
                  </SelectItem>
                ))}
              </SelectPopup>
            </Select>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label>{gt`Default task duration`}</Label>
            <Select
              value={String(preferences.defaultTaskDuration)}
              onValueChange={(value) => {
                if (value !== null) props.onChange({ defaultTaskDuration: Number(value) });
              }}
            >
              <SelectTrigger size="sm">
                <SelectValue>{formatDuration(preferences.defaultTaskDuration, gt)}</SelectValue>
              </SelectTrigger>
              <SelectPopup>
                {[...new Set([...DEFAULT_DURATIONS, preferences.defaultTaskDuration])]
                  .sort((a, b) => a - b)
                  .map((minutes) => (
                    <SelectItem key={minutes} value={String(minutes)}>
                      {formatDuration(minutes, gt)}
                    </SelectItem>
                  ))}
              </SelectPopup>
            </Select>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label>{gt`Default routine duration`}</Label>
            <Select
              value={String(preferences.defaultRoutineDuration)}
              onValueChange={(value) => {
                if (value !== null) props.onChange({ defaultRoutineDuration: Number(value) });
              }}
            >
              <SelectTrigger size="sm">
                <SelectValue>{formatDuration(preferences.defaultRoutineDuration, gt)}</SelectValue>
              </SelectTrigger>
              <SelectPopup>
                {[...new Set([...DEFAULT_DURATIONS, preferences.defaultRoutineDuration])]
                  .sort((a, b) => a - b)
                  .map((minutes) => (
                    <SelectItem key={minutes} value={String(minutes)}>
                      {formatDuration(minutes, gt)}
                    </SelectItem>
                  ))}
              </SelectPopup>
            </Select>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label>{gt`Card style`}</Label>
            <ToggleGroup
              value={[preferences.cardStyle]}
              onValueChange={(value) => {
                const next = value[0];
                if (next === "classic" || next === "modern") props.onChange({ cardStyle: next });
              }}
            >
              <ToggleGroupItem value="classic">
                {gt({ context: "card style" })`Classic`}
              </ToggleGroupItem>
              <ToggleGroupItem value="modern">
                {gt({ context: "card style" })`Modern`}
              </ToggleGroupItem>
            </ToggleGroup>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label>{gt`Calendar slot height`}</Label>
            <ToggleGroup
              value={[String(preferences.slotHeight)]}
              onValueChange={(value) => {
                const next = Number(value[0]);
                if (next) props.onChange({ slotHeight: next });
              }}
            >
              {[10, 15, 20, 30].map((height) => (
                <ToggleGroupItem key={height} value={String(height)}>
                  {height}px
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </div>
          <Label className="flex items-center justify-between gap-3">
            {gt`Show schedule counters`}
            <Switch
              checked={preferences.showProgress}
              onCheckedChange={(checked) => props.onChange({ showProgress: checked })}
            />
          </Label>
          <div className="border-t pt-4">
            <ReminderSettings />
          </div>
        </div>
      </PopoverPopup>
    </Popover>
  );
}

/**
 * Wande's week header: month and year, `<< < Today > >>`, the three-dots
 * popover (go to date, select items, days shown, view) and, in selection
 * mode, Move, Copy and Delete for the selected entries.
 */
export function WeekHeader(props: {
  readonly startDate: string;
  readonly dayCount: DayCount;
  readonly onNavigate: (
    to: "previous-week" | "previous-day" | "today" | "next-day" | "next-week",
  ) => void;
  readonly onGoToDate: (date: string) => void;
  readonly onDayCountChange: (dayCount: DayCount) => void;
  readonly onPreferencesChange: (patch: Partial<PlannerPreferences>) => void;
  readonly selectionMode: boolean;
  readonly selectedCount: number;
  readonly onSelectionModeChange: (active: boolean) => void;
  readonly onMoveSelected: (date: string) => void;
  readonly onCopySelected: (dates: readonly string[], at: "top" | "bottom") => void;
  readonly onDeleteSelected: () => void;
  /**
   * On the page the header is in the title bar: its right half beside the
   * list, or the whole row when stacked. In the right panel it is a plain row.
   */
  readonly titleBar: boolean;
  /** Stacked on the page: the planner's first row, so it clears the collapsed sidebar. */
  readonly leftEdge: boolean;
}) {
  const gt = useGT();
  const locale = useLocale();
  const { preferences } = usePlanner();
  const header = {
    electron: isElectron && props.titleBar,
    clearCollapsedSidebar: props.leftEdge,
    // A container, so the day steps give way when its full row does not fit.
    className: "@container justify-between border-b border-border",
  };
  const [menuOpen, setMenuOpen] = useState(false);
  const [goToOpen, setGoToOpen] = useState(false);
  const [moveOpen, setMoveOpen] = useState(false);
  const [copyOpen, setCopyOpen] = useState(false);
  const [copyDates, setCopyDates] = useState<Date[]>([]);
  const [copyAt, setCopyAt] = useState<"top" | "bottom">("bottom");
  const [deleting, setDeleting] = useState(false);
  const first = dateOfKey(props.startDate);
  const weekStartsOn = preferences.weekStartDay as 0;
  const none = props.selectedCount === 0;

  if (props.selectionMode)
    return (
      <WorkspacePageHeader {...header}>
        <h2 className="text-sm font-semibold text-foreground">
          {gt({ context: "heading of the selected entries" })`Selected`}{" "}
          <span className="font-medium text-muted-foreground tabular-nums">
            {gt`${plural({ count: props.selectedCount }, { one: gtPart`${n} item`, other: gtPart`${n} items` })}`}
          </span>
        </h2>
        <div className="flex items-center gap-1">
          <Popover open={moveOpen} onOpenChange={setMoveOpen}>
            <PopoverTrigger render={<Button size="sm" variant="ghost" disabled={none} />}>
              {gt({ context: "button that moves the selected entries to a date" })`Move`}
            </PopoverTrigger>
            <PopoverPopup align="end">
              <Calendar
                mode="single"
                weekStartsOn={weekStartsOn}
                captionLayout="dropdown"
                onSelect={(date) => {
                  if (!date) return;
                  setMoveOpen(false);
                  props.onMoveSelected(dateKeyOf(date));
                }}
              />
            </PopoverPopup>
          </Popover>
          <Popover
            open={copyOpen}
            onOpenChange={(open) => {
              setCopyOpen(open);
              if (!open) {
                setCopyDates([]);
                setCopyAt("bottom");
              }
            }}
          >
            <PopoverTrigger render={<Button size="sm" variant="ghost" disabled={none} />}>
              {gt({ context: "button that copies the selected entries to dates" })`Copy`}
            </PopoverTrigger>
            <PopoverPopup align="end">
              <div className="flex flex-col gap-3">
                <Calendar
                  mode="multiple"
                  selected={copyDates}
                  weekStartsOn={weekStartsOn}
                  captionLayout="dropdown"
                  onSelect={(dates) => setCopyDates(dates ?? [])}
                />
                <Select
                  value={copyAt}
                  onValueChange={(value) => {
                    if (value === "top" || value === "bottom") setCopyAt(value);
                  }}
                >
                  <SelectTrigger size="sm" aria-label={gt`Position`}>
                    <SelectValue>
                      {copyAt === "top" ? gt`Position: At top` : gt`Position: At bottom`}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectPopup>
                    <SelectItem value="bottom">{gt`At bottom`}</SelectItem>
                    <SelectItem value="top">{gt`At top`}</SelectItem>
                  </SelectPopup>
                </Select>
                <div className="flex gap-2">
                  <Button
                    className="flex-1"
                    size="sm"
                    variant="outline"
                    disabled={copyDates.length === 0}
                    onClick={() => setCopyDates([])}
                  >
                    {gt`Clear`}
                  </Button>
                  <Button
                    className="flex-1"
                    size="sm"
                    disabled={copyDates.length === 0}
                    onClick={() => {
                      props.onCopySelected(copyDates.map(dateKeyOf), copyAt);
                      setCopyOpen(false);
                      setCopyDates([]);
                    }}
                  >
                    {gt({ context: "button that copies the selected entries to dates" })`Copy`}
                  </Button>
                </div>
              </div>
            </PopoverPopup>
          </Popover>
          <Button size="sm" variant="destructive" disabled={none} onClick={() => setDeleting(true)}>
            {gt`Delete`}
          </Button>
          <IconAction
            label={gt`Cancel`}
            size="icon-sm"
            onClick={() => props.onSelectionModeChange(false)}
          >
            <XIcon />
          </IconAction>
        </div>
        <ConfirmDeleteDialog
          open={deleting}
          title={gt`Delete selected entries`}
          description={gt`${plural({ count: props.selectedCount }, { one: gtPart`${n} entry is taken off the schedule. The tasks stay.`, other: gtPart`${n} entries are taken off the schedule. The tasks stay.` })}`}
          onOpenChange={setDeleting}
          onConfirm={props.onDeleteSelected}
        />
      </WorkspacePageHeader>
    );

  return (
    <WorkspacePageHeader {...header}>
      <h2 className="truncate text-sm font-semibold text-foreground">
        {first.toLocaleDateString(locale, { month: "long" })}{" "}
        <span className="text-muted-foreground">{first.getFullYear()}</span>
      </h2>
      <div className="flex items-center gap-1">
        <IconAction
          label={gt`Previous week`}
          track="planner.change_day"
          variant="outline"
          size="icon-sm"
          onClick={() => props.onNavigate("previous-week")}
        >
          <ChevronsLeftIcon />
        </IconAction>
        <IconAction
          label={gt`Previous day`}
          track="planner.change_day"
          variant="outline"
          size="icon-sm"
          className="@max-[22rem]:hidden"
          onClick={() => props.onNavigate("previous-day")}
        >
          <ChevronLeftIcon />
        </IconAction>
        <Button
          size="sm"
          variant="outline"
          data-track="planner.change_day"
          onClick={() => props.onNavigate("today")}
        >
          {gt`Today`}
        </Button>
        <IconAction
          label={gt`Next day`}
          track="planner.change_day"
          variant="outline"
          size="icon-sm"
          className="@max-[22rem]:hidden"
          onClick={() => props.onNavigate("next-day")}
        >
          <ChevronRightIcon />
        </IconAction>
        <IconAction
          label={gt`Next week`}
          track="planner.change_day"
          variant="outline"
          size="icon-sm"
          onClick={() => props.onNavigate("next-week")}
        >
          <ChevronsRightIcon />
        </IconAction>
        <Popover open={menuOpen} onOpenChange={setMenuOpen}>
          <PopoverTrigger
            render={
              <Button
                size="icon-sm"
                variant="outline"
                aria-label={gt`View options`}
                data-track="planner.view_options"
              />
            }
          >
            <MoreHorizontalIcon />
          </PopoverTrigger>
          <PopoverPopup align="end" padding="compact">
            <div className="flex w-fit flex-col gap-1">
              <Popover open={goToOpen} onOpenChange={setGoToOpen}>
                <PopoverTrigger
                  render={<Button size="sm" variant="ghost" className="justify-start" />}
                >
                  {gt`Go to date`}
                </PopoverTrigger>
                <PopoverPopup align="end" side="left">
                  <Calendar
                    mode="single"
                    weekStartsOn={weekStartsOn}
                    captionLayout="dropdown"
                    defaultMonth={first}
                    onSelect={(date) => {
                      if (!date) return;
                      setGoToOpen(false);
                      setMenuOpen(false);
                      props.onGoToDate(dateKeyOf(date));
                    }}
                  />
                </PopoverPopup>
              </Popover>
              <Button
                size="sm"
                variant="ghost"
                className="justify-start"
                onClick={() => {
                  setMenuOpen(false);
                  props.onSelectionModeChange(true);
                }}
              >
                {gt`Select items`}
              </Button>
              <PlannerSettings onChange={props.onPreferencesChange} />
              <span className="px-2 pt-2 text-xs font-semibold text-muted-foreground">
                {gt`Days shown`}
              </span>
              <ToggleGroup
                className="w-full"
                value={[String(props.dayCount)]}
                onValueChange={(value) => {
                  const next = Number(value[0]);
                  if (DAY_COUNT_OPTIONS.includes(next as DayCount))
                    props.onDayCountChange(next as DayCount);
                }}
              >
                {DAY_COUNT_OPTIONS.map((count) => (
                  <ToggleGroupItem key={count} value={String(count)} className="flex-1">
                    {count}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
              <span className="px-2 pt-2 text-xs font-semibold text-muted-foreground">
                {gt({ context: "heading: how the week is shown" })`View`}
              </span>
              <ToggleGroup
                className="w-full"
                value={[preferences.weekViewMode]}
                onValueChange={(value) => {
                  const next = value[0];
                  if (next === "queue" || next === "calendar")
                    props.onPreferencesChange({ weekViewMode: next });
                }}
              >
                <ToggleGroupItem value="queue" className="flex-1">
                  {gt({ context: "week view that lists each day's entries in order" })`Queue`}
                </ToggleGroupItem>
                <ToggleGroupItem value="calendar" className="flex-1">
                  {gt({ context: "week view with entries placed by time" })`Calendar`}
                </ToggleGroupItem>
              </ToggleGroup>
            </div>
          </PopoverPopup>
        </Popover>
      </div>
    </WorkspacePageHeader>
  );
}

import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { localeWeekStart, type DateKey } from "@t3tools/tasks-client/planner/dates";
import { errorMessage, type PlannerStore } from "@t3tools/tasks-client/planner/plannerStore";
import type {
  TaskScheduleEntry,
  TaskScheduleEntryId,
  TaskScheduleSettings,
  TaskScheduleSettingsUpdateInput,
} from "@t3tools/tasks-contracts/v1";
import { useGT } from "gt-react-native";
import { useEffect, useState, type ReactNode } from "react";
import { Alert, ScrollView, View } from "react-native";

import { AppText as Text } from "../../../components/ui/AppText";
import { Button } from "../../../components/ui/Button";
import { ListSection } from "../../../components/ui/ListSection";
import { Menu } from "../../../components/ui/Menu";
import { SegmentedControl } from "../../../components/ui/SegmentedControl";
import { Sheet } from "../../../components/ui/Sheet";
import { ThemedSwitch } from "../../../components/ui/ThemedSwitch";
import { cn } from "../../../lib/cn";
import { RowControl } from "../RowControl";
import { updateTasksPreferences, useTasksPreferences } from "../tasksPreferences";
import { readTasksClient } from "../tasksRpc";
import { MonthCalendar } from "./MonthCalendar";
import { PlannerDurationField } from "./PlannerDurationField";
import { PlannerTimeField } from "./PlannerTimeField";
import { PlannerTimeZonePicker } from "./PlannerTimeZonePicker";
import { timeZoneLabel, type DayEntry } from "./plannerState";
import { IANA_TIME_ZONES } from "./timeZoneNames";
import { formatDuration } from "./plannerText";

function SheetBody(props: { readonly compact?: boolean; readonly children: ReactNode }) {
  return (
    // Starts below the sheet's translucent header, which otherwise covers the first row.
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      contentContainerClassName={props.compact ? "gap-2 px-5 pt-1 pb-6" : "gap-4 px-5 pt-2 pb-10"}
    >
      {props.children}
    </ScrollView>
  );
}

/** One date from the month calendar: the desktop's Go to date, and Move for selected entries. */
export function DateSheet(props: {
  readonly title: string;
  readonly locale: string;
  readonly weekStartDay: number;
  readonly initialMonth: DateKey;
  /** The date marked as the current one, such as an entry's own day. */
  readonly selected?: DateKey;
  readonly onPick: (date: DateKey) => void;
  readonly onClose: () => void;
}) {
  return (
    <Sheet title={props.title} onClose={props.onClose}>
      <SheetBody>
        <MonthCalendar
          locale={props.locale}
          weekStartDay={props.weekStartDay}
          initialMonth={props.initialMonth}
          selected={props.selected === undefined ? [] : [props.selected]}
          onPress={props.onPick}
        />
      </SheetBody>
    </Sheet>
  );
}

/** The desktop's "Add to the schedule" for one task: a day, and a time and duration if it has them. */
export function AddEntrySheet(props: {
  readonly locale: string;
  readonly weekStartDay: number;
  readonly initialMonth: DateKey;
  readonly onAdd: (input: {
    readonly date: DateKey;
    readonly startTime?: string;
    readonly durationMinutes?: number;
  }) => void;
  readonly onClose: () => void;
}) {
  const gt = useGT();
  const [date, setDate] = useState<DateKey | null>(null);
  const [time, setTime] = useState<string | null>(null);
  const [duration, setDuration] = useState<number | null>(null);
  return (
    <Sheet title={gt`Add to the schedule`} onClose={props.onClose}>
      <SheetBody compact>
        <MonthCalendar
          compact
          locale={props.locale}
          weekStartDay={props.weekStartDay}
          initialMonth={props.initialMonth}
          selected={date === null ? [] : [date]}
          onPress={setDate}
        />
        {/* Add stays beside the fields, which wrap on a narrow phone, so it shows at half height. */}
        <View className="flex-row items-center gap-2">
          <View className="min-w-0 flex-1 flex-row flex-wrap items-center gap-x-2 gap-y-1.5">
            <PlannerTimeField value={time} onChange={setTime} locale={props.locale} />
            <PlannerDurationField value={duration} onChange={setDuration} />
          </View>
          {/* A plain view, which the row centers: Android's button aligns itself to the top. */}
          <View>
            <Button
              size="compact"
              tone="primary"
              label={gt({ context: "button that adds the entry to the schedule" })`Add`}
              disabled={date === null}
              onPress={() => {
                if (date === null) return;
                props.onAdd({
                  date,
                  ...(time !== null ? { startTime: time } : {}),
                  ...(duration !== null ? { durationMinutes: duration } : {}),
                });
              }}
            />
          </View>
        </View>
      </SheetBody>
    </Sheet>
  );
}

/** The desktop's Copy for selected entries: several dates, the position, then Clear and Copy. */
export function CopySheet(props: {
  readonly locale: string;
  readonly weekStartDay: number;
  readonly initialMonth: DateKey;
  readonly onCopy: (dates: readonly DateKey[], at: "top" | "bottom") => void;
  readonly onClose: () => void;
}) {
  const gt = useGT();
  const [dates, setDates] = useState<readonly DateKey[]>([]);
  const [at, setAt] = useState<"top" | "bottom">("bottom");
  return (
    <Sheet
      title={gt({ context: "button that copies the selected entries to dates" })`Copy`}
      onClose={props.onClose}
    >
      <SheetBody compact>
        <MonthCalendar
          compact
          locale={props.locale}
          weekStartDay={props.weekStartDay}
          initialMonth={props.initialMonth}
          selected={dates}
          onPress={(date) =>
            setDates(
              dates.includes(date) ? dates.filter((other) => other !== date) : [...dates, date],
            )
          }
        />
        {/* One row, so Clear and Copy show without scrolling at the sheet's first height. */}
        <View className="flex-row flex-wrap items-center gap-2">
          <Menu
            title={gt`Position`}
            actions={[
              { id: "bottom", title: gt`At bottom`, state: at === "bottom" ? "on" : "off" },
              { id: "top", title: gt`At top`, state: at === "top" ? "on" : "off" },
            ]}
            onPressAction={({ nativeEvent }) =>
              setAt(nativeEvent.event === "top" ? "top" : "bottom")
            }
          >
            <RowControl
              outlined
              picker
              label={at === "top" ? gt`At top` : gt`At bottom`}
              accessibilityLabel={at === "top" ? gt`Position: At top` : gt`Position: At bottom`}
            />
          </Menu>
          <View className="flex-1" />
          <Button
            size="compact"
            tone="text"
            label={gt`Clear`}
            disabled={dates.length === 0}
            onPress={() => setDates([])}
          />
          <Button
            size="compact"
            tone="primary"
            label={gt({ context: "button that copies the selected entries to dates" })`Copy`}
            disabled={dates.length === 0}
            onPress={() => props.onCopy(dates, at)}
          />
        </View>
      </SheetBody>
    </Sheet>
  );
}

function SettingRow(props: {
  readonly label: string;
  readonly first?: boolean;
  readonly disabled?: boolean;
  /** Under the label, for a control too wide to sit beside it. */
  readonly stacked?: boolean;
  readonly children: ReactNode;
}) {
  return (
    <View
      className={cn(
        "min-h-14 gap-2 px-4 py-2.5",
        props.stacked ? "justify-center" : "flex-row items-center justify-between",
        !props.first && "border-t border-border-subtle",
        props.disabled && "opacity-45",
      )}
    >
      <Text textRole="body" className="shrink text-foreground">
        {props.label}
      </Text>
      {props.children}
    </View>
  );
}

const DEFAULT_DURATIONS = [15, 20, 30, 45, 60, 90, 120];
const LEAD_MINUTES = [0, 5, 10, 15, 30, 60];
const SLOT_HEIGHTS = [10, 15, 20, 30] as const;

function deviceTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
}

/** Every zone the engine knows, else the built-in list, with this device's and the saved one. */
function timeZones(saved: string | null): string[] {
  let zones: readonly string[] = [];
  try {
    zones =
      (Intl as typeof Intl & { supportedValuesOf?: (key: string) => string[] }).supportedValuesOf?.(
        "timeZone",
      ) ?? [];
  } catch {
    zones = [];
  }
  if (zones.length === 0) zones = IANA_TIME_ZONES;
  return [...new Set([...zones, deviceTimeZone(), ...(saved ? [saved] : [])])].sort();
}

function DurationSetting(props: {
  readonly label: string;
  readonly value: number;
  readonly first?: boolean;
  readonly onChange: (minutes: number) => void;
}) {
  const gt = useGT();
  const choices = [...new Set([...DEFAULT_DURATIONS, props.value])].sort((a, b) => a - b);
  return (
    <SettingRow label={props.label} first={props.first}>
      <Menu
        title={props.label}
        actions={choices.map((minutes) => ({
          id: String(minutes),
          title: formatDuration(minutes, gt),
          state: minutes === props.value ? ("on" as const) : ("off" as const),
        }))}
        onPressAction={({ nativeEvent }) => props.onChange(Number(nativeEvent.event))}
      >
        <RowControl
          outlined
          picker
          label={formatDuration(props.value, gt)}
          accessibilityLabel={`${props.label}, ${formatDuration(props.value, gt)}`}
        />
      </Menu>
    </SettingRow>
  );
}

/**
 * The desktop planner's Settings: the view preferences this phone keeps, then the computer's
 * reminder settings, which apply on every device.
 */
export function SettingsSheet(props: {
  readonly environmentId: EnvironmentId;
  readonly locale: string;
  readonly canEdit: boolean;
  readonly onClose: () => void;
}) {
  const gt = useGT();
  const preferences = useTasksPreferences();
  const schedule = useScheduleSettings(props.environmentId);
  const [pickingZone, setPickingZone] = useState(false);
  const weekStartDay = preferences.weekStartDay ?? localeWeekStart(props.locale);
  const weekday = (index: number) =>
    new Date(2024, 0, 7 + index).toLocaleDateString(props.locale, { weekday: "long" });
  if (pickingZone && schedule.settings) {
    const settings = schedule.settings;
    return (
      <Sheet title={gt`Time zone of the schedule`} onClose={props.onClose}>
        <PlannerTimeZonePicker
          value={settings.scheduleTimeZone}
          serverZone={settings.serverTimeZone}
          deviceZone={deviceTimeZone()}
          zones={timeZones(settings.scheduleTimeZone)}
          onPick={(scheduleTimeZone) => {
            setPickingZone(false);
            if (scheduleTimeZone !== settings.scheduleTimeZone)
              schedule.update({ scheduleTimeZone });
          }}
          onCancel={() => setPickingZone(false)}
        />
      </Sheet>
    );
  }
  return (
    <Sheet title={gt`Settings`} onClose={props.onClose}>
      <SheetBody>
        <ListSection>
          <SettingRow first label={gt`Week starts on`}>
            <Menu
              title={gt`Week starts on`}
              actions={Array.from({ length: 7 }, (_, index) => ({
                id: String(index),
                title: weekday(index),
                state: index === weekStartDay ? ("on" as const) : ("off" as const),
              }))}
              onPressAction={({ nativeEvent }) =>
                updateTasksPreferences({
                  weekStartDay: Number(nativeEvent.event) as 0 | 1 | 2 | 3 | 4 | 5 | 6,
                })
              }
            >
              <RowControl
                outlined
                picker
                label={weekday(weekStartDay)}
                accessibilityLabel={gt`Week starts on, ${{ day: weekday(weekStartDay) }}`}
              />
            </Menu>
          </SettingRow>
          <DurationSetting
            label={gt`Default task duration`}
            value={preferences.defaultTaskDuration}
            onChange={(minutes) => updateTasksPreferences({ defaultTaskDuration: minutes })}
          />
          <DurationSetting
            label={gt`Default routine duration`}
            value={preferences.defaultRoutineDuration}
            onChange={(minutes) => updateTasksPreferences({ defaultRoutineDuration: minutes })}
          />
          <SettingRow label={gt`Card style`}>
            <SegmentedControl
              size="compact"
              variant="card"
              role="button"
              className="w-44"
              options={[
                { value: "classic" as const, label: gt({ context: "card style" })`Classic` },
                { value: "modern" as const, label: gt({ context: "card style" })`Modern` },
              ]}
              selected={preferences.cardStyle}
              onSelect={(cardStyle) => updateTasksPreferences({ cardStyle })}
            />
          </SettingRow>
          <SettingRow stacked label={gt`Calendar slot height`}>
            <SegmentedControl
              size="compact"
              variant="card"
              role="button"
              options={SLOT_HEIGHTS.map((height) => ({ value: height, label: `${height}px` }))}
              selected={preferences.slotHeight}
              onSelect={(slotHeight) => updateTasksPreferences({ slotHeight })}
            />
          </SettingRow>
          <SettingRow label={gt`Show schedule counters`}>
            <ThemedSwitch
              accessibilityLabel={gt`Show schedule counters`}
              value={preferences.showProgress}
              onValueChange={(showProgress) => updateTasksPreferences({ showProgress })}
            />
          </SettingRow>
        </ListSection>
        <ReminderSettings
          schedule={schedule}
          canEdit={props.canEdit}
          onPickZone={() => setPickingZone(true)}
        />
      </SheetBody>
    </Sheet>
  );
}

interface ScheduleSettingsState {
  readonly settings: TaskScheduleSettings | null;
  readonly loadFailed: boolean;
  readonly retry: () => void;
  readonly update: (patch: TaskScheduleSettingsUpdateInput) => void;
}

/** The computer's reminder settings, read when the sheet opens and again on Retry. */
function useScheduleSettings(environmentId: EnvironmentId): ScheduleSettingsState {
  const gt = useGT();
  const [settings, setSettings] = useState<TaskScheduleSettings | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- reads the computer's reminder settings when the sheet opens, and again on Retry
  useEffect(() => {
    let live = true;
    readTasksClient(environmentId)
      .tasks.getScheduleSettings({})
      .then(
        (result) => {
          if (live) setSettings(result);
        },
        () => {
          if (live) setLoadFailed(true);
        },
      );
    return () => {
      live = false;
    };
    // oxlint-disable-next-line react/exhaustive-effect-dependencies -- attempt re-runs the load on Retry
  }, [environmentId, attempt]);
  return {
    settings,
    loadFailed,
    retry: () => {
      setLoadFailed(false);
      setAttempt(attempt + 1);
    },
    update: (patch) =>
      void readTasksClient(environmentId)
        .tasks.updateScheduleSettings(patch)
        .then(setSettings, (error: unknown) =>
          Alert.alert(gt`Couldn't change the reminder settings`, errorMessage(error)),
        ),
  };
}

/**
 * Reminders and the schedule's time zone, kept by the computer: on or off, how long before a
 * timed entry, and the zone its dates and times are in.
 */
function ReminderSettings(props: {
  readonly schedule: ScheduleSettingsState;
  readonly canEdit: boolean;
  readonly onPickZone: () => void;
}) {
  const gt = useGT();
  const { settings, update } = props.schedule;
  if (!settings && props.schedule.loadFailed)
    return (
      <View className="items-start gap-2 px-2">
        <Text textRole="footnote" className="text-foreground-muted">
          {gt`Up.computer couldn't load your reminder settings from this computer.`}
        </Text>
        <Button size="compact" label={gt`Retry`} onPress={props.schedule.retry} />
      </View>
    );
  if (!settings)
    return (
      <Text textRole="footnote" className="px-2 text-foreground-muted">
        {gt`Loading the reminder settings…`}
      </Text>
    );
  const lead = (minutes: number) =>
    minutes === 0 ? gt`At the start` : formatDuration(minutes, gt);
  const serverZone = gt`Server's (${{ zone: settings.serverTimeZone }})`;
  const zone = settings.scheduleTimeZone ?? settings.serverTimeZone;
  const device = deviceTimeZone();
  return (
    <ListSection
      footer={
        zone !== device
          ? gt`Times are reminded as ${{ zone }} time; this device is on ${{ browser: device }}.`
          : undefined
      }
    >
      <SettingRow first label={gt`Reminders`}>
        <ThemedSwitch
          accessibilityLabel={gt`Reminders`}
          disabled={!props.canEdit}
          value={settings.remindersEnabled}
          onValueChange={(remindersEnabled) => update({ remindersEnabled })}
        />
      </SettingRow>
      <SettingRow label={gt`Remind before`} disabled={!settings.remindersEnabled}>
        <Menu
          title={gt`Remind before`}
          actions={[...new Set([...LEAD_MINUTES, settings.reminderLeadMinutes])]
            .sort((a, b) => a - b)
            .map((minutes) => ({
              id: String(minutes),
              title: lead(minutes),
              state: minutes === settings.reminderLeadMinutes ? ("on" as const) : ("off" as const),
            }))}
          onPressAction={({ nativeEvent }) =>
            update({ reminderLeadMinutes: Number(nativeEvent.event) })
          }
        >
          <RowControl
            outlined
            picker
            label={lead(settings.reminderLeadMinutes)}
            accessibilityLabel={gt`Remind before, ${{ lead: lead(settings.reminderLeadMinutes) }}`}
            disabled={!settings.remindersEnabled || !props.canEdit}
          />
        </Menu>
      </SettingRow>
      <SettingRow stacked label={gt`Time zone of the schedule`}>
        <View className="flex-row">
          <RowControl
            outlined
            picker
            wide
            label={
              settings.scheduleTimeZone ? timeZoneLabel(settings.scheduleTimeZone) : serverZone
            }
            accessibilityLabel={gt`Time zone of the schedule, ${{ zone }}`}
            disabled={!props.canEdit}
            onPress={props.onPickZone}
          />
        </View>
      </SettingRow>
    </ListSection>
  );
}

/**
 * The desktop's "Set time & duration" for one entry: a start time and a duration, saved
 * together. Clear removes both.
 */
export function EntryTimingSheet(props: {
  readonly entry: TaskScheduleEntry;
  readonly locale: string;
  readonly onSave: (timing: {
    readonly startTime: string | null;
    readonly durationMinutes: number | null;
  }) => void;
  readonly onClose: () => void;
}) {
  const gt = useGT();
  const [time, setTime] = useState(props.entry.startTime);
  const [duration, setDuration] = useState(props.entry.durationMinutes);
  const canClear = props.entry.startTime !== null || props.entry.durationMinutes !== null;
  return (
    <Sheet title={gt`Set time & duration`} onClose={props.onClose}>
      <SheetBody>
        <ListSection>
          <SettingRow first label={gt`Start time`}>
            <PlannerTimeField value={time} onChange={setTime} locale={props.locale} />
          </SettingRow>
          <SettingRow label={gt`Duration`}>
            <PlannerDurationField value={duration} onChange={setDuration} />
          </SettingRow>
        </ListSection>
        <View className="flex-row items-center gap-2">
          <Button
            size="compact"
            tone="text"
            label={gt`Clear`}
            disabled={!canClear}
            onPress={() => props.onSave({ startTime: null, durationMinutes: null })}
          />
          <View className="flex-1" />
          <Button size="compact" label={gt`Cancel`} onPress={props.onClose} />
          <Button
            size="compact"
            tone="primary"
            label={gt({ context: "button that saves the time and duration" })`Done`}
            onPress={() => props.onSave({ startTime: time, durationMinutes: duration })}
          />
        </View>
      </SheetBody>
    </Sheet>
  );
}

/** The desktop's day "Set time & duration": every entry of one day with its time and duration. */
export function DayTimingSheet(props: {
  readonly entries: readonly DayEntry[];
  readonly locale: string;
  readonly store: PlannerStore;
  readonly onClose: () => void;
}) {
  const gt = useGT();
  return (
    <Sheet title={gt`Set time & duration`} onClose={props.onClose}>
      <SheetBody>
        {props.entries.length === 0 ? (
          <Text className="py-6 text-center text-sm text-foreground-muted">
            {gt`No entries on this day.`}
          </Text>
        ) : (
          <ListSection>
            {props.entries.map(({ entry, task }, index) => {
              const pending = entry.id.startsWith("pending-entry-");
              const id = entry.id as TaskScheduleEntryId;
              return (
                <View
                  key={entry.id}
                  className={cn("gap-2 px-4 py-3", index > 0 && "border-t border-border-subtle")}
                >
                  <View className="flex-row items-center gap-2">
                    <Text numberOfLines={1} textRole="body" className="min-w-0 flex-1">
                      {task?.title ?? gt`Loading…`}
                    </Text>
                    <RowControl
                      icon="trash"
                      tintClassName="accent-danger-foreground"
                      accessibilityLabel={gt`Delete entry`}
                      disabled={pending}
                      onPress={() => void props.store.deleteEntries([entry.id])}
                    />
                  </View>
                  <View className="flex-row flex-wrap items-center justify-between gap-2">
                    <PlannerTimeField
                      // The desktop's field is remounted when the time changes elsewhere.
                      key={entry.startTime ?? ""}
                      value={entry.startTime}
                      locale={props.locale}
                      disabled={pending}
                      onChange={(startTime) => {
                        if (startTime !== entry.startTime)
                          void props.store.updateEntry({ id, startTime });
                      }}
                    />
                    <PlannerDurationField
                      value={entry.durationMinutes}
                      disabled={pending}
                      onChange={(durationMinutes) =>
                        void props.store.updateEntry({ id, durationMinutes })
                      }
                    />
                  </View>
                </View>
              );
            })}
          </ListSection>
        )}
      </SheetBody>
    </Sheet>
  );
}

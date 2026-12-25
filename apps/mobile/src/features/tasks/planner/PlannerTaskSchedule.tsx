import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import {
  dateOfKey,
  localeWeekStart,
  todayKey,
  type DateKey,
} from "@t3tools/tasks-client/planner/dates";
import type {
  TaskId,
  TaskScheduleEntry,
  TaskScheduleEntryId,
  TaskScheduleEntryStatus,
} from "@t3tools/tasks-contracts/v1";
import { useGT, useLocale } from "gt-react-native";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Alert, View } from "react-native";

import { AppText as Text } from "../../../components/ui/AppText";
import { Button } from "../../../components/ui/Button";
import { Menu } from "../../../components/ui/Menu";
import { RowControl } from "../RowControl";
import { GroupedCard, TaskPageSection } from "../TaskDetailFields";
import { useTasksPreferences } from "../tasksPreferences";
import { plannerStoreFor } from "./plannerData";
import { AddEntrySheet, DateSheet, EntryTimingSheet } from "./PlannerSheets";
import { entryTimingLabel } from "./plannerText";

const PAGE = 10;

/** The desktop's entry date: day and month, and the year when it is not this one. */
function formatEntryDate(key: DateKey, locale: string) {
  const date = dateOfKey(key);
  return date.toLocaleDateString(locale, {
    day: "numeric",
    month: "long",
    ...(date.getFullYear() === new Date().getFullYear() ? {} : { year: "numeric" }),
  });
}

/**
 * A person task's schedule on its page, as the desktop's task window shows it in place of a
 * worker's runs: every entry with its date, time and duration, and status, each changed in
 * place, then Add entry. The planner's store keeps it live while the page is open.
 */
export function PlannerTaskSchedule(props: {
  readonly environmentId: EnvironmentId;
  readonly taskId: TaskId;
  readonly canEdit: boolean;
}) {
  const gt = useGT();
  const locale = useLocale();
  const preferences = useTasksPreferences();
  const weekStartDay = preferences.weekStartDay ?? localeWeekStart(locale);
  const store = plannerStoreFor(props.environmentId);
  const { taskId } = props;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- keeps the store on the computer's change stream while the page is open
  useEffect(() => store.retain(), [store]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- tells the store, outside React, to load and follow this task's entries
  useEffect(() => store.watchSchedule(taskId), [store, taskId]);
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  const entries = snapshot.schedules.get(taskId);
  const [visible, setVisible] = useState(PAGE);
  const [sheet, setSheet] = useState<
    | { readonly kind: "add" }
    | { readonly kind: "date" | "timing"; readonly entry: TaskScheduleEntry }
    | null
  >(null);
  const shown = (entries ?? []).slice(0, visible);
  const remaining = (entries?.length ?? 0) - shown.length;
  const statusTitles: Record<TaskScheduleEntryStatus, string> = {
    open: gt`Not done`,
    done: gt({ context: "status of a planned day entry" })`Done`,
    skipped: gt`Skipped`,
  };
  const confirmDelete = (entry: TaskScheduleEntry) =>
    Alert.alert(gt`Delete entry`, gt`This day is taken off the task's schedule. The task stays.`, [
      { text: gt`Cancel`, style: "cancel" },
      {
        text: gt({ context: "button that confirms deleting" })`Delete`,
        style: "destructive",
        onPress: () => void store.deleteEntries([entry.id]),
      },
    ]);
  const addButton = (
    <Button
      size="compact"
      label={entries?.length ? gt`Add entry` : gt`Add first entry`}
      disabled={!props.canEdit}
      onPress={() => setSheet({ kind: "add" })}
    />
  );

  return (
    <TaskPageSection title={gt`Schedule`} count={entries?.length}>
      {entries === undefined ? (
        <Text className="px-1 text-base text-foreground-muted">{gt`Loading…`}</Text>
      ) : entries.length === 0 ? (
        <View className="items-start px-1">{addButton}</View>
      ) : (
        <View className="gap-3">
          <GroupedCard>
            {shown.map((entry) => {
              const editable = props.canEdit && !entry.id.startsWith("pending-entry-");
              const timing = entryTimingLabel(entry, locale, gt);
              const date = formatEntryDate(entry.date, locale);
              const statusControl = (
                <RowControl
                  outlined
                  picker
                  label={statusTitles[entry.status]}
                  accessibilityLabel={gt`Status, ${{ status: statusTitles[entry.status] }}`}
                  disabled={!editable}
                />
              );
              return (
                <View key={entry.id} className="gap-2 px-4 py-3">
                  <View className="flex-row items-center gap-2">
                    <View className="min-w-0 flex-1 flex-row">
                      <RowControl
                        outlined
                        picker
                        wide
                        icon="calendar"
                        label={date}
                        accessibilityLabel={gt`Date, ${{ date }}`}
                        accessibilityHint={gt`Moves the entry to another day`}
                        disabled={!editable}
                        onPress={() => setSheet({ kind: "date", entry })}
                      />
                    </View>
                    {/* iOS opens a native menu even over a disabled trigger, so a read-only one has none. */}
                    {editable ? (
                      <Menu
                        title={gt`Status`}
                        actions={(["open", "done", "skipped"] as const).map((status) => ({
                          id: status,
                          title: statusTitles[status],
                          state: status === entry.status ? ("on" as const) : ("off" as const),
                        }))}
                        onPressAction={({ nativeEvent }) => {
                          const status = nativeEvent.event as TaskScheduleEntryStatus;
                          if (status !== entry.status)
                            void store.updateEntry({ id: entry.id as TaskScheduleEntryId, status });
                        }}
                      >
                        {statusControl}
                      </Menu>
                    ) : (
                      statusControl
                    )}
                  </View>
                  <View className="flex-row items-center gap-2">
                    <View className="min-w-0 flex-1 flex-row">
                      <RowControl
                        outlined
                        wide
                        icon="clock"
                        label={timing || gt`Set time & duration`}
                        accessibilityLabel={
                          timing ? gt`Time and duration, ${{ timing }}` : gt`Set time & duration`
                        }
                        disabled={!editable}
                        onPress={() => setSheet({ kind: "timing", entry })}
                      />
                    </View>
                    <RowControl
                      outlined
                      icon="trash"
                      tintClassName="accent-danger-foreground"
                      accessibilityLabel={gt`Delete entry`}
                      disabled={!editable}
                      onPress={() => confirmDelete(entry)}
                    />
                  </View>
                </View>
              );
            })}
          </GroupedCard>
          <View className="flex-row flex-wrap items-center gap-2 px-1">
            {addButton}
            {remaining > 0 ? (
              <Button
                size="compact"
                tone="text"
                label={gt`Load more (${{ count: remaining }})`}
                onPress={() => setVisible(visible + PAGE)}
              />
            ) : null}
          </View>
        </View>
      )}
      {sheet?.kind === "add" ? (
        <AddEntrySheet
          locale={locale}
          weekStartDay={weekStartDay}
          initialMonth={todayKey()}
          onAdd={(input) => {
            setSheet(null);
            void store.addEntries({ taskIds: [taskId], ...input });
          }}
          onClose={() => setSheet(null)}
        />
      ) : sheet?.kind === "date" ? (
        <DateSheet
          title={gt`Move to date`}
          locale={locale}
          weekStartDay={weekStartDay}
          initialMonth={sheet.entry.date}
          selected={sheet.entry.date}
          onPick={(date) => {
            setSheet(null);
            if (date !== sheet.entry.date)
              void store.moveEntries({ ids: [sheet.entry.id as TaskScheduleEntryId], date });
          }}
          onClose={() => setSheet(null)}
        />
      ) : sheet?.kind === "timing" ? (
        <EntryTimingSheet
          entry={sheet.entry}
          locale={locale}
          onSave={(timing) => {
            setSheet(null);
            void store.updateEntry({ id: sheet.entry.id as TaskScheduleEntryId, ...timing });
          }}
          onClose={() => setSheet(null)}
        />
      ) : null}
    </TaskPageSection>
  );
}

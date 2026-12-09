import {
  calendarScheduleFromCron,
  shortDateTime,
} from "@t3tools/tasks-client/automations/cronSchedule";
import type {
  TaskAutomation,
  TaskAutomationCatchUpPolicy,
  TaskAutomationStatus,
} from "@t3tools/tasks-contracts/v1";
import { msg, n, ordinal, part, type Msg } from "gt-react-native";

import type { MessageResolver } from "../../../i18n/messages";

export const AUTOMATION_STATUS_LABELS: Record<TaskAutomationStatus, string | Msg> = {
  draft: msg({ context: "automation status" })`Draft`,
  enabled: msg({ context: "automation status" })`Enabled`,
  disabled: msg({ context: "automation status" })`Disabled`,
};

export const CATCH_UP_POLICY_LABELS: Record<TaskAutomationCatchUpPolicy, string> = {
  "fire-once": msg("Run once after a missed window"),
  skip: msg("Skip missed windows entirely"),
};

/** The desktop's short weekday names, Monday first, by cron weekday number. */
const WEEKDAYS = [
  [1, msg("Mo")],
  [2, msg("Tu")],
  [3, msg("We")],
  [4, msg("Th")],
  [5, msg("Fr")],
  [6, msg("Sa")],
  [0, msg("Su")],
] as const;

/** An automation's schedule in the desktop's words. */
export function describeAutomationSchedule(cron: string, resolve: MessageResolver): string {
  const schedule = calendarScheduleFromCron(cron);
  const { time } = schedule;
  switch (schedule.mode) {
    case "custom":
      return resolve(msg`Custom schedule · ${{ cron: schedule.customCron.trim() }}`);
    case "daily":
      return resolve(msg`Every day at ${{ time }}`);
    case "monthly":
      return resolve(
        msg`Monthly on the ${ordinal({ day: schedule.monthDay }, { one: part`${n}st`, two: part`${n}nd`, few: part`${n}rd`, other: part`${n}th` })} at ${{ time }}`,
      );
    case "weekly": {
      const days = WEEKDAYS.filter(([value]) => schedule.weekdays.includes(value)).map(
        ([, label]) => resolve(label),
      );
      return days.length === 7
        ? resolve(msg`Every week on every day at ${{ time }}`)
        : resolve(msg`Every week on ${{ days: days.join(", ") }} at ${{ time }}`);
    }
  }
}

/** The list row's schedule line: the schedule, and the next run while enabled. */
export function automationScheduleLine(
  automation: Pick<TaskAutomation, "schedule" | "status" | "nextRunAt">,
  resolve: MessageResolver,
  locale: string,
  now = new Date(),
): string {
  const schedule = describeAutomationSchedule(automation.schedule.cron, resolve);
  return automation.status === "enabled" && automation.nextRunAt
    ? resolve(
        msg`${{ schedule }} · next ${{ time: shortDateTime(automation.nextRunAt, locale, now) }}`,
      )
    : schedule;
}

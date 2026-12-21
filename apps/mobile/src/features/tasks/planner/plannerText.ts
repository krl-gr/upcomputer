import { parseTimeToMinutes } from "@t3tools/tasks-client/planner/time";
import type { useGT } from "gt-react-native";

type GT = ReturnType<typeof useGT>;

/** HH:MM in the locale's own clock, 12- or 24-hour. */
export function formatTime(time: string, locale: string): string {
  const minutes = parseTimeToMinutes(time);
  if (minutes === null) return time;
  return new Date(2024, 0, 1, Math.floor(minutes / 60), minutes % 60).toLocaleTimeString(locale, {
    hour: "numeric",
    minute: "2-digit",
  });
}

/** The calendar's hour label: the hour alone where the locale writes it so ("9 AM", "09"). */
export function formatHourLabel(hour: number, locale: string): string {
  return new Date(2024, 0, 1, hour, 0).toLocaleTimeString(locale, { hour: "numeric" });
}

export function formatDuration(minutes: number, gt: GT): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0)
    return gt({ context: "a duration in minutes, abbreviated" })`${{ minutes: rest }}m`;
  return rest === 0
    ? gt({ context: "a duration in hours, abbreviated" })`${{ hours }}h`
    : gt({
        context: "a duration in hours and minutes, abbreviated",
      })`${{ hours }}h ${{ minutes: rest }}m`;
}

/** The card's timing line: start time and explicit duration; either may be missing. */
export function entryTimingLabel(
  entry: { readonly startTime: string | null; readonly durationMinutes: number | null },
  locale: string,
  gt: GT,
): string {
  return [
    entry.startTime ? formatTime(entry.startTime, locale) : null,
    entry.durationMinutes !== null
      ? gt({
          context: "a duration in minutes, abbreviated",
        })`${{ minutes: entry.durationMinutes }}m`
      : null,
  ]
    .filter((part) => part !== null)
    .join(" · ");
}

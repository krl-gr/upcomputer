/** Texts for wall-clock times and durations of schedule entries; the arithmetic is shared. */
import { type useGT } from "gt-react";
import { gtFallback } from "@t3tools/client-runtime/gtFallback";
import { parseTimeToMinutes, type EntryTiming } from "@t3tools/tasks-client/planner/time";

export * from "@t3tools/tasks-client/planner/time";

type GT = ReturnType<typeof useGT>;

const timeFormatters = new Map<string, Intl.DateTimeFormat>();

/** HH:MM in `locale` (the browser's without one), 12- or 24-hour as the locale prefers. */
export function formatTime(time: string, locale?: string): string {
  const minutes = parseTimeToMinutes(time);
  if (minutes === null) return time;
  const key = locale ?? "";
  let formatter = timeFormatters.get(key);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(locale, { hour: "numeric", minute: "2-digit" });
    timeFormatters.set(key, formatter);
  }
  return formatter.format(new Date(2024, 0, 1, Math.floor(minutes / 60), minutes % 60));
}

export function formatHourLabel(hour: number, locale?: string): string {
  return formatTime(`${String(hour).padStart(2, "0")}:00`, locale);
}

/** Components pass their `useGT()`; without it the text stays English. */
export function formatDuration(minutes: number, gt: GT = gtFallback): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) {
    return gt({ context: "a duration in minutes, abbreviated" })`${{ minutes: rest }}m`;
  }
  return rest === 0
    ? gt({ context: "a duration in hours, abbreviated" })`${{ hours }}h`
    : gt({
        context: "a duration in hours and minutes, abbreviated",
      })`${{ hours }}h ${{ minutes: rest }}m`;
}

/**
 * The card's timing line: start time and explicit duration, either may be
 * missing. Components pass their `useGT()`; without it the text stays English.
 */
export function entryTimingLabel(entry: EntryTiming, locale?: string, gt: GT = gtFallback): string {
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

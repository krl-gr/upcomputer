/** A wall-clock time, HH:MM, or null for none, as the desktop's time field. */
export interface PlannerTimeFieldProps {
  readonly value: string | null;
  readonly onChange: (value: string | null) => void;
  readonly locale: string;
  readonly disabled?: boolean;
}

/** The time a field without one starts from: the next full hour, as a day is planned ahead. */
export function startingTime(now = new Date()): string {
  return `${String((now.getHours() + 1) % 24).padStart(2, "0")}:00`;
}

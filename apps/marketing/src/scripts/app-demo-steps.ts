// The story of the app demo in steps, shared by its markup (AppDemo.astro) and its player (app-demo.ts).

/** The step the page is built with: what shows without JS and with reduced motion. */
export const STATIC_STEP = 10;

/** Whether a step is in a list such as "2-4,8,11-". An open range has no end. */
export const inSteps = (list: string, step: number) =>
  list.split(",").some((range) => {
    const [from, to = from] = range.split("-");
    return step >= Number(from) && (to === "" || step <= Number(to));
  });

/** The beats a visitor can jump to. `still` is the step that stands for one without motion. */
export const CHAPTERS = [
  { label: "Plan", hint: "See what needs an answer today", from: 0, still: 1 },
  { label: "Approve", hint: "Open a task and approve it", from: 2, still: 4 },
  { label: "Reply", hint: "Comment on a worker's result", from: 6, still: 9, phoneStill: 10 },
  { label: "Queue", hint: "Hand two ideas to the bot in one message", from: 11, still: 15 },
  { label: "Run", hint: "The bot queues the tasks and a worker starts", from: 16, still: 17 },
];

/** A day of the demo's Planner, counted from today. */
export const planDay = (offset: number) => {
  const date = new Date();
  date.setDate(date.getDate() + offset);
  return {
    name: date.toLocaleDateString("en-US", { weekday: "short" }),
    number: String(date.getDate()),
    month: date.toLocaleDateString("en-US", { month: "long" }),
    year: String(date.getFullYear()),
  };
};

export interface Cue {
  step: number;
  /** How long the step stays before the pointer sets off, or before the next step. */
  hold: number;
  /** The `data-hit` the pointer goes to, and the point in it as shares of its box. */
  to?: string;
  at?: readonly [number, number];
  /** Text over several lines: its very start or end instead of a point in the box. */
  edge?: "start" | "end";
  /** How long the pointer takes; by distance when left out. */
  ms?: number;
  /** How long the pointer rests there before the press. */
  dwell?: number;
  press?: boolean;
  /** The phone's row of tabs first slides back to its start, where the next tab is. */
  slide?: boolean;
}

export const DESKTOP: readonly Cue[] = [
  { step: 0, hold: 1100, to: "tab-tasks", press: true },
  { step: 1, hold: 1050, to: "review-1", at: [0.4, 0.5], press: true },
  { step: 2, hold: 1350, to: "quote" },
  { step: 3, hold: 850, to: "quote", press: true },
  // The task's tab closes, and the list is there again.
  { step: 4, hold: 850, to: "close-1", at: [0.8, 0.85], dwell: 380, press: true },
  { step: 5, hold: 200, to: "review-2", at: [0.36, 0.5], press: true },
  { step: 6, hold: 1000, to: "phrase", edge: "start" },
  { step: 7, hold: 0, to: "phrase", edge: "end", ms: 850 },
  { step: 8, hold: 650, to: "cite", at: [0.62, 0.62], press: true },
  { step: 9, hold: 1500, to: "save", at: [0.6, 0.62], press: true },
  { step: 10, hold: 800, to: "close-2", at: [0.8, 0.85], dwell: 380, press: true },
  { step: 11, hold: 250, to: "idea-1", at: [0.42, 0.5], press: true },
  { step: 12, hold: 0, to: "composer", at: [0.72, 0.62], ms: 850 },
  { step: 13, hold: 250, to: "idea-2", at: [0.42, 0.5], press: true },
  { step: 14, hold: 0, to: "composer", at: [0.72, 0.62], ms: 850 },
  { step: 15, hold: 1800, to: "send", press: true },
  { step: 16, hold: 2000 },
  { step: 17, hold: 3400 },
];

/** The phone app has no quote button, Cite or drag in a task: there the replies are typed. */
export const PHONE: readonly Cue[] = [
  { step: 0, hold: 1900, to: "phone-tasks", press: true },
  { step: 1, hold: 1500, to: "review-1", press: true },
  { step: 2, hold: 1900, to: "composer", at: [0.45, 0.5], press: true },
  { step: 4, hold: 1500, to: "phone-tasks", press: true },
  { step: 5, hold: 650, to: "review-2", press: true },
  { step: 6, hold: 1800, to: "composer", at: [0.45, 0.5], press: true },
  { step: 10, hold: 2100, slide: true, to: "phone-tasks", press: true },
  { step: 11, hold: 1900, to: "phone-chat", press: true },
  { step: 15, hold: 2500, to: "send", press: true },
  { step: 16, hold: 2300 },
  { step: 17, hold: 2600, to: "phone-tasks", press: true },
  { step: 18, hold: 3800 },
];

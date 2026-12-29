import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import { msg, type Msg } from "gt-react-native";

import {
  resolveThreadListRowStatus,
  threadHasUnseenCompletion,
  type ThreadListStatus,
} from "@t3tools/client-runtime/state/thread-list";

export interface SidebarStatusWord {
  readonly label: string | Msg;
  readonly className: string;
}

/** The desktop sidebar's status words (`THREAD_STATUS_LABELS`), in the phone's matching colors. */
const STATUS_WORDS: Partial<Record<ThreadListStatus, SidebarStatusWord>> = {
  preparing: {
    label: msg({ context: "thread status, its workspace is being set up" })`Setting up`,
    className: "text-adaptive-sky-600-400",
  },
  working: {
    label: msg({ context: "thread status" })`Working`,
    className: "text-adaptive-sky-600-400",
  },
  approval: {
    label: msg({ context: "thread status" })`Pending Approval`,
    className: "text-warning-foreground",
  },
  input: {
    label: msg({ context: "thread status" })`Awaiting Input`,
    className: "text-adaptive-indigo-600-300",
  },
  action: {
    label: msg({
      context: "thread status: the agent waits until the user does something outside the thread",
    })`Needs you`,
    className: "text-adaptive-indigo-600-300",
  },
  request: {
    label: msg({ context: "thread status" })`Guest Request`,
    className: "text-adaptive-fuchsia-600-300",
  },
  limited: {
    label: msg({ context: "thread status, usage limit reached" })`Limited`,
    className: "text-warning-foreground",
  },
  failed: {
    label: msg({ context: "thread status" })`Failed`,
    className: "text-danger-foreground",
  },
  waiting: {
    label: msg({ context: "thread status" })`Waiting`,
    className: "text-foreground-muted",
  },
};

const COMPLETED: SidebarStatusWord = {
  label: msg({ context: "thread status" })`Completed`,
  className: "text-adaptive-emerald-700-300",
};

/** The word before a thread's title, as marked text: none for a quiet one, Completed only unread. */
export function sidebarThreadStatusWord(thread: EnvironmentThreadShell): SidebarStatusWord | null {
  const status = resolveThreadListRowStatus(thread);
  if (status === "ready") return threadHasUnseenCompletion(thread) ? COMPLETED : null;
  return STATUS_WORDS[status] ?? null;
}

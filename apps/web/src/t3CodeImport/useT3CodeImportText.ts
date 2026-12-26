import type { T3CodeImportJob } from "@t3tools/contracts/t3CodeImport";
import { part, plural, useGT } from "gt-react";

import { useFormattingLocale } from "../i18n/I18nProvider";
import { openCounts, type T3CodeData } from "./t3CodeImport.logic";

/** Counts and short sentences that the card, the dialog and Settings say the same way. */
export function useT3CodeImportText() {
  const gt = useGT();
  const format = new Intl.NumberFormat(useFormattingLocale()).format;

  const projects = (count: number) =>
    gt`${plural(
      { count },
      {
        one: part`${{ formatted: format(count) }} project`,
        other: part`${{ formatted: format(count) }} projects`,
      },
    )}`;
  const threads = (count: number) =>
    gt`${plural(
      { count },
      {
        one: part`${{ formatted: format(count) }} thread`,
        other: part`${{ formatted: format(count) }} threads`,
      },
    )}`;
  const newThreads = (count: number) =>
    gt`${plural(
      { count },
      {
        one: part`${{ formatted: format(count) }} new thread`,
        other: part`${{ formatted: format(count) }} new threads`,
      },
    )}`;

  const reading = gt`Reading T3 Code's data`;

  return {
    reading,
    projects,
    threads,
    newThreads,
    /** All there is to import: "12 projects, 187 threads". */
    found: (data: T3CodeData) => {
      const counts = openCounts(data);
      return gt`Found ${{ projects: projects(counts.projects) }} and ${{ threads: threads(counts.threads) }}.`;
    },
    /** What came since the last import. */
    since: (data: T3CodeData) => {
      const counts = openCounts(data);
      return gt`${{ threads: newThreads(counts.threads) }} in ${{ projects: projects(counts.projects) }}.`;
    },
    progress: (job: Extract<T3CodeImportJob, { kind: "running" | "stopped" }>) =>
      job.kind === "running" && job.step === "reading"
        ? reading
        : job.kind === "running" && job.step === "settings"
          ? gt`Adding settings and shortcuts`
          : gt`${{ done: format(job.done) }} of ${{ total: threads(job.total) }}`,
  };
}

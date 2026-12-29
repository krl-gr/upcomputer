import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import type { PullRequestMergeQueueEntry } from "@t3tools/contracts/pullRequest";
import { msg, type Msg, T, useGT, useMessages, Var } from "gt-react";
import { ExternalLinkIcon } from "lucide-react";

import { useOpenLink } from "~/browser/useOpenLink";
import { RelativeTime } from "~/components/RelativeTime";
import type { MessageResolver } from "~/i18n/messages";
import { cn } from "~/lib/utils";
import { InlineButton } from "../ui/button";
import { PULL_REQUEST_STATE_PRESENTATION } from "./pullRequestIcons";

const STATE_LABELS = {
  queued: msg("Waiting for its turn"),
  "awaiting-checks": msg("Running queue checks"),
  mergeable: msg({ context: "merge queue status" })`Ready to merge`,
  unmergeable: msg({ context: "merge queue status" })`Cannot merge`,
  locked: msg({ context: "merge queue status" })`Locked`,
} satisfies Record<PullRequestMergeQueueEntry["state"], string | Msg>;

export function mergeQueueEstimate(seconds: number, resolve: MessageResolver): string {
  const total = Math.round(seconds / 60);
  if (total < 1) return resolve(msg("Merges in under a minute"));
  if (total < 60) return resolve(msg`Merges in about ${{ minutes: total }} min`);
  const hours = Math.floor(total / 60);
  const minutes = total % 60;
  return minutes === 0
    ? resolve(msg`Merges in about ${{ hours }} h`)
    : resolve(msg`Merges in about ${{ hours }} h ${{ minutes }} min`);
}

/**
 * Older servers send only `state` and `position`, so every other line is optional. Their
 * `position` can be 0 for the front of the queue.
 */
export function PullRequestMergeQueueNote({
  entry,
  threadRef,
}: {
  entry: PullRequestMergeQueueEntry;
  threadRef: ScopedThreadRef | null | undefined;
}) {
  const gt = useGT();
  const m = useMessages();
  const openLink = useOpenLink(threadRef);
  const { Icon, label, toneClassName } = PULL_REQUEST_STATE_PRESENTATION.queued;
  const { enqueuedAt, enqueuer, estimatedSecondsToMerge, place, queueSize, queueUrl } = entry;
  const mode =
    entry.jump && entry.solo
      ? gt`Jumped the queue, merges alone`
      : entry.jump
        ? gt`Jumped the queue`
        : entry.solo
          ? gt`Merges alone`
          : null;
  return (
    <div
      className="flex flex-col gap-1 rounded-lg border border-queued/25 bg-queued/8 px-2.5 py-2 text-xs"
      data-merge-queue-state={entry.state}
    >
      <div className={cn("flex min-w-0 items-center gap-1.5 font-medium", toneClassName)}>
        <Icon aria-hidden className="size-3.5 shrink-0" />
        <span className="truncate">{m(label)}</span>
        <span className="ml-auto shrink-0 tabular-nums">
          {place === undefined
            ? `#${Math.max(1, entry.position)}`
            : place === 1
              ? gt`Next to merge`
              : queueSize === undefined
                ? `#${place}`
                : gt`${{ place }} of ${{ queueSize }}`}
        </span>
      </div>
      <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-0.5 text-muted-foreground">
        <span
          className={
            entry.state === "unmergeable" ? "text-destructive-foreground" : "text-foreground"
          }
        >
          {m(STATE_LABELS[entry.state])}
        </span>
        {estimatedSecondsToMerge == null ? null : (
          <span className="tabular-nums">{mergeQueueEstimate(estimatedSecondsToMerge, m)}</span>
        )}
        {enqueuedAt === undefined ? null : (
          <span className="min-w-0 wrap-anywhere">
            {enqueuer ? (
              <T context="followed by a relative time such as 5m ago, then who queued it">
                Queued{" "}
                <Var>
                  <RelativeTime timestamp={enqueuedAt} />
                </Var>{" "}
                by <Var>{enqueuer}</Var>
              </T>
            ) : (
              <T context="followed by a relative time such as 5m ago">
                Queued{" "}
                <Var>
                  <RelativeTime timestamp={enqueuedAt} />
                </Var>
              </T>
            )}
          </span>
        )}
        {mode === null ? null : <span>{mode}</span>}
        {queueUrl ? (
          <InlineButton
            tone="muted"
            className="ml-auto"
            onClick={(event) => void openLink(queueUrl, { event }).catch(console.error)}
          >
            <T>View queue</T>
            <ExternalLinkIcon aria-hidden className="size-3" />
          </InlineButton>
        ) : null}
      </div>
    </div>
  );
}

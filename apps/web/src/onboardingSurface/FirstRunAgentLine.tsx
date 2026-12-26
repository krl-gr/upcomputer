import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { useMessages } from "gt-react";
import { CheckIcon } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";

import { InlineButton } from "../components/ui/button";
import { Spinner } from "../components/ui/spinner";
import { cn } from "../lib/utils";
import { getOnboardingProviderState } from "../onboarding/providerReadiness.logic";
import type { ProviderInstanceEntry } from "../providerInstances";
import { requestSendFeedback } from "../sendFeedback/sendFeedbackStore";
import { useSendFeedbackAvailable } from "../sendFeedback/useSendFeedback";
import { useFirstRunAgentActions, useFirstRunAgentStatus } from "./FirstRunAgent";
import { FIRST_RUN_AGENT_COPY as COPY } from "./firstRunAgentCopy";
import {
  firstRunAgentDownloadPercent,
  isFirstRunAgentChecking,
  resolveFirstRunAgentView,
  type FirstRunAgentView,
} from "./upComputerOnboarding.logic";

/** How long "Your agent is ready" stays before the chat's own examples take its place. */
const READY_MS = 1_600;

/** A state change fades in instead of snapping. */
const FADE_CLASS =
  "opacity-100 transition-opacity duration-200 ease-out starting:opacity-0 motion-reduce:transition-none";

/**
 * The first agent's setup as one line under the empty chat's message box, where the
 * examples show once the agent works, so nothing on the page moves when it is ready.
 */
export function FirstRunAgentLineSlot({
  environmentId,
  providerEntry,
  catalogKnown,
  children,
}: {
  readonly environmentId: EnvironmentId;
  readonly providerEntry: ProviderInstanceEntry | undefined;
  readonly catalogKnown: boolean;
  /** What the slot holds without a setup to show. */
  readonly children: ReactNode;
}) {
  const m = useMessages();
  const canReport = useSendFeedbackAvailable();
  const firstRunAgent = useFirstRunAgentStatus(
    environmentId,
    providerEntry === undefined ? catalogKnown : isFirstRunAgentChecking(providerEntry),
  );
  const actions = useFirstRunAgentActions(environmentId, firstRunAgent);
  const { status, retrying } = firstRunAgent;
  const busy = status !== null || retrying;
  const [seenBusy, setSeenBusy] = useState(false);
  if (busy && !seenBusy) setSeenBusy(true);
  const settling = seenBusy && !busy;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the ready line leaves by itself after a moment
  useEffect(() => {
    if (!settling) return;
    const timer = window.setTimeout(() => setSeenBusy(false), READY_MS);
    return () => window.clearTimeout(timer);
  }, [settling]);

  const ready = settling && getOnboardingProviderState(providerEntry?.snapshot) === "ready";
  if (!busy && !ready) return children;
  const view = busy ? resolveFirstRunAgentView(firstRunAgent) : null;
  return (
    // Out of flow, like the examples, so a state change never moves the message box.
    <div className="@container/first-run-agent absolute inset-x-0 top-full pt-3 [@media(max-height:34rem)]:static">
      {view?.kind === "failed" ? (
        <FailedLine
          reason={view.reason}
          {...actions}
          report={
            canReport && status?.kind === "failed"
              ? () => requestSendFeedback(m(COPY.reportText(status.reason)))
              : null
          }
        />
      ) : (
        <StatusLine key={view === null ? "ready" : "working"} view={view} />
      )}
    </div>
  );
}

/** Setup on its way, or `null` for a moment once the agent works. */
function StatusLine({
  view,
}: {
  readonly view: Extract<FirstRunAgentView, { kind: "working" }> | null;
}) {
  const m = useMessages();
  return (
    <p
      className={cn(
        "flex min-h-10 items-center gap-2.5 px-4 text-muted-foreground text-sm",
        FADE_CLASS,
      )}
      role="status"
      data-first-run-agent={view === null ? "ready" : view.phase}
    >
      {view === null ? (
        <CheckIcon className="size-4 shrink-0" aria-hidden />
      ) : (
        <Spinner size="md" className="shrink-0" />
      )}
      <span>
        {m(view === null ? COPY.ready : COPY.working[view.phase])}
        {view?.phase === "downloading" && view.progress !== null ? (
          <span className="tabular-nums"> {firstRunAgentDownloadPercent(view.progress)}%</span>
        ) : null}
      </span>
    </p>
  );
}

function FailedLine({
  reason,
  tryAgain,
  connectAnother,
  report,
}: {
  readonly reason: Extract<FirstRunAgentView, { kind: "failed" }>["reason"];
  readonly tryAgain: () => void;
  readonly connectAnother: () => void;
  /** Null where this client may not send feedback. */
  readonly report: (() => void) | null;
}) {
  const m = useMessages();
  const retry = { label: m(COPY.tryAgain), track: "retry", onClick: tryAgain };
  const connect = {
    label: m(COPY.connectAnother),
    track: "connect_other",
    onClick: connectAnother,
  };
  // A sign-in fails the same way again, so there the two swap.
  const [main, quiet] = reason === "auth" ? [connect, retry] : [retry, connect];
  return (
    <div
      // The text starts under the placeholder's, and the button ends under Send.
      className={cn(
        "flex flex-col gap-3.5 ps-4 pe-2 pt-1 text-sm @lg/first-run-agent:flex-row @lg/first-run-agent:items-center @lg/first-run-agent:gap-6",
        FADE_CLASS,
      )}
      data-first-run-agent="failed"
    >
      <div className="min-w-0 flex-1" role="alert">
        <p className="font-medium text-foreground">{m(COPY.failed[reason].title)}</p>
        <p className="text-pretty text-muted-foreground">
          {m(COPY.failed[reason].line)}
          {report === null ? null : (
            <>
              {" "}
              <button
                type="button"
                className="cursor-pointer rounded-sm underline decoration-current/40 underline-offset-2 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                onClick={report}
                data-track="onboarding.first_run_agent.report"
              >
                {m(COPY.report)}
              </button>
            </>
          )}
        </p>
      </div>
      <div className="flex items-center gap-4 @lg/first-run-agent:flex-row-reverse">
        {/* The text colour, not the shared Button's main variant, which is blue. */}
        <button
          type="button"
          className="inline-flex h-9 shrink-0 cursor-pointer items-center justify-center rounded-(--control-radius) bg-foreground px-3.5 font-medium text-background text-sm outline-none transition-colors hover:bg-foreground/90 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring active:scale-[0.98] sm:h-8"
          onClick={main.onClick}
          data-track={`onboarding.first_run_agent.${main.track}`}
        >
          {main.label}
        </button>
        <InlineButton
          tone="muted"
          touchTarget="padded"
          onClick={quiet.onClick}
          data-track={`onboarding.first_run_agent.${quiet.track}`}
        >
          {quiet.label}
        </InlineButton>
      </div>
    </div>
  );
}

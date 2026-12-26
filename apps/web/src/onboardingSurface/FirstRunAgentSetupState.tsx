import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { NoAgentScreenFailure, ServerProvider } from "@t3tools/contracts/server";
import { useNavigate } from "@tanstack/react-router";
import { useMessages } from "gt-react";
import { CheckIcon } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";

import { InlineButton } from "../components/ui/button";
import { Spinner } from "../components/ui/spinner";
import { useRecordClientEvent } from "../hooks/useRecordClientEvent";
import { cn } from "../lib/utils";
import { requestSendFeedback } from "../sendFeedback/sendFeedbackStore";
import { useSendFeedbackAvailable } from "../sendFeedback/useSendFeedback";
import { useFirstRunAgentSetup, useFirstRunAgentStatus } from "./FirstRunAgent";
import { FIRST_RUN_AGENT_COPY as COPY } from "./firstRunAgentCopy";
import { useFirstRunAgentPreview, type FirstRunAgentDesign } from "./firstRunAgentPreview";
import {
  FIRST_RUN_AGENT_INSTANCE_ID,
  isFirstRunAgentCheckingSnapshot,
  noAgentScreenDownloadPercent,
  resolveNoAgentScreenInstallView,
} from "./upComputerOnboarding.logic";

/** How long "Your agent is ready" stays before the chat's own examples take its place. */
const READY_MS = 1_600;

/** What a failure says: the no-agent screen's kinds, and a sign-in, which another try cannot fix. */
export type FirstRunAgentFailure = NoAgentScreenFailure | "auth";

export type FirstRunAgentView =
  | {
      readonly kind: "working";
      readonly phase: "downloading" | "starting" | "slow" | "retrying";
      readonly progress: number | null;
    }
  | { readonly kind: "failed"; readonly reason: FirstRunAgentFailure }
  | { readonly kind: "ready" };

interface FirstRunAgentActions {
  readonly tryAgain: () => void;
  readonly connectAnother: () => void;
  /** Null where this client may not send feedback. */
  readonly report: (() => void) | null;
}

/** `line` is the recommended design; the preview switch shows the others. */
export function useFirstRunAgentDesign(): FirstRunAgentDesign {
  return useFirstRunAgentPreview()?.design ?? "line";
}

/** The first agent's setup as the chat shows it, or null once there is nothing to say. */
function useFirstRunAgentView(
  environmentId: EnvironmentId,
  provider: ServerProvider | null,
  catalogKnown: boolean,
): { readonly view: FirstRunAgentView; readonly actions: FirstRunAgentActions } | null {
  const m = useMessages();
  const navigate = useNavigate();
  const recordClientEvent = useRecordClientEvent();
  const [setup, setSetup] = useFirstRunAgentSetup(environmentId);
  const canReport = useSendFeedbackAvailable();
  const { status, installed, retrying, retry } = useFirstRunAgentStatus(
    environmentId,
    provider === null
      ? catalogKnown
      : provider.instanceId === FIRST_RUN_AGENT_INSTANCE_ID &&
          isFirstRunAgentCheckingSnapshot(provider),
  );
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
  if (!busy && !seenBusy) return null;

  const actions: FirstRunAgentActions = {
    tryAgain: retry,
    connectAnother: () => {
      recordClientEvent(environmentId, {
        event: "onboarding.first_run_agent",
        outcome: "connect_other",
      });
      // Back to the three choices for a user who came from them.
      if (setup.source === "no_agent_screen") {
        setSetup((current) => ({ ...current, screen: "offer" }));
        return;
      }
      void navigate({ to: "/welcome" });
    },
    report:
      canReport && status?.kind === "failed"
        ? () => requestSendFeedback(m(COPY.reportText(status.reason)))
        : null,
  };
  if (!busy) return { view: { kind: "ready" }, actions };
  if (status?.kind === "failed" && status.reason === "auth" && !retrying) {
    return { view: { kind: "failed", reason: "auth" }, actions };
  }
  const view = resolveNoAgentScreenInstallView({ status, installed, retrying });
  return {
    view:
      view.kind === "failed"
        ? view
        : { kind: "working", phase: view.phase, progress: view.progress },
    actions,
  };
}

interface FirstRunAgentSlotProps {
  readonly environmentId: EnvironmentId;
  readonly provider: ServerProvider | null;
  readonly catalogKnown: boolean;
}

/** A state change fades in instead of snapping. */
const FADE_CLASS =
  "opacity-100 transition-opacity duration-200 ease-out starting:opacity-0 motion-reduce:transition-none";

/**
 * Setup as one line under the empty chat's message box, where the examples show
 * once the agent works, so nothing on the page moves when it is ready.
 */
export function FirstRunAgentLineSlot({
  children,
  ...props
}: FirstRunAgentSlotProps & {
  /** What the slot holds without a setup to show. */
  readonly children: ReactNode;
}) {
  const setup = useFirstRunAgentView(props.environmentId, props.provider, props.catalogKnown);
  const design = useFirstRunAgentDesign();
  if (setup === null || (design !== "line" && setup.view.kind === "ready")) return children;
  if (design !== "line") return null;
  return (
    // Out of flow, like the examples, so a state change never moves the message box.
    <div className="@container/first-run-agent absolute inset-x-0 top-full pt-3 [@media(max-height:34rem)]:static">
      <FirstRunAgentLine key={setup.view.kind} {...setup} />
    </div>
  );
}

export function FirstRunAgentLine({
  view,
  actions,
}: {
  readonly view: FirstRunAgentView;
  readonly actions: FirstRunAgentActions;
}) {
  const m = useMessages();
  if (view.kind === "failed") {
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
          <p className="font-medium text-foreground">{m(COPY.failed[view.reason].title)}</p>
          <FailedReason reason={view.reason} report={actions.report} />
        </div>
        <div className="flex items-center gap-4 @lg/first-run-agent:flex-row-reverse">
          <FailedActions reason={view.reason} actions={actions} />
        </div>
      </div>
    );
  }
  return (
    <p
      className={cn(
        "flex min-h-10 items-center gap-2.5 px-4 text-muted-foreground text-sm",
        FADE_CLASS,
      )}
      role="status"
      data-first-run-agent={view.kind}
    >
      {view.kind === "ready" ? (
        <CheckIcon className="size-4 shrink-0" aria-hidden />
      ) : (
        <Spinner size="md" className="shrink-0" />
      )}
      {view.kind === "ready" ? (
        m(COPY.ready)
      ) : (
        <span>
          {m(view.phase === "slow" ? COPY.slow : COPY.working[view.phase])}
          {view.phase === "downloading" && view.progress !== null ? (
            <span className="ms-2 tabular-nums">
              {noAgentScreenDownloadPercent(view.progress)}%
            </span>
          ) : null}
        </span>
      )}
    </p>
  );
}

/** Setup in place of the empty chat's heading and message box: one thing to read, one to do. */
export function FirstRunAgentPageSlot(props: FirstRunAgentSlotProps) {
  const setup = useFirstRunAgentView(props.environmentId, props.provider, props.catalogKnown);
  const design = useFirstRunAgentDesign();
  if (setup === null || design !== "page" || setup.view.kind === "ready") return null;
  return (
    // ChatView hides the heading and the message box while this marker is there.
    <div
      className="absolute inset-x-0 top-1/2 z-10 -translate-y-1/2"
      data-first-run-agent-page={setup.view.kind}
    >
      <FirstRunAgentPage view={setup.view} actions={setup.actions} />
    </div>
  );
}

export function FirstRunAgentPage({
  view,
  actions,
  leaveWhileWorking = false,
}: {
  readonly view: Exclude<FirstRunAgentView, { kind: "ready" }>;
  readonly actions: FirstRunAgentActions;
  /** The page is all there is, so it offers the way out while setup runs too. */
  readonly leaveWhileWorking?: boolean;
}) {
  const m = useMessages();
  const failed = view.kind === "failed";
  return (
    <section
      key={view.kind}
      className={cn("flex flex-col items-center px-4 text-center text-sm", FADE_CLASS)}
    >
      <h1 className="text-balance font-normal text-2xl text-foreground tracking-tight sm:text-3xl">
        {m(failed ? COPY.failed[view.reason].title : COPY.working[view.phase])}
      </h1>
      <div className="mt-3 min-h-5">
        {failed ? (
          <div role="alert">
            <FailedReason reason={view.reason} report={actions.report} />
          </div>
        ) : (
          <WorkingDetail phase={view.phase} progress={view.progress} />
        )}
      </div>
      {failed ? (
        <div className="mt-8 flex flex-col items-center gap-4">
          <FailedActions reason={view.reason} actions={actions} />
        </div>
      ) : leaveWhileWorking ? (
        <div className="mt-8">
          <ConnectAnother onClick={actions.connectAnother} />
        </div>
      ) : null}
    </section>
  );
}

function WorkingDetail({
  phase,
  progress,
}: Pick<Extract<FirstRunAgentView, { kind: "working" }>, "phase" | "progress">) {
  const m = useMessages();
  return (
    <p className="text-muted-foreground tabular-nums" role="status">
      {phase === "downloading" && progress !== null ? (
        `${noAgentScreenDownloadPercent(progress)}%`
      ) : phase === "slow" ? (
        m(COPY.slowLine)
      ) : (
        <Spinner size="md" />
      )}
    </p>
  );
}

/** Why it failed, or what helps, with the quiet way to tell us. */
function FailedReason({
  reason,
  report,
}: {
  readonly reason: FirstRunAgentFailure;
  readonly report: (() => void) | null;
}) {
  const m = useMessages();
  return (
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
  );
}

/** One main action and one quiet one. A sign-in fails the same way again, so there the two swap. */
function FailedActions({
  reason,
  actions,
}: {
  readonly reason: FirstRunAgentFailure;
  readonly actions: FirstRunAgentActions;
}) {
  const retryHelps = reason !== "auth";
  return retryHelps ? (
    <>
      <TryAgain main onClick={actions.tryAgain} />
      <ConnectAnother onClick={actions.connectAnother} />
    </>
  ) : (
    <>
      <ConnectAnother main onClick={actions.connectAnother} />
      <TryAgain onClick={actions.tryAgain} />
    </>
  );
}

interface SetupActionProps {
  readonly onClick: () => void;
  readonly main?: boolean;
}

function TryAgain(props: SetupActionProps) {
  const m = useMessages();
  return (
    <SetupAction {...props} track="onboarding.first_run_agent.retry">
      {m(COPY.tryAgain)}
    </SetupAction>
  );
}

function ConnectAnother(props: SetupActionProps) {
  const m = useMessages();
  return (
    <SetupAction {...props} track="onboarding.first_run_agent.connect_other">
      {m(COPY.connectAnother)}
    </SetupAction>
  );
}

function SetupAction({
  main = false,
  onClick,
  track,
  children,
}: SetupActionProps & { readonly track: string; readonly children: ReactNode }) {
  if (!main) {
    return (
      <InlineButton tone="muted" touchTarget="padded" onClick={onClick} data-track={track}>
        {children}
      </InlineButton>
    );
  }
  return (
    // The text colour, not the shared Button's main variant, which is blue.
    <button
      type="button"
      className="inline-flex h-9 shrink-0 cursor-pointer items-center justify-center rounded-(--control-radius) bg-foreground px-3.5 font-medium text-background text-sm outline-none transition-colors hover:bg-foreground/90 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring active:scale-[0.98] sm:h-8"
      onClick={onClick}
      data-track={track}
    >
      {children}
    </button>
  );
}

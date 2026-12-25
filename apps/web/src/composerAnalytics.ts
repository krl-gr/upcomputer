import { EnvironmentRpcUnavailableError, isLostTransportCause } from "@t3tools/client-runtime/rpc";
import {
  type AtomCommandResult,
  isAtomCommandOutcomeUnknown,
} from "@t3tools/client-runtime/state/runtime";
import { EnvironmentAuthorizationError } from "@t3tools/contracts/auth";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { OrchestrationDispatchCommandError } from "@t3tools/contracts/orchestrationDispatch";
import {
  OrchestrationV2DispatchCommandError,
  OrchestrationV2ThreadLaunchError,
} from "@t3tools/contracts/orchestrationV2";
import type {
  ClientTelemetryEvent,
  ComposerSendFailureReason,
  ServerProvider,
} from "@t3tools/contracts/server";
import * as Cause from "effect/Cause";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";

import { composerDraftContentChanged } from "./components/chat/composerSend.logic";
import {
  type ComposerThreadDraftState,
  composerTargetKey,
  type ComposerThreadTarget,
  useComposerDraftStore,
} from "./composerDraftStore";
import { getOnboardingProviderState } from "./onboarding/providerReadiness.logic";
import type { FirstRunAgentStatus } from "./onboardingSurface/upComputerOnboarding.logic";

type ComposerEvent = Extract<
  ClientTelemetryEvent,
  { event: "app.first_message_typed" | "composer.send_failed" }
>;
type HeldEvent =
  | { readonly event: "app.first_message_typed" }
  | { readonly event: "composer.send_failed"; readonly reason: ComposerSendFailureReason };
type SendEvent = (
  environmentId: EnvironmentId,
  event: ComposerEvent,
) => Promise<AtomCommandResult<unknown, unknown>>;

const isUnavailable = Schema.is(EnvironmentRpcUnavailableError);
const isAuthorizationError = Schema.is(EnvironmentAuthorizationError);
const isServerRefusal = Schema.is(
  Schema.Union([
    OrchestrationV2DispatchCommandError,
    OrchestrationV2ThreadLaunchError,
    OrchestrationDispatchCommandError,
  ]),
);

/** The category of a failed send, from the error's type only: its text can name files and people. */
export function sendErrorReason(cause: Cause.Cause<unknown>): ComposerSendFailureReason {
  if (isLostTransportCause(cause)) return "not_connected";
  if (isAtomCommandOutcomeUnknown(AsyncResult.failure(cause))) return "unconfirmed";
  const error = Cause.squash(cause);
  if (isUnavailable(error)) return "not_connected";
  if (isAuthorizationError(error)) return "not_allowed";
  return isServerRefusal(error) ? "rejected" : "other";
}

/** Why the composer has no agent to send to. `providers` are the ones that could have taken it. */
export function noAgentReason(input: {
  readonly catalogPending: boolean;
  readonly firstRunAgent: FirstRunAgentStatus | null;
  readonly providers: ReadonlyArray<ServerProvider>;
}): ComposerSendFailureReason {
  if (input.catalogPending || input.firstRunAgent?.kind === "preparing") return "agent_starting";
  if (input.firstRunAgent !== null) {
    return input.firstRunAgent.reason === "auth" ? "signed_out" : "no_agent";
  }
  const states = input.providers.map(getOnboardingProviderState);
  if (states.includes("checking")) return "agent_starting";
  return states.includes("signIn") ? "signed_out" : "no_agent";
}

/** Why a selected agent's own state blocks sending, as `getAntigravitySendBlockReason` checks it. */
export function blockedProviderReason(
  provider: Pick<ServerProvider, "installed" | "auth">,
): ComposerSendFailureReason {
  if (!provider.installed) return "no_agent";
  return provider.auth.status === "unauthenticated" ? "signed_out" : "no_model";
}

/** The browser's own mark for a key press or IME text; text the app inserts carries neither. */
export function isTypedInput(event: object): boolean {
  const inputType = "inputType" in event ? event.inputType : undefined;
  return inputType === "insertText" || inputType === "insertCompositionText";
}

// Held Enter repeats the press; the same window as repeated clicks in `ui.click`.
const REPEAT_WINDOW_MS = 1_000;
// Presses without a connection wait for it; the oldest are dropped past this.
const MAX_HELD_EVENTS = 20;

interface Moment {
  readonly wall: number;
  readonly monotonic: number;
}
const readClocks = (): Moment => ({ wall: Date.now(), monotonic: performance.now() });

/**
 * Reports typing and failed sends to the composer's own environment. Unlike clicks, events are
 * held in memory while it is disconnected: a lost connection is one of the failures to count.
 * They are also held until this person's own server says whether it shares usage data, and dropped
 * when it does not, whichever server the chat is on.
 */
export function createComposerAnalytics(now: () => Moment = readClocks) {
  // The wall clock can be changed and the monotonic one can stop during sleep. The larger age is
  // the safe one: an event looks older, never younger than an opt-in.
  const ageOf = (at: Moment) => {
    const { wall, monotonic } = now();
    return Math.ceil(Math.max(0, wall - at.wall, monotonic - at.monotonic));
  };
  const typedIn = new Set<EnvironmentId>();
  let lastFailure: { readonly key: string; readonly at: Moment } | null = null;
  let held: Array<{
    readonly environmentId: EnvironmentId;
    readonly event: HeldEvent;
    readonly at: Moment;
  }> = [];
  let connectedIds: ReadonlyArray<EnvironmentId> = [];
  let send: SendEvent | null = null;
  let usageDataAllowed: boolean | null = null;

  const hold = (environmentId: EnvironmentId, event: HeldEvent, at: Moment) => {
    if (usageDataAllowed === false) return;
    held = [...held, { environmentId, event, at }].slice(-MAX_HELD_EVENTS);
  };
  const report = (environmentId: EnvironmentId, event: HeldEvent, at: Moment) => {
    if (send === null || usageDataAllowed !== true || !connectedIds.includes(environmentId)) {
      hold(environmentId, event, at);
      return;
    }
    void send(environmentId, { ...event, ageMs: ageOf(at) }).then((result) => {
      // Any other failure may have reached the server, so sending again could count twice.
      if (result._tag === "Failure" && isUnavailable(Cause.squash(result.cause))) {
        hold(environmentId, event, at);
      }
    });
  };

  return {
    /** The server keeps the once-per-install mark; this only saves it a message per key press. */
    typed(environmentId: EnvironmentId) {
      if (usageDataAllowed === false || typedIn.has(environmentId)) return;
      typedIn.add(environmentId);
      report(environmentId, { event: "app.first_message_typed" }, now());
    },
    sendFailed(environmentId: EnvironmentId, reason: ComposerSendFailureReason) {
      const at = now();
      const key = `${environmentId} ${reason}`;
      const repeated = lastFailure?.key === key && ageOf(lastFailure.at) < REPEAT_WINDOW_MS;
      lastFailure = { key, at };
      if (!repeated) report(environmentId, { event: "composer.send_failed", reason }, at);
    },
    /** `allowed` is the answer of this person's own server, null while it is not known. */
    connect(
      environmentIds: ReadonlyArray<EnvironmentId>,
      allowed: boolean | null,
      sender: SendEvent,
    ) {
      connectedIds = environmentIds;
      usageDataAllowed = allowed;
      send = sender;
      // Typing after a later opt-in counts again.
      if (allowed === false) typedIn.clear();
      const pending = held;
      held = [];
      for (const { environmentId, event, at } of pending) report(environmentId, event, at);
    },
  };
}

export const composerAnalytics = createComposerAnalytics();

const draftOf = (target: ComposerThreadTarget) =>
  useComposerDraftStore.getState().getComposerDraft(target);
const sendingDrafts = new Set<{
  readonly targetKey: string;
  readonly draft: ComposerThreadDraftState | null;
}>();

/** Marks the draft as going out until the returned function runs. */
export function startSendingDraft(target: ComposerThreadTarget): () => void {
  const entry = { targetKey: composerTargetKey(target), draft: draftOf(target) };
  sendingDrafts.add(entry);
  return () => void sendingDrafts.delete(entry);
}

/** Whether an earlier press is already sending this same draft, so another one is no failure. */
export function isDraftBeingSent(target: ComposerThreadTarget): boolean {
  const targetKey = composerTargetKey(target);
  const draft = draftOf(target);
  return [...sendingDrafts].some(
    (entry) => entry.targetKey === targetKey && !composerDraftContentChanged(entry.draft, draft),
  );
}

import type { Clerk } from "@clerk/clerk-js";
import { passkeys } from "@clerk/electron/passkeys";
import { useAuth, useClerk } from "@clerk/react";
import { managedCapabilityDenial } from "@t3tools/client-runtime/contract-labels";
import * as Schema from "effect/Schema";
import { useEffect, useRef, useState, type ReactNode } from "react";

import { hasCloudPublicConfig } from "../cloud/publicConfig";
import { resolveClerkSignInProps } from "../components/clerk/authRedirect";
import { DesktopSignInStep } from "../components/onboarding/DesktopSignInStep";
import { isElectron } from "../env";
import { useLocalStorage } from "../hooks/useLocalStorage";
import { useRecordClientEvent } from "../hooks/useRecordClientEvent";
import { useClientSettings, useClientSettingsHydrationStatus } from "../hooks/useSettings";
import { productSurface } from "../product/productFlags";
import { usePrimaryEnvironmentId } from "../state/environments";
import { usePrimaryManagedPolicy } from "../state/managedPolicy";
import {
  phoneSignInPlace,
  type PhoneSignInMethod,
  type PhoneSignInView,
} from "./phoneSignIn.logic";
import { PhoneSignInStep } from "./PhoneSignInStep";

type StepProps = {
  // False for routes that ask for a specific part of setup, such as importing projects.
  readonly enabled: boolean;
  readonly children: ReactNode;
};

/** The Welcome route's sign-in step: ours in Up.computer, upstream's elsewhere. */
export function WelcomeSignInStep(props: StepProps) {
  return productSurface("onboarding") === "upcomputer" ? (
    <PhoneSignInGate {...props} />
  ) : (
    <DesktopSignInStep {...props} />
  );
}

// Upstream's key, so a person who skipped its step is not asked again.
const SKIPPED_STORAGE_KEY = "t3code:desktop-welcome-sign-in-skipped:v1";

// A person who backs out is not shown an error.
const CANCELLED_CODES = new Set([
  "oauth_access_denied",
  "passkey_operation_aborted",
  "passkey_retrieval_cancelled",
]);

// IsomorphicClerk forwards clerk-js's environment getter, but @clerk/react leaves it untyped.
function hasEnvironment(clerk: object): clerk is Pick<Clerk, "__internal_environment"> {
  return "__internal_environment" in clerk;
}

/** The methods this Clerk instance turns on and this window can finish, in display order. */
function availableMethods(clerk: object): PhoneSignInMethod[] {
  const settings = hasEnvironment(clerk) ? clerk.__internal_environment?.userSettings : undefined;
  if (!settings) return [];
  const social = settings.authenticatableSocialStrategies;
  const firstFactor = (attribute: "email_address" | "passkey") =>
    settings.attributes[attribute]?.enabled === true &&
    settings.attributes[attribute].used_for_first_factor;
  const methods: PhoneSignInMethod[] = [];
  if (social.includes("oauth_github")) methods.push("github");
  if (social.includes("oauth_google")) methods.push("google");
  if (firstFactor("email_address")) methods.push("email");
  // Linux Electron on the app's own scheme has neither renderer WebAuthn nor the native bridge.
  if (firstFactor("passkey") && passkeys.isSupported()) methods.push("passkey");
  return methods;
}

/** Every available method is in this list, so rows only go away when Clerk loads. */
function likelyMethods(): PhoneSignInMethod[] {
  return passkeys.isSupported()
    ? ["github", "google", "email", "passkey"]
    : ["github", "google", "email"];
}

function isCancelled(error: unknown) {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    CANCELLED_CODES.has(String(error.code))
  );
}

/**
 * The first step of desktop setup: an optional UpComputer Connect sign-in that links the phone
 * app, before agent setup. It shows to the same people as upstream's `DesktopSignInStep`: a fresh
 * desktop install signed out of a configured, allowed Connect. A sign-in made here ends on the
 * phone app's code and "Continue to agent setup"; Skip goes straight to `children`.
 */
function PhoneSignInGate({ enabled, children }: StepProps) {
  const hydrated = useClientSettingsHydrationStatus() === "ready";
  const onboardingDone = useClientSettings((settings) => settings.onboardingCompletedAt) !== null;
  const connectDenied = managedCapabilityDenial(usePrimaryManagedPolicy(), "connect") !== undefined;
  const [skipped, setSkipped] = useLocalStorage(SKIPPED_STORAGE_KEY, false, Schema.Boolean);
  // Skip works even when storage refuses the write; storing it only spares the next launch.
  const [leftNow, setLeftNow] = useState(false);
  if (
    !enabled ||
    !isElectron ||
    !hasCloudPublicConfig() ||
    !hydrated ||
    onboardingDone ||
    connectDenied ||
    skipped ||
    leftNow
  ) {
    return children;
  }
  return (
    <SignedOutGate
      onLeave={(outcome) => {
        setLeftNow(true);
        if (outcome === "skipped") setSkipped(true);
      }}
    >
      {children}
    </SignedOutGate>
  );
}

type Outcome = "continued" | "skipped";

// Clerk hooks need the provider, which exists only when Connect is configured.
function SignedOutGate({
  onLeave,
  children,
}: {
  readonly onLeave: (outcome: Outcome) => void;
  readonly children: ReactNode;
}) {
  const clerk = useClerk();
  // Pending sessions count as signed in, as in Connect setup, so they never see this again.
  const { isLoaded, isSignedIn } = useAuth({ treatPendingAsSignedOut: false });
  // Set once a sign-in starts here, so only a sign-in made on this step shows its result.
  const [started, setStarted] = useState(false);
  // A failed Clerk load leaves nothing to sign in with; local setup goes on.
  if (clerk.status === "error") return children;
  if (isLoaded && isSignedIn && !started) return children;
  const methods = isLoaded ? availableMethods(clerk) : undefined;
  if (methods?.length === 0 && !isSignedIn) return children;
  return (
    <SignInPage
      methods={methods}
      signedIn={isLoaded && isSignedIn}
      onStart={() => setStarted(true)}
      onLeave={onLeave}
    />
  );
}

function SignInPage({
  methods,
  signedIn,
  onStart,
  onLeave,
}: {
  readonly methods: readonly PhoneSignInMethod[] | undefined;
  readonly signedIn: boolean;
  readonly onStart: () => void;
  readonly onLeave: (outcome: Outcome) => void;
}) {
  const clerk = useClerk();
  const recordClientEvent = useRecordClientEvent();
  const environmentId = usePrimaryEnvironmentId() ?? undefined;
  // Skip, Cancel and each new attempt retire older attempts, so those show no error or modal.
  // This cannot cancel an OAuth grant that the browser already finished.
  const attemptRef = useRef(0);
  // One sign-in at a time: the desktop OAuth transport keeps one attempt id per window, so a
  // second method started before the first opens its browser makes both callbacks fail.
  const [pending, setPending] = useState<PhoneSignInMethod | null>(null);
  // Cancel frees the methods, so it shows only once the pending OAuth attempt's browser is open.
  const [browserOpen, setBrowserOpen] = useState(false);
  const [failed, setFailed] = useState(false);

  // While Clerk loads, this page may still give way to agent setup (signed in, or no methods),
  // so the step counts as viewed only once its choices show.
  const loading = methods === undefined && !signedIn;
  const viewed = useRef(false);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- records a telemetry event once the step's choices show
  useEffect(() => {
    if (viewed.current || loading || environmentId === undefined) return;
    viewed.current = true;
    recordClientEvent(environmentId, {
      event: "onboarding.step.viewed",
      step: "connection",
      flow: "welcome",
    });
  }, [environmentId, loading, recordClientEvent]);

  const leave = (outcome: Outcome) => {
    attemptRef.current += 1;
    recordClientEvent(environmentId, {
      event: "onboarding.step.completed",
      step: "connection",
      flow: "welcome",
      outcome,
    });
    onLeave(outcome);
  };

  // Electron routes through the hash, so this keeps the Welcome page.
  const signInModalProps = () => resolveClerkSignInProps(window.location.href, true);

  const attempt = async (
    method: PhoneSignInMethod,
    signIn: (isCurrent: () => boolean) => Promise<unknown>,
  ) => {
    const current = ++attemptRef.current;
    const isCurrent = () => current === attemptRef.current;
    setFailed(false);
    setBrowserOpen(false);
    setPending(method);
    try {
      await signIn(isCurrent);
    } catch (error) {
      if (isCurrent() && !isCancelled(error)) setFailed(true);
    }
    if (isCurrent()) setPending(null);
  };

  const signInWithProvider = async (
    strategy: "oauth_github" | "oauth_google",
    isCurrent: () => boolean,
  ) => {
    // oxlint-disable-next-line t3code/no-rpc-permission-bypass -- Clerk's client, not an environment RPC client
    const signIn = clerk.client?.signIn;
    // Without the desktop transport Clerk would send this window away; its modal handles that.
    if (!signIn || clerk.__internal_oauthTransport === null) {
      clerk.openSignIn(signInModalProps());
      return;
    }
    // Backing out of the browser sends no callback and the SDK waits minutes for one, so focus
    // offers Cancel once the browser has opened, as upstream's step frees its buttons. The
    // transport opens it in the same task that this attempt's new sign-in gets its redirect URL,
    // so a fresh id with a URL means the browser is open. Before then Cancel stays hidden.
    const previousId = signIn.id;
    const listener = new AbortController();
    window.addEventListener(
      "focus",
      () => {
        if (!isCurrent()) listener.abort();
        else if (
          signIn.id !== previousId &&
          signIn.firstFactorVerification.externalVerificationRedirectURL
        ) {
          setBrowserOpen(true);
        }
      },
      { signal: listener.signal },
    );
    // The transport opens the system browser and replaces both URLs with its own callback.
    await signIn
      .authenticateWithRedirect({
        strategy,
        redirectUrl: window.location.href,
        redirectUrlComplete: window.location.href,
        __internal_callbackParams: {
          // Stay here once signed in: the step shows the phone app's code next.
          __internal_navigateOnSetActive: async () => {},
          // A second factor or missing sign-up fields need Clerk's own screens, unless the
          // person has since skipped, cancelled or started another method.
          __internal_navigate: async () => {
            if (isCurrent()) clerk.openSignIn(signInModalProps());
          },
        },
      })
      .finally(() => listener.abort());
  };

  const signInWithPasskey = async (isCurrent: () => boolean) => {
    // oxlint-disable-next-line t3code/no-rpc-permission-bypass -- Clerk's client, not an environment RPC client
    const signIn = clerk.client?.signIn;
    if (!signIn) return;
    const result = await signIn.authenticateWithPasskey({ flow: "discoverable" });
    if (result.status === "complete") {
      await clerk.setActive({ session: result.createdSessionId });
    } else if (isCurrent()) {
      clerk.openSignIn(signInModalProps());
    }
  };

  const signInWith = (method: PhoneSignInMethod) => {
    onStart();
    if (method === "email") {
      attemptRef.current += 1;
      setFailed(false);
      // Clerk's own email flow covers codes, passwords and new accounts; hide the providers.
      clerk.openSignIn({
        ...signInModalProps(),
        appearance: { elements: { socialButtonsRoot: "hidden", dividerRow: "hidden" } },
      });
      return;
    }
    void attempt(method, (isCurrent) =>
      method === "passkey"
        ? signInWithPasskey(isCurrent)
        : signInWithProvider(method === "github" ? "oauth_github" : "oauth_google", isCurrent),
    );
  };

  const shownMethods = methods ?? likelyMethods();
  const view: PhoneSignInView = signedIn
    ? { kind: "done" }
    : methods === undefined
      ? { kind: "loading", methods: shownMethods }
      : pending !== null
        ? { kind: "waiting", methods: shownMethods, method: pending }
        : failed
          ? { kind: "failed", methods: shownMethods }
          : { kind: "offer", methods: shownMethods };

  return (
    <PhoneSignInStep
      view={view}
      place={phoneSignInPlace(navigator.platform)}
      onSignIn={signInWith}
      onCancel={
        browserOpen
          ? () => {
              attemptRef.current += 1;
              setPending(null);
              setBrowserOpen(false);
            }
          : undefined
      }
      onSkip={() => leave("skipped")}
      onContinue={() => leave("continued")}
    />
  );
}

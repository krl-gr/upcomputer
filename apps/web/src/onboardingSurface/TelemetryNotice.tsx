import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { Link } from "@tanstack/react-router";
import { T, useGT, useMessages } from "gt-react";

import { useTelemetryLockedOffMessage } from "../components/settings/TelemetrySettings";
import { useTelemetryPreference } from "../components/settings/UsageDataSetting";
import { PRIVACY_POLICY_URL } from "../legalLinks";
import { cn } from "../lib/utils";
import { managedTelemetryOffMessage, useManagedPolicy } from "../state/managedPolicy";
import { useFirstRunAgentPreview } from "./firstRunAgentPreview";
import { turnRequestedAtom, useFirstRunAgentSetup } from "./FirstRunAgent";

/** What the app collects and how to turn it off, on every first screen a new user can see. */
export function TelemetryNotice({
  environmentId,
  className,
}: {
  readonly environmentId: EnvironmentId;
  readonly className?: string;
}) {
  const gt = useGT();
  const messages = useMessages();
  const [preference] = useTelemetryPreference(environmentId);
  const lockedOff = useTelemetryLockedOffMessage();
  // A dev server always has usage data off; the preview shows what a new user reads.
  const preview = useFirstRunAgentPreview() !== null;
  const offMessage =
    managedTelemetryOffMessage(useManagedPolicy(environmentId), messages) ??
    (preference?.lockedBy === "policy"
      ? gt`Your organization turned off usage data.`
      : preference?.lockedBy === "environment"
        ? gt`Usage data is turned off by the UPCOMPUTER_TELEMETRY_ENABLED environment variable.`
        : preference?.enabled === false
          ? gt`Usage data is off.`
          : lockedOff);
  const telemetryOff = preview ? undefined : offMessage;
  return (
    <p className={cn("text-2xs leading-relaxed text-muted-foreground/70", className)}>
      {telemetryOff === undefined ? (
        <T>
          Up.computer collects pseudonymous product usage data to improve the app. You can turn it
          off in{" "}
          <Link
            className="underline decoration-current/40 underline-offset-2 hover:text-muted-foreground"
            to="/settings/about"
          >
            Settings
          </Link>
          . See the{" "}
          <a
            className="underline decoration-current/40 underline-offset-2 hover:text-muted-foreground"
            href={PRIVACY_POLICY_URL}
            target="_blank"
            rel="noreferrer noopener"
          >
            privacy policy
          </a>
          .
        </T>
      ) : (
        <>
          {telemetryOff}{" "}
          <T>
            See the{" "}
            <a
              className="underline decoration-current/40 underline-offset-2 hover:text-muted-foreground"
              href={PRIVACY_POLICY_URL}
              target="_blank"
              rel="noreferrer noopener"
            >
              privacy policy
            </a>
            .
          </T>
        </>
      )}
    </p>
  );
}

/** The notice in the app a new user lands in instead of the Welcome page, until they send a message. */
export function FirstRunTelemetryNotice(props: {
  readonly environmentId: EnvironmentId;
  readonly className?: string;
}) {
  const [{ start }] = useFirstRunAgentSetup(props.environmentId);
  const turnRequested = useAtomValue(turnRequestedAtom);
  const preview = useFirstRunAgentPreview();
  return (start === null && preview === null) || turnRequested ? null : (
    <TelemetryNotice {...props} />
  );
}

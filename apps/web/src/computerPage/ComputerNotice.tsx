import { useAtomValue } from "@effect/atom-react";
import { connectionErrorText } from "@t3tools/client-runtime/connection";
import {
  hostPressureExplanation,
  hostPressureTitle,
} from "@t3tools/client-runtime/host-pressure-dismissals";
import { hostPressureWarningKinds, type HostPressure } from "@t3tools/contracts/resourceTelemetry";
import { useNavigate } from "@tanstack/react-router";
import { T, useGT, useMessages } from "gt-react";
import { useState, type ReactNode } from "react";

import { APP_VERSION } from "../branding";
import {
  OutdatedServerUpdateAction,
  ServerUpdateAction,
  ServerUpdateProgress,
} from "../components/ServerUpdateAction";
import { useConnectionDiagnosis } from "../components/settings/ConnectionDiagnosisDetails";
import { Button } from "../components/ui/button";
import type { ComputerReach } from "./computerPage.logic";
import { environmentCatalog } from "../connection/catalog";
import { formatBytes } from "../lib/formatBytes";
import { cn } from "../lib/utils";
import type { SidebarComputer } from "../sidebarComputers/useSidebarComputers";
import { serverEnvironment } from "../state/server";
import { useAtomCommand } from "../state/use-atom-command";
import {
  resolveServerConfigVersionMismatch,
  resolveServerSelfUpdateCapability,
  supportsDesktopAppUpdate,
} from "../versionSkew";

function Notice(props: {
  readonly tone: "warning" | "neutral";
  readonly title: string;
  readonly children: ReactNode;
  readonly actions?: ReactNode;
}) {
  return (
    <div
      role={props.tone === "warning" ? "alert" : "status"}
      className={cn(
        "flex flex-wrap items-center gap-x-6 gap-y-3 rounded-xl border px-4 py-3",
        props.tone === "warning"
          ? "border-warning/32 bg-warning-surface"
          : "border-border/60 bg-card/40",
      )}
    >
      <div className="min-w-0 flex-1 basis-80">
        <p className="text-sm font-medium">{props.title}</p>
        <div className="mt-0.5 text-xs text-pretty text-muted-foreground">{props.children}</div>
      </div>
      {props.actions !== undefined ? (
        <div className="flex shrink-0 items-center gap-1.5">{props.actions}</div>
      ) : null}
    </div>
  );
}

/** What is wrong with the computer and the one thing that fixes it; nothing when all is well. */
export function ComputerNotices(props: {
  readonly computer: SidebarComputer;
  readonly reach: ComputerReach;
  readonly pressure: HostPressure | null;
}) {
  const { computer, reach, pressure } = props;
  return (
    <>
      <PressureNotice computer={computer} pressure={pressure} />
      <VersionNotice computer={computer} />
      {reach === "away" && !computer.unsupported ? <AwayNotice computer={computer} /> : null}
    </>
  );
}

function PressureNotice(props: {
  readonly computer: SidebarComputer;
  readonly pressure: HostPressure | null;
}) {
  const { computer, pressure } = props;
  const m = useMessages();
  const navigate = useNavigate();
  const kinds = pressure === null ? [] : hostPressureWarningKinds(pressure);
  const kind = kinds[0];
  if (pressure === null || kind === undefined) return null;
  return (
    <Notice
      tone="warning"
      title={m(hostPressureTitle(kind, computer.name))}
      actions={
        kinds.includes("disk") ? (
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              void navigate({
                to: "/settings/storage",
                search: { machine: computer.environmentId },
              })
            }
          >
            <T>Free up space</T>
          </Button>
        ) : undefined
      }
    >
      {kinds.map((entry) => (
        <p key={entry}>{m(hostPressureExplanation(entry, pressure, formatBytes))}</p>
      ))}
    </Notice>
  );
}

function VersionNotice(props: { readonly computer: SidebarComputer }) {
  const { computer } = props;
  const { environmentId, presentation } = computer;
  const gt = useGT();
  const updateState = useAtomValue(serverEnvironment.updateStateAtom(environmentId));
  const updating = updateState.status === "running";
  if (computer.status !== "outdated" && !updating) return null;
  const mismatch = resolveServerConfigVersionMismatch(presentation.serverConfig);
  const label = updateState.status === "failed" ? gt`Retry update` : gt`Update`;
  const action = updating ? undefined : computer.unsupported ? (
    presentation.entry.serverUpdateRequired === true ? (
      <OutdatedServerUpdateAction
        environmentId={environmentId}
        serverLabel={computer.name}
        fromVersion={undefined}
        targetVersion={APP_VERSION}
        switchedOn={presentation.entry.enabled}
        label={label}
      />
    ) : undefined
  ) : mismatch ? (
    <ServerUpdateAction
      environmentId={environmentId}
      serverLabel={computer.name}
      selfUpdate={resolveServerSelfUpdateCapability(presentation.serverConfig)}
      installation={presentation.serverConfig?.environment.capabilities.serverInstallation}
      desktopAppUpdate={supportsDesktopAppUpdate(presentation.serverConfig)}
      targetVersion={mismatch.clientVersion}
      label={label}
    />
  ) : undefined;
  return (
    <Notice
      tone="neutral"
      title={
        updating
          ? gt`Updating ${{ name: computer.name }}`
          : computer.unsupported
            ? gt`${{ name: computer.name }} needs an update to connect`
            : gt`An update is available for ${{ name: computer.name }}`
      }
      actions={action}
    >
      {updateState.status === "idle" ? (
        computer.unsupported ? (
          <T>
            It runs an older Up.computer. Until it is updated, this page shows what it had when it
            last connected.
          </T>
        ) : computer.serverVersion === null ? (
          gt`It runs an older version of Up.computer. Update it to ${{ appVersion: APP_VERSION }} so everything works.`
        ) : (
          gt`It runs Up.computer ${{ version: computer.serverVersion }}. Update it to ${{ appVersion: APP_VERSION }} so everything works.`
        )
      ) : (
        <ServerUpdateProgress state={updateState} />
      )}
    </Notice>
  );
}

/** Why it cannot be reached and what to try first; Connections has every step. */
function AwayNotice(props: { readonly computer: SidebarComputer }) {
  const { computer } = props;
  const m = useMessages();
  const gt = useGT();
  const retryNow = useAtomCommand(environmentCatalog.retryNow);
  const [retrying, setRetrying] = useState(false);
  const { diagnosis } = useConnectionDiagnosis(computer.presentation);
  const { connection } = computer.presentation;
  if (connection.awaitingApproval) {
    return (
      <Notice tone="neutral" title={gt`${{ name: computer.name }} has to approve this device`}>
        {connectionErrorText(connection, m)}
      </Notice>
    );
  }
  return (
    <Notice
      tone="neutral"
      title={diagnosis?.headline ?? gt`${{ name: computer.name }} can't be reached`}
      actions={
        <Button
          size="sm"
          variant="outline"
          disabled={retrying}
          onClick={() => {
            setRetrying(true);
            void retryNow(computer.environmentId).finally(() => setRetrying(false));
          }}
        >
          {retrying ? <T>Trying...</T> : <T>Try again</T>}
        </Button>
      }
    >
      {diagnosis?.steps[0] !== undefined ? <p>{diagnosis.steps[0]}</p> : null}
      <p>
        <T>New chats and bots wait until it is back. Up.computer keeps trying.</T>
      </p>
    </Notice>
  );
}

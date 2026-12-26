import { useAtomValue } from "@effect/atom-react";
import { connectionErrorText } from "@t3tools/client-runtime/connection";
import { hostPressureExplanation } from "@t3tools/client-runtime/host-pressure-dismissals";
import {
  hostPressureWarningKinds,
  type HostPressure,
  type HostPressureKind,
} from "@t3tools/contracts/resourceTelemetry";
import { useNavigate } from "@tanstack/react-router";
import { T, useGT, useMessages } from "gt-react";
import { CircleArrowUpIcon, TriangleAlertIcon, UnplugIcon, type LucideIcon } from "lucide-react";
import { useState, type ReactNode } from "react";

import { APP_VERSION } from "../branding";
import {
  OutdatedServerUpdateAction,
  ServerUpdateAction,
  ServerUpdateProgress,
} from "../components/ServerUpdateAction";
import { useConnectionDiagnosis } from "../components/settings/ConnectionDiagnosisDetails";
import { Button } from "../components/ui/button";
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
import { ChatActions } from "./ChatActions";
import { formatCpuShare } from "./computerFormat";
import { heaviestRow, type ComputerReach } from "./computerPage.logic";
import type { ComputerActivity } from "./useComputerActivity";
import { useWorkloadName } from "./useWorkloadName";

function Notice(props: {
  readonly icon: LucideIcon;
  readonly warning?: boolean;
  readonly title: string;
  readonly children: ReactNode;
  readonly actions?: ReactNode;
}) {
  const { icon: Icon, warning = false, title, children, actions } = props;
  return (
    <div
      role={warning ? "alert" : "status"}
      className={cn(
        "col-span-full flex flex-wrap items-center gap-x-3.5 gap-y-3 rounded-xl border px-4 py-3.5",
        warning ? "border-warning/32 bg-warning-surface" : "border-border bg-card shadow-xs/5",
      )}
    >
      <Icon
        aria-hidden
        className={cn(
          "size-5 shrink-0",
          warning ? "text-warning-foreground" : "text-muted-foreground",
        )}
      />
      <div className="min-w-0 flex-1 basis-64">
        <p className="text-sm font-semibold">{title}</p>
        <div
          className={cn(
            "text-sm text-pretty",
            warning ? "text-foreground/76" : "text-muted-foreground",
          )}
        >
          {children}
        </div>
      </div>
      {actions === undefined ? null : (
        <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>
      )}
    </div>
  );
}

/** What is wrong with the computer and the one thing that fixes it; nothing when all is well. */
export function ComputerNotices(props: {
  readonly computer: SidebarComputer;
  readonly reach: ComputerReach;
  readonly updating: boolean;
  readonly activity: ComputerActivity;
}) {
  const { computer, reach, updating, activity } = props;
  const { pressure } = activity;
  return (
    <>
      {pressure === null
        ? null
        : hostPressureWarningKinds(pressure).map((kind) => (
            <PressureNotice
              key={kind}
              kind={kind}
              computer={computer}
              pressure={pressure}
              activity={activity}
            />
          ))}
      <VersionNotice computer={computer} />
      {/* An update restarts the computer, so not reaching it then is expected. */}
      {reach === "away" && !computer.unsupported && !updating ? (
        <AwayNotice computer={computer} />
      ) : null}
    </>
  );
}

function PressureNotice(props: {
  readonly kind: HostPressureKind;
  readonly computer: SidebarComputer;
  readonly pressure: HostPressure;
  readonly activity: ComputerActivity;
}) {
  const { kind, computer, pressure, activity } = props;
  const { environmentId } = computer;
  const gt = useGT();
  const m = useMessages();
  const navigate = useNavigate();
  const nameOf = useWorkloadName();
  const heaviest = heaviestRow(pressure, activity.rows);
  const row = heaviest?.metric === kind ? heaviest.row : null;
  const name = row === null ? "" : nameOf(row);
  if (kind === "disk" || kind === "io") {
    return (
      <Notice
        warning
        icon={TriangleAlertIcon}
        title={kind === "disk" ? gt`Almost out of disk space` : gt`Waiting for the disk`}
        actions={
          kind === "disk" ? (
            <Button
              size="sm"
              variant="inverted"
              onClick={() =>
                void navigate({ to: "/settings/maintenance", search: { machine: environmentId } })
              }
            >
              <T>Free up space</T>
            </Button>
          ) : undefined
        }
      >
        {m(hostPressureExplanation(kind, pressure, formatBytes))}
      </Notice>
    );
  }
  const memory = kind === "memory";
  return (
    <Notice
      warning
      icon={TriangleAlertIcon}
      title={memory ? gt`Low on memory` : gt`CPU overloaded`}
      actions={
        row === null || row.thread === null ? undefined : (
          <ChatActions environmentId={environmentId} thread={row.thread} name={name} inNotice />
        )
      }
    >
      {row === null
        ? memory
          ? m(hostPressureExplanation(kind, pressure, formatBytes))
          : gt`Chats may answer slowly.`
        : memory
          ? gt`Chats may stop answering. ${{ name }} uses ${{ amount: formatBytes(row.workload.memoryBytes) }}.`
          : gt`Chats may answer slowly. ${{ name }} uses ${{ amount: formatCpuShare(row.workload.cpuCores, activity.host?.cpuCount ?? 0) }} of the CPU.`}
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
        variant="inverted"
        size="sm"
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
      variant="inverted"
      size="sm"
    />
  ) : undefined;
  return (
    <Notice
      icon={CircleArrowUpIcon}
      title={
        updating
          ? gt`Updating`
          : updateState.status === "failed"
            ? gt`The update did not finish`
            : computer.unsupported
              ? gt`Update needed`
              : gt`Update available`
      }
      actions={action}
    >
      {updateState.status === "idle" ? (
        computer.unsupported ? (
          <T>
            This computer runs an older Up.computer. Until it is updated, this page shows what it
            had when it last connected.
          </T>
        ) : computer.serverVersion === null ? (
          gt`This computer runs an older version of Up.computer. Update it to ${{ appVersion: APP_VERSION }} so everything works.`
        ) : (
          gt`This computer runs Up.computer ${{ version: computer.serverVersion }}. Update it to ${{ appVersion: APP_VERSION }} so everything works.`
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
      <Notice icon={UnplugIcon} title={gt`${{ name: computer.name }} has to approve this device`}>
        {connectionErrorText(connection, m)}
      </Notice>
    );
  }
  return (
    <Notice
      icon={UnplugIcon}
      title={diagnosis?.headline ?? gt`${{ name: computer.name }} can't be reached`}
      actions={
        <Button
          size="sm"
          variant="inverted"
          disabled={retrying}
          onClick={() => {
            setRetrying(true);
            void retryNow(computer.environmentId).finally(() => setRetrying(false));
          }}
        >
          {retrying ? <T>Trying...</T> : <T>Try now</T>}
        </Button>
      }
    >
      {diagnosis?.steps[0] !== undefined ? <p>{diagnosis.steps[0]}</p> : null}
      <p>
        <T>New chats and bots wait until it is back.</T>
      </p>
    </Notice>
  );
}

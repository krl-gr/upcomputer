import { useAtomValue } from "@effect/atom-react";
import { resolveProviderInstanceDisplayName } from "@t3tools/client-runtime/state/provider-instance-display";
import {
  getProviderStatusKey,
  getProviderSummary,
  getProviderVersionLabel,
} from "@t3tools/client-runtime/provider-status";
import type { HostPowerSnapshot } from "@t3tools/contracts/background";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ServerProvider } from "@t3tools/contracts/server";
import { useNavigate } from "@tanstack/react-router";
import { T, useGT, useMessages } from "gt-react";
import { SmartphoneIcon } from "lucide-react";
import type { ReactNode } from "react";

import { ProviderInstanceIcon } from "../components/chat/ProviderInstanceIcon";
import { EnvironmentTransportLabel } from "../components/settings/EnvironmentRow";
import { PROVIDER_STATUS_STYLES } from "../components/settings/providerStatus";
import { InlineButton } from "../components/ui/button";
import { cn } from "../lib/utils";
import type { SidebarComputer } from "../sidebarComputers/useSidebarComputers";
import { useDeviceState } from "../state/device";
import { serverEnvironment } from "../state/server";

function FactsSection(props: {
  readonly title: string;
  readonly action?: ReactNode;
  readonly children: ReactNode;
}) {
  return (
    <section className="min-w-0">
      <div className="flex h-7 items-center justify-between gap-2">
        <h2 className="text-sm font-medium">{props.title}</h2>
        <span className="text-xs">{props.action}</span>
      </div>
      <div className="mt-1 divide-y divide-border/50">{props.children}</div>
    </section>
  );
}

/** The computer's agents, its open simulators, and what it is. Settings holds the controls. */
export function ComputerFacts(props: {
  readonly computer: SidebarComputer;
  /** Connected now; otherwise what it last said about itself, without what may have changed. */
  readonly live: boolean;
  readonly shortcut: string | null;
  readonly power: HostPowerSnapshot | null;
}) {
  const { computer, live } = props;
  return (
    <div className="grid gap-x-10 gap-y-8 @2xl:grid-cols-2">
      <InstalledProviders environmentId={computer.environmentId} live={live} />
      <div className="flex min-w-0 flex-col gap-8">
        {live ? <OpenDevices environmentId={computer.environmentId} /> : null}
        <ComputerDetails {...props} />
      </div>
    </div>
  );
}

function InstalledProviders(props: {
  readonly environmentId: EnvironmentId;
  readonly live: boolean;
}) {
  const { environmentId, live } = props;
  const gt = useGT();
  const navigate = useNavigate();
  const providers = (
    useAtomValue(serverEnvironment.providersValueAtom(environmentId)) ?? []
  ).filter((provider) => provider.enabled && (provider.installed || provider.statusPending));
  if (providers.length === 0) return null;
  return (
    <FactsSection
      title={gt`Providers`}
      action={
        <InlineButton
          tone="muted"
          onClick={() =>
            void navigate({ to: "/settings/providers", search: { machine: environmentId } })
          }
        >
          <T>Manage</T>
        </InlineButton>
      }
    >
      {providers.map((provider) => (
        <ProviderFact key={provider.instanceId} provider={provider} live={live} />
      ))}
    </FactsSection>
  );
}

function ProviderFact(props: { readonly provider: ServerProvider; readonly live: boolean }) {
  const { provider, live } = props;
  const gt = useGT();
  const m = useMessages();
  const name = resolveProviderInstanceDisplayName(provider);
  const key = getProviderStatusKey(provider);
  const updateTo =
    provider.versionAdvisory?.status === "behind_latest"
      ? provider.versionAdvisory.latestVersion
      : null;
  const signedOut = provider.auth.status === "unauthenticated";
  const text = signedOut
    ? gt`Sign in needed`
    : key === "ready"
      ? updateTo !== null
        ? gt`${{ version: updateTo }} available`
        : gt`Ready`
      : getProviderSummary(provider, m).headline;
  return (
    <div className="flex h-9 items-center gap-2.5 text-xs">
      <ProviderInstanceIcon
        driverKind={provider.driver}
        displayName={name}
        size="compact"
        iconClassName="size-4"
      />
      <span className="truncate text-sm">{name}</span>
      <span className="shrink-0 text-muted-foreground tabular-nums">
        {getProviderVersionLabel(provider.version)}
      </span>
      {!live ? null : (
        <span
          className={cn(
            "ml-auto flex min-w-0 items-center gap-1.5",
            signedOut || key === "warning" || key === "error"
              ? "text-warning-foreground"
              : "text-muted-foreground",
          )}
        >
          <span
            aria-hidden
            className={cn(
              "size-1.5 shrink-0 rounded-full",
              signedOut ? "bg-warning" : PROVIDER_STATUS_STYLES[key].dot,
            )}
          />
          <span className="truncate">{text}</span>
        </span>
      )}
    </div>
  );
}

function OpenDevices(props: { readonly environmentId: EnvironmentId }) {
  const gt = useGT();
  const { state } = useDeviceState(props.environmentId);
  const devices = state.devices.filter((device) => device.booted && !device.physical);
  if (devices.length === 0) return null;
  return (
    <FactsSection title={gt`Open simulators`}>
      {devices.map((device) => (
        <div
          key={`${device.hostId}:${device.id}`}
          className="flex h-9 items-center gap-2.5 text-xs"
        >
          <SmartphoneIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
          <span className="truncate text-sm">{device.name}</span>
          <span className="ml-auto shrink-0 text-muted-foreground tabular-nums">
            {`${device.platform === "ios" ? "iOS" : "Android"} ${device.version}`}
          </span>
        </div>
      ))}
    </FactsSection>
  );
}

function Fact(props: { readonly label: string; readonly children: ReactNode }) {
  return (
    <div className="flex h-9 items-center justify-between gap-4 text-xs">
      <span className="shrink-0 text-muted-foreground">{props.label}</span>
      <span className="min-w-0 truncate">{props.children}</span>
    </div>
  );
}

const SYSTEM_NAMES = { darwin: "macOS", linux: "Linux", windows: "Windows" } as const;

function ComputerDetails(props: {
  readonly computer: SidebarComputer;
  readonly shortcut: string | null;
  readonly power: HostPowerSnapshot | null;
}) {
  const { computer, shortcut, power } = props;
  const gt = useGT();
  const platform = computer.presentation.serverConfig?.environment.platform;
  const system =
    platform === undefined || platform.os === "unknown" ? null : SYSTEM_NAMES[platform.os];
  const chip =
    platform?.arch === "arm64"
      ? platform.os === "darwin"
        ? gt`Apple silicon`
        : "ARM"
      : platform?.arch === "x64"
        ? platform.os === "darwin"
          ? "Intel"
          : gt`64-bit`
        : null;
  const powerText =
    power === null || power.stale || power.onBattery === "unknown"
      ? null
      : power.onBattery === "true"
        ? power.lowPowerMode === "true"
          ? gt`On battery, low power mode`
          : gt`On battery`
        : gt`Plugged in`;
  const hot = power?.thermalState === "serious" || power?.thermalState === "critical";
  return (
    <FactsSection title={gt`Details`}>
      {computer.serverVersion !== null ? (
        <Fact label="Up.computer">
          <span className="tabular-nums">{computer.serverVersion}</span>
        </Fact>
      ) : null}
      {system !== null ? (
        <Fact label={gt`System`}>{[system, chip].filter((text) => text !== null).join(", ")}</Fact>
      ) : null}
      <Fact label={gt`Connection`}>
        <EnvironmentTransportLabel environment={computer.presentation} />
      </Fact>
      {powerText !== null ? (
        <Fact label={gt`Power`}>{hot ? gt`${{ power: powerText }}, running hot` : powerText}</Fact>
      ) : null}
      {shortcut !== null ? <Fact label={gt`Shortcut`}>{shortcut}</Fact> : null}
    </FactsSection>
  );
}

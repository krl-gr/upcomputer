import { useAtomValue } from "@effect/atom-react";
import {
  getProviderStatusKey,
  getProviderSummary,
  getProviderVersionLabel,
} from "@t3tools/client-runtime/provider-status";
import { isProviderUpdateActive } from "@t3tools/client-runtime/provider-update";
import {
  hasOneClickUpdateProviderCandidate,
  isProviderUpdateCandidate,
} from "@t3tools/client-runtime/provider-update-all";
import { resolveProviderInstanceDisplayName } from "@t3tools/client-runtime/state/provider-instance-display";
import { AuthProvidersManageScope } from "@t3tools/contracts/auth";
import type { HostPowerSnapshot } from "@t3tools/contracts/background";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ServerProviderUsageWindow } from "@t3tools/contracts/providerUsageLimits";
import type { ServerProvider } from "@t3tools/contracts/server";
import {
  paceRemainingPercent,
  planUsageWindows,
  remainingPercent,
  usageLimitDisplayPercent,
} from "@t3tools/shared/usageLimits";
import { useNavigate } from "@tanstack/react-router";
import { T, useGT, useMessages } from "gt-react";
import {
  ChevronRightIcon,
  CircleArrowUpIcon,
  HexagonIcon,
  InfoIcon,
  SmartphoneIcon,
} from "lucide-react";
import { useState } from "react";

import { ProviderInstanceIcon } from "../components/chat/ProviderInstanceIcon";
import { EnvironmentTransportLabel } from "../components/settings/EnvironmentRow";
import { Button, InlineButton } from "../components/ui/button";
import { SharedTooltipTrigger } from "../components/ui/shared-tooltip";
import { useNowMinute } from "../hooks/useNowMinute";
import { useClientSettings } from "../hooks/useSettings";
import { cn } from "../lib/utils";
import type { SidebarComputer } from "../sidebarComputers/useSidebarComputers";
import { useDeviceState } from "../state/device";
import { serverEnvironment } from "../state/server";
import { useEnvironmentScope } from "../state/session";
import { useAtomCommand } from "../state/use-atom-command";
import { ComputerCard } from "./ComputerCard";
import { usePowerText } from "./usePowerText";

/** The agents installed there and what is left of their plans. Settings holds the controls. */
export function ProvidersCard(props: {
  readonly environmentId: EnvironmentId;
  /** Connected now; otherwise only what it last said about itself. */
  readonly live: boolean;
}) {
  const { environmentId, live } = props;
  const gt = useGT();
  const navigate = useNavigate();
  const all = useAtomValue(serverEnvironment.providersValueAtom(environmentId)) ?? [];
  const providers = all.filter(
    (provider) => provider.enabled && (provider.installed || provider.statusPending),
  );
  return (
    <ComputerCard
      icon={HexagonIcon}
      title={gt`Providers`}
      className={cn(live && "order-5 col-span-2")}
      aside={
        live ? (
          <span className="ml-auto text-sm">
            <InlineButton
              tone="muted"
              onClick={() =>
                void navigate({ to: "/settings/providers", search: { machine: environmentId } })
              }
            >
              <T>Manage</T>
              <ChevronRightIcon aria-hidden className="size-3.5" />
            </InlineButton>
          </span>
        ) : undefined
      }
    >
      {providers.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          <T>No providers are set up here.</T>
        </p>
      ) : (
        <ul className="-mb-1.5">
          {providers.map((provider) => (
            <ProviderRow
              key={provider.instanceId}
              environmentId={environmentId}
              provider={provider}
              providers={all}
              live={live}
            />
          ))}
        </ul>
      )}
    </ComputerCard>
  );
}

/** The two limits that say most: this session's and this week's, over every model. */
function shownWindows(provider: ServerProvider): ReadonlyArray<ServerProviderUsageWindow> {
  const windows = planUsageWindows(provider.driver, provider.usageLimits?.windows ?? []).filter(
    (window) => window.modelIds === undefined,
  );
  const main = (["session", "weekly", "monthly"] as const).flatMap(
    (kind) => windows.find((window) => window.kind === kind) ?? [],
  );
  return (main.length > 0 ? main : windows).slice(0, 2);
}

function ProviderRow(props: {
  readonly environmentId: EnvironmentId;
  readonly provider: ServerProvider;
  readonly providers: ReadonlyArray<ServerProvider>;
  readonly live: boolean;
}) {
  const { environmentId, provider, providers, live } = props;
  const m = useMessages();
  const navigate = useNavigate();
  const name = resolveProviderInstanceDisplayName(provider);
  const key = getProviderStatusKey(provider);
  const signedOut = provider.auth.status === "unauthenticated";
  const windows = shownWindows(provider);
  return (
    <li
      data-computer-provider={provider.instanceId}
      className="flex min-h-10 flex-wrap items-center gap-x-2.5 gap-y-1 border-t border-border py-1.5"
    >
      <span className="flex size-4.5 shrink-0 items-center justify-center">
        <ProviderInstanceIcon
          driverKind={provider.driver}
          displayName={name}
          acpRegistryIconUrl={provider.iconUrl}
          size="compact"
          iconClassName="size-4"
        />
      </span>
      <span className="flex min-w-0 flex-1 items-baseline gap-2">
        <span className="truncate text-sm">{name}</span>
        <span className="truncate text-xs text-muted-foreground tabular-nums">
          {getProviderVersionLabel(provider.version)}
        </span>
      </span>
      {!live ? null : signedOut ? (
        <Button
          size="xs"
          variant="outline"
          onClick={() =>
            void navigate({
              to: "/settings/providers",
              search: { machine: environmentId, instanceId: provider.instanceId },
            })
          }
        >
          <T>Sign in</T>
        </Button>
      ) : key === "warning" || key === "error" ? (
        <span className="max-w-1/2 truncate text-xs text-warning-foreground">
          {getProviderSummary(provider, m).headline}
        </span>
      ) : windows.length === 0 ? null : (
        <span className="order-last flex w-full gap-4 pl-7 @min-[561px]:order-none @min-[561px]:w-auto @min-[561px]:pl-0">
          {windows.map((window) => (
            <PlanLimit key={window.id} window={window} />
          ))}
        </span>
      )}
      {live ? (
        <ProviderUpdate environmentId={environmentId} provider={provider} providers={providers} />
      ) : null}
    </li>
  );
}

const LOW_LIMIT_PERCENT = 20;

/** What is left of one limit. The mark is where an even pace would be by now. */
function PlanLimit(props: { readonly window: ServerProviderUsageWindow }) {
  const { window } = props;
  const gt = useGT();
  const showUsed = useClientSettings((settings) => settings.usageLimitsShowUsed);
  const now = Date.parse(useNowMinute());
  const left = remainingPercent(window);
  const pace = paceRemainingPercent(window, now);
  const shown = usageLimitDisplayPercent(left, showUsed);
  const low = left <= LOW_LIMIT_PERCENT;
  const label =
    window.kind === "session"
      ? gt({ context: "usage limit" })`Session`
      : window.kind === "weekly"
        ? gt({ context: "usage limit" })`Weekly`
        : window.kind === "monthly"
          ? gt({ context: "usage limit" })`Monthly`
          : window.label;
  return (
    <SharedTooltipTrigger
      label={
        showUsed
          ? gt`${{ limit: label }} limit: ${{ percent: shown }}% used`
          : gt`${{ limit: label }} limit: ${{ percent: shown }}% left`
      }
      render={
        <span className="flex w-34 items-center gap-1.5 text-xs @min-[901px]:w-28 @min-[1041px]:w-37" />
      }
    >
      <span className="w-12 shrink-0 truncate text-muted-foreground">{label}</span>
      <span aria-hidden className="relative h-1.5 min-w-0 flex-1 rounded-full bg-foreground/8">
        <span
          className={cn(
            "absolute inset-y-0 left-0 rounded-full",
            low ? "bg-warning" : "bg-foreground/60",
          )}
          style={{ width: `${shown}%` }}
        />
        {pace === null ? null : (
          <span
            className="absolute -inset-y-0.5 w-0.5 -translate-x-1/2 rounded-full bg-foreground ring-2 ring-card"
            style={{ left: `${usageLimitDisplayPercent(pace, showUsed)}%` }}
          />
        )}
      </span>
      <span
        className={cn(
          "w-8 shrink-0 text-right tabular-nums",
          low && "font-semibold text-warning-foreground",
        )}
      >
        {`${shown}%`}
      </span>
    </SharedTooltipTrigger>
  );
}

function ProviderUpdate(props: {
  readonly environmentId: EnvironmentId;
  readonly provider: ServerProvider;
  readonly providers: ReadonlyArray<ServerProvider>;
}) {
  const { environmentId, provider, providers } = props;
  const gt = useGT();
  const canManage = useEnvironmentScope(environmentId, AuthProvidersManageScope);
  const updateProvider = useAtomCommand(serverEnvironment.updateProvider);
  const [starting, setStarting] = useState(false);
  if (starting || isProviderUpdateActive(provider)) {
    return (
      <span className="text-xs text-muted-foreground">
        <T>Updating...</T>
      </span>
    );
  }
  if (
    !canManage ||
    !isProviderUpdateCandidate(provider) ||
    !hasOneClickUpdateProviderCandidate(provider, providers)
  ) {
    // Keeps the limits of every row in line.
    return <span aria-hidden className="hidden w-6 @min-[561px]:block" />;
  }
  const label = gt`Update to ${{ version: provider.versionAdvisory.latestVersion }}`;
  return (
    <SharedTooltipTrigger
      label={label}
      render={
        <Button
          size="icon-xs"
          variant="ghost-muted"
          aria-label={label}
          onClick={() => {
            setStarting(true);
            void updateProvider({
              environmentId,
              input: { provider: provider.driver, instanceId: provider.instanceId },
            }).finally(() => setStarting(false));
          }}
        >
          <CircleArrowUpIcon />
        </Button>
      }
    />
  );
}

export function SimulatorsCard(props: { readonly environmentId: EnvironmentId }) {
  const gt = useGT();
  const { state } = useDeviceState(props.environmentId);
  const devices = state.devices.filter((device) => device.booted && !device.physical);
  if (devices.length === 0) return null;
  return (
    <ComputerCard icon={SmartphoneIcon} title={gt`Open simulators`} className="order-6 col-span-2">
      <ul className="flex flex-wrap gap-x-6 gap-y-1.5">
        {devices.map((device) => (
          <li key={`${device.hostId}:${device.id}`} className="flex min-w-0 items-center gap-2">
            <SmartphoneIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
            <span className="truncate text-sm">{device.name}</span>
            <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
              {`${device.platform === "ios" ? "iOS" : "Android"} ${device.version}`}
            </span>
          </li>
        ))}
      </ul>
    </ComputerCard>
  );
}

const SYSTEM_NAMES = { darwin: "macOS", linux: "Linux", windows: "Windows" } as const;

function useSystemText(computer: SidebarComputer): string | null {
  const gt = useGT();
  const platform = computer.presentation.serverConfig?.environment.platform;
  if (platform === undefined || platform.os === "unknown") return null;
  const mac = platform.os === "darwin";
  const chip =
    platform.arch === "arm64"
      ? mac
        ? gt`Apple silicon`
        : "ARM"
      : platform.arch === "x64"
        ? mac
          ? "Intel"
          : gt`64-bit`
        : null;
  return [SYSTEM_NAMES[platform.os], chip].filter((text) => text !== null).join(", ");
}

export function AboutCard(props: {
  readonly computer: SidebarComputer;
  readonly shortcut: string | null;
  /** Null when the Heat card already says it. */
  readonly power: HostPowerSnapshot | null;
}) {
  const { computer, shortcut } = props;
  const gt = useGT();
  const power = usePowerText(props.power);
  const system = useSystemText(computer);
  const facts = [
    { label: "Up.computer", value: computer.serverVersion },
    { label: gt`System`, value: system },
    {
      label: gt`Connection`,
      value: <EnvironmentTransportLabel environment={computer.presentation} />,
    },
    { label: gt`Power`, value: power },
    { label: gt`Shortcut`, value: shortcut },
  ].filter((fact) => fact.value !== null);
  return (
    <ComputerCard icon={InfoIcon} title={gt`This computer`} className="order-7 col-span-2">
      <dl className="grid gap-x-8 gap-y-1 text-sm @min-[561px]:grid-cols-2">
        {facts.map((fact) => (
          <div key={fact.label} className="flex justify-between gap-2 whitespace-nowrap">
            <dt className="text-muted-foreground">{fact.label}</dt>
            <dd className="truncate tabular-nums">{fact.value}</dd>
          </div>
        ))}
      </dl>
    </ComputerCard>
  );
}

/** The same facts in one line, for a computer that is away. */
export function AboutLine(props: {
  readonly computer: SidebarComputer;
  readonly shortcut: string | null;
}) {
  const { computer, shortcut } = props;
  const system = useSystemText(computer);
  const facts = [
    computer.serverVersion === null ? null : `Up.computer ${computer.serverVersion}`,
    system,
    shortcut,
  ].filter((fact) => fact !== null);
  return (
    <footer className="px-5 pb-7 text-center text-sm text-muted-foreground">
      {facts.join(", ")}
    </footer>
  );
}

import { useAtomValue } from "@effect/atom-react";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import { resolveProviderInstanceDisplayName } from "@t3tools/client-runtime/state/provider-instance-display";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import { AuthEnvironmentMaintainScope } from "@t3tools/contracts/auth";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { ResourceTelemetryProcess } from "@t3tools/contracts/resourceTelemetry";
import type { ServerProcessSignal, ServerProvider } from "@t3tools/contracts/server";
import { formatDuration } from "@t3tools/shared/usageLimitsCopy";
import { BotAvatar, useBots } from "@t3tools/tasks-web/bots";
import { Link } from "@tanstack/react-router";
import * as Option from "effect/Option";
import { T, plural, part, useGT, useMessages } from "gt-react";
import {
  AppWindowIcon,
  BotIcon,
  EllipsisIcon,
  LayersIcon,
  ListIcon,
  SquareTerminalIcon,
} from "lucide-react";
import { useState, type ReactNode } from "react";

import { ProviderInstanceIcon } from "../components/chat/ProviderInstanceIcon";
import { processIdentityKey } from "../components/settings/ResourceTelemetryDiagnostics.logic";
import { InlineButton } from "../components/ui/button";
import { Skeleton } from "../components/ui/skeleton";
import { toastManager } from "../components/ui/toast";
import { formatBytes } from "../lib/formatBytes";
import { cn } from "../lib/utils";
import { ensureLocalApi } from "../localApi";
import { serverEnvironment } from "../state/server";
import { useEnvironmentScope } from "../state/session";
import { useAtomCommand } from "../state/use-atom-command";
import { textDirection } from "../textDirection";
import { buildThreadRouteParams } from "../threadRoutes";
import { ChatActions, useOpenChat } from "./ChatActions";
import { ComputerCard } from "./ComputerCard";
import { formatCpuShare } from "./computerFormat";
import {
  barStarts,
  foldRows,
  heaviestRow,
  keepOrder,
  loadColor,
  machineUsage,
  shareOf,
  sortProcesses,
  sortWorkloads,
  usageSum,
  type MachineUsage,
  type Usage,
  type UsageMetric,
} from "./computerPage.logic";
import { useWorkingThreads, type ComputerActivity, type WorkloadRow } from "./useComputerActivity";
import { useWorkloadName } from "./useWorkloadName";

const SHOWN_ROWS = 10;
const SHOWN_PROCESSES = 6;

/** The bot whose own chat a row is, so the row wears its face. */
function useBotByThread(environmentId: EnvironmentId) {
  const { bots } = useBots(environmentId);
  return (threadId: ThreadId | null) =>
    threadId === null ? undefined : bots.find((bot) => bot.threadId === threadId);
}

const CARD_CLASS = "order-2 col-span-2 @min-[901px]:flex-1";
/** An icon, a name, and a reading with its bar for each measure. A tiny window drops the bars. */
const ROW_GRID =
  "grid grid-cols-[18px_minmax(0,1fr)_36px_64px] items-center gap-x-2.5 @min-[561px]:grid-cols-[18px_minmax(0,1fr)_36px_66px_64px_66px] @min-[1041px]:grid-cols-[18px_minmax(0,1fr)_36px_92px_64px_92px]";

/** Everything on the computer, chats first. Clicking a row shows its processes and what helps. */
export function RunningCard(props: {
  readonly environmentId: EnvironmentId;
  readonly activity: ComputerActivity;
}) {
  const { environmentId, activity } = props;
  const { host, telemetry, measured, rows, pressure } = activity;
  const gt = useGT();
  const title = gt`Running now`;
  if (!measured) {
    return (
      <ComputerCard icon={ListIcon} title={title} className={CARD_CLASS}>
        <p className="mb-2 text-sm text-muted-foreground">
          <T>This computer does not report what each agent uses.</T>
        </p>
        <WorkingThreads environmentId={environmentId} providers={activity.providers} />
      </ComputerCard>
    );
  }
  return (
    <ComputerCard
      icon={ListIcon}
      title={title}
      className={CARD_CLASS}
      aside={
        <span aria-hidden className="ml-auto flex text-xs @min-[561px]:contents">
          <span className="ml-auto w-9 shrink-0 text-right @min-[561px]:mr-19 @min-[1041px]:mr-25.5">
            {gt({ context: "machine load row label" })`CPU`}
          </span>
          <span className="ml-2.5 w-16 shrink-0 text-right @min-[561px]:mr-19 @min-[561px]:ml-2.5 @min-[1041px]:mr-25.5">
            {gt({ context: "machine load row label" })`Memory`}
          </span>
        </span>
      }
    >
      {host === null || telemetry === null ? (
        <div aria-hidden className="flex flex-col gap-6 border-t border-border pt-4">
          <Skeleton className="h-4 w-3/5" />
          <Skeleton className="h-4 w-2/5" />
          <Skeleton className="h-4 w-1/2" />
        </div>
      ) : (
        <WorkloadList
          environmentId={environmentId}
          rows={rows}
          heaviest={heaviestRow(pressure, rows)}
          machine={machineUsage(
            host,
            rows.map((row) => row.workload),
          )}
        />
      )}
    </ComputerCard>
  );
}

interface Bars {
  readonly usage: Usage;
  readonly cpu: { readonly from: number; readonly share: number };
  readonly memory: { readonly from: number; readonly share: number };
}

function WorkloadList(props: {
  readonly environmentId: EnvironmentId;
  readonly rows: ReadonlyArray<WorkloadRow>;
  readonly heaviest: { readonly metric: UsageMetric; readonly row: WorkloadRow } | null;
  readonly machine: MachineUsage;
}) {
  const { environmentId, heaviest, machine } = props;
  const gt = useGT();
  const nameOf = useWorkloadName();
  const botOf = useBotByThread(environmentId);
  const [pointedAt, setPointedAt] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  // Readings change every second: rows trade places only while nobody points at or reads one.
  const [order, setOrder] = useState<ReadonlyArray<string> | null>(null);
  // A row that ended, such as a stopped chat, is no longer being read.
  if (open !== null && !props.rows.some((row) => row.workload.key === open)) setOpen(null);
  const sorted = sortWorkloads(props.rows, heaviest?.metric ?? "cpu", machine.total.cpuCores);
  const held = order !== null && (pointedAt || open !== null);
  const rows = held ? keepOrder(sorted, order, (row) => row.workload.key) : sorted;
  const keys = sorted.map((row) => row.workload.key);
  if (!held && (order === null || order.join("\n") !== keys.join("\n"))) setOrder(keys);

  const { shown, folded } = foldRows(rows, showAll ? Infinity : SHOWN_ROWS);
  const foldable = foldRows(rows, SHOWN_ROWS).folded.length > 0;
  const app = rows.filter((row) => row.workload.kind === "app");
  // Every bar starts where the one above it ends, the folded and the quiet ones too.
  const usages: ReadonlyArray<Usage> = [
    ...shown.map((row) => row.workload),
    ...(folded.length > 0 ? [usageSum(folded.map((row) => row.workload))] : []),
    ...app.map((row) => row.workload),
    machine.other,
  ];
  const cpuShares = usages.map((usage) => shareOf(usage.cpuCores, machine.total.cpuCores));
  const memoryShares = usages.map((usage) => shareOf(usage.memoryBytes, machine.total.memoryBytes));
  const cpuStarts = barStarts(cpuShares);
  const memoryStarts = barStarts(memoryShares);
  const barsAt = (index: number): Bars => ({
    usage: usages[index]!,
    cpu: { from: cpuStarts[index]!, share: cpuShares[index]! },
    memory: { from: memoryStarts[index]!, share: memoryShares[index]! },
  });
  const item = (row: WorkloadRow, index: number) => {
    const { key } = row.workload;
    const expanded = open === key;
    return (
      <WorkloadItem
        key={key}
        environmentId={environmentId}
        row={row}
        name={nameOf(row)}
        bot={botOf(row.workload.threadId)}
        bars={barsAt(index)}
        totalCores={machine.total.cpuCores}
        metric={heaviest?.metric ?? "cpu"}
        warns={heaviest?.row.workload.key === key ? heaviest.metric : null}
        expanded={expanded}
        onToggle={() => setOpen(expanded ? null : key)}
      />
    );
  };
  const afterFold = shown.length + (folded.length > 0 ? 1 : 0);
  return (
    <ul
      className="-mb-1.5"
      onPointerEnter={() => setPointedAt(true)}
      onPointerLeave={() => setPointedAt(false)}
    >
      {shown.map(item)}
      {!foldable ? null : (
        <li className="border-t border-border">
          <button
            type="button"
            aria-expanded={showAll}
            className={ROW_BUTTON}
            onClick={() => setShowAll(!showAll)}
          >
            <EllipsisIcon aria-hidden className="size-4 text-muted-foreground" />
            <span className="truncate text-sm text-muted-foreground">
              {showAll ? gt`Show fewer` : gt`${{ count: folded.length }} more`}
            </span>
            {showAll ? null : (
              <Readings bars={barsAt(shown.length)} totalCores={machine.total.cpuCores} />
            )}
          </button>
        </li>
      )}
      {app.map((row, index) => item(row, afterFold + index))}
      <li
        data-computer-workload="other"
        className={cn(ROW_GRID, "h-11 border-t border-border text-muted-foreground")}
      >
        <LayersIcon aria-hidden className="size-4" />
        <span className="truncate text-sm">
          <T>Other apps</T>
        </span>
        <Readings bars={barsAt(usages.length - 1)} totalCores={machine.total.cpuCores} quiet />
      </li>
    </ul>
  );
}

const ROW_BUTTON = cn(
  ROW_GRID,
  "-mx-2 h-11 w-[calc(100%+1rem)] cursor-pointer rounded-lg px-2 text-left outline-none hover:bg-foreground/5 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
);

function Readings(props: {
  readonly bars: Bars;
  readonly totalCores: number;
  readonly quiet?: boolean;
  readonly warns?: UsageMetric | null;
}) {
  const { bars, totalCores, quiet = false, warns = null } = props;
  const text = (metric: UsageMetric) =>
    cn(
      "text-right text-xs whitespace-nowrap tabular-nums",
      warns === metric && "font-semibold text-warning-foreground",
    );
  return (
    <>
      <span className={text("cpu")}>{formatCpuShare(bars.usage.cpuCores, totalCores)}</span>
      <UsageBar {...bars.cpu} quiet={quiet} />
      <span className={text("memory")}>{formatBytes(bars.usage.memoryBytes)}</span>
      <UsageBar {...bars.memory} quiet={quiet} />
    </>
  );
}

/** Colored by how full the computer is by then, and grey where there is nothing to see. */
function UsageBar(props: {
  readonly from: number;
  readonly share: number;
  readonly quiet: boolean;
}) {
  const { from, share, quiet } = props;
  const colored = !quiet && share >= 0.004;
  return (
    <span
      aria-hidden
      className="relative hidden h-1.5 rounded-full bg-foreground/8 @min-[561px]:block"
    >
      <span
        className={cn("absolute inset-y-0 rounded-full", !colored && "bg-muted-foreground/60")}
        style={{
          // The last 5% keeps room for the smallest bar.
          left: `${(from * 95).toFixed(2)}%`,
          width: `max(6px, ${(Math.min(share, 1 - from) * 95).toFixed(2)}%)`,
          background: colored
            ? `linear-gradient(90deg, ${loadColor(from)}, ${loadColor(from + share)})`
            : undefined,
        }}
      />
    </span>
  );
}

type Bot = ReturnType<typeof useBots>["bots"][number];

function ProviderIcon(props: { readonly provider: ServerProvider | null }) {
  const { provider } = props;
  if (provider === null) return <BotIcon aria-hidden className="size-4 text-muted-foreground" />;
  return (
    <ProviderInstanceIcon
      driverKind={provider.driver}
      displayName={resolveProviderInstanceDisplayName(provider)}
      acpRegistryIconUrl={provider.iconUrl}
      size="compact"
      iconClassName="size-4"
    />
  );
}

function WorkloadIcon(props: { readonly row: WorkloadRow; readonly bot: Bot | undefined }) {
  const { row, bot } = props;
  if (bot !== undefined) {
    return <BotAvatar id={bot.agent.id} appearance={bot.appearance} state="idle" size={18} />;
  }
  if (row.workload.kind === "terminal") {
    return <SquareTerminalIcon aria-hidden className="size-4 text-muted-foreground" />;
  }
  if (row.workload.kind === "app")
    return <AppWindowIcon aria-hidden className="size-4 text-muted-foreground" />;
  return <ProviderIcon provider={row.provider} />;
}

function WorkloadItem(props: {
  readonly environmentId: EnvironmentId;
  readonly row: WorkloadRow;
  readonly name: string;
  readonly bot: Bot | undefined;
  readonly bars: Bars;
  readonly totalCores: number;
  readonly metric: UsageMetric;
  /** What the computer is short of, when this uses most of it. */
  readonly warns: UsageMetric | null;
  readonly expanded: boolean;
  readonly onToggle: () => void;
}) {
  const { environmentId, row, name, bot, bars, totalCores, metric, warns, expanded } = props;
  const { workload, sharedBy } = row;
  const gt = useGT();
  const quiet = workload.kind === "app";
  return (
    <li data-computer-workload={workload.key} className="border-t border-border">
      <button
        type="button"
        aria-expanded={expanded}
        className={cn(
          ROW_BUTTON,
          quiet && "text-muted-foreground",
          warns !== null ? "bg-warning-surface hover:bg-warning/16" : expanded && "bg-foreground/5",
        )}
        onClick={props.onToggle}
      >
        <span className="flex size-4.5 items-center justify-center">
          <WorkloadIcon row={row} bot={bot} />
        </span>
        <span className="flex min-w-0 items-baseline gap-2">
          <span dir={textDirection(name)} className="truncate text-sm">
            {name}
          </span>
          {sharedBy.length > 0 ? (
            <span className="shrink-0 text-xs text-muted-foreground">
              {gt`${plural(
                { count: sharedBy.length },
                {
                  one: part`Used by ${{ count: sharedBy.length }} chat`,
                  other: part`Shared by ${{ count: sharedBy.length }} chats`,
                },
              )}`}
            </span>
          ) : null}
        </span>
        <Readings bars={bars} totalCores={totalCores} quiet={quiet} warns={warns} />
      </button>
      {expanded ? (
        <WorkloadDetails
          environmentId={environmentId}
          row={row}
          name={name}
          isBot={bot !== undefined}
          metric={metric}
          totalCores={totalCores}
        />
      ) : null}
    </li>
  );
}

function useQuitProcess(environmentId: EnvironmentId) {
  const gt = useGT();
  const m = useMessages();
  const signalProcess = useAtomCommand(serverEnvironment.signalProcess, { reportFailure: false });
  const [quitting, setQuitting] = useState<ReadonlyMap<string, ServerProcessSignal>>(
    () => new Map(),
  );
  const failed = (description: string | undefined) =>
    toastManager.add({ type: "error", title: gt`Could not quit the process`, description });
  const quit = async (process: ResourceTelemetryProcess, signal: ServerProcessSignal) => {
    const key = processIdentityKey(process);
    if (
      signal === "SIGKILL" &&
      !(await ensureLocalApi().dialogs.confirm(
        gt`Force quit ${{ name: process.name }}? Work it has not saved is lost.`,
        { variant: "destructive" },
      ))
    ) {
      return;
    }
    setQuitting((current) => new Map(current).set(key, signal));
    const result = await signalProcess({ environmentId, input: { ...process.identity, signal } });
    if (result._tag === "Failure") {
      setQuitting((current) => new Map([...current].filter(([entry]) => entry !== key)));
      if (isAtomCommandInterrupted(result)) return;
      failed(thrownErrorMessage(squashAtomCommandFailure(result), m) ?? undefined);
    } else if (!result.value.signaled) {
      setQuitting((current) => new Map([...current].filter(([entry]) => entry !== key)));
      failed(Option.getOrUndefined(result.value.message));
    }
  };
  return { quitting, quit };
}

/** What a row is made of: the chats that share it, its processes, and what can be done. */
function WorkloadDetails(props: {
  readonly environmentId: EnvironmentId;
  readonly row: WorkloadRow;
  readonly name: string;
  readonly isBot: boolean;
  readonly metric: UsageMetric;
  readonly totalCores: number;
}) {
  const { environmentId, row, name, isBot, metric, totalCores } = props;
  const { workload, thread, sharedBy, provider, projectTitle } = row;
  const gt = useGT();
  const m = useMessages();
  const openChat = useOpenChat(environmentId);
  const canSignal =
    useEnvironmentScope(environmentId, AuthEnvironmentMaintainScope) && workload.kind !== "app";
  const { quitting, quit } = useQuitProcess(environmentId);
  const [showAll, setShowAll] = useState(false);
  // Kept as it was when opened, so no process moves away from under the pointer.
  const [order] = useState(() => sortProcesses(workload.processes, metric).map(processIdentityKey));
  const ordered = keepOrder(workload.processes, order, processIdentityKey);
  const processes = showAll ? ordered : ordered.slice(0, SHOWN_PROCESSES);
  const hidden = ordered.length - processes.length;
  const root = workload.processes[0];
  const facts = [
    isBot ? gt`Bot` : thread?.sidebarHidden === true ? gt`Worker` : null,
    isBot ? null : projectTitle,
    provider !== null && workload.threadId !== null
      ? resolveProviderInstanceDisplayName(provider)
      : null,
    root === undefined ? null : gt`running for ${{ time: formatDuration(root.runTimeMs, m) }}`,
  ].filter((fact) => fact !== null);
  return (
    <div className="pt-1.5 pb-3.5 pl-7 text-xs">
      <p className="truncate text-muted-foreground">{facts.join(" · ")}</p>
      {sharedBy.length > 0 ? (
        <p className="mt-1.5 flex min-w-0 flex-wrap gap-x-3 gap-y-1">
          {sharedBy.map((entry) => (
            <InlineButton key={entry.id} onClick={() => openChat(entry.id)}>
              {entry.title}
            </InlineButton>
          ))}
        </p>
      ) : null}
      <ul className="mt-1">
        {processes.map((process) => {
          const key = processIdentityKey(process);
          return (
            <li key={key} className="group/process flex h-7 items-center gap-3">
              <span className="flex min-w-0 flex-1 items-baseline gap-2">
                <span className="shrink-0">{process.name}</span>
                <span className="truncate font-mono text-2xs text-muted-foreground">
                  {process.command}
                </span>
              </span>
              {quitting.has(key) ? (
                <span className="text-muted-foreground">
                  <T>Quitting...</T>
                </span>
              ) : null}
              {/* A process may ignore Quit, so Force quit stays until that was tried. */}
              {canSignal && quitting.get(key) !== "SIGKILL" ? (
                <span className="sr-only flex gap-2.5 group-focus-within/process:not-sr-only group-hover/process:not-sr-only">
                  {quitting.has(key) ? null : (
                    <InlineButton tone="muted" onClick={() => void quit(process, "SIGINT")}>
                      <T>Quit</T>
                    </InlineButton>
                  )}
                  <InlineButton tone="muted" onClick={() => void quit(process, "SIGKILL")}>
                    <T>Force quit</T>
                  </InlineButton>
                </span>
              ) : null}
              <span className="w-9 shrink-0 text-right text-muted-foreground tabular-nums">
                {formatCpuShare(process.cpuPercent / 100, totalCores)}
              </span>
              <span className="w-16 shrink-0 text-right text-muted-foreground tabular-nums">
                {formatBytes(process.residentBytes)}
              </span>
            </li>
          );
        })}
      </ul>
      {hidden > 0 ? (
        <InlineButton tone="muted" className="mt-1" onClick={() => setShowAll(true)}>
          {gt`Show ${{ count: hidden }} more`}
        </InlineButton>
      ) : null}
      {thread === null ? null : (
        <div className="mt-2.5 flex flex-wrap gap-2">
          <ChatActions environmentId={environmentId} thread={thread} name={name} />
        </div>
      )}
    </div>
  );
}

/** The chats at work when their usage is unknown: the computer is away or does not measure it. */
function WorkingThreads(props: {
  readonly environmentId: EnvironmentId;
  readonly providers: ReadonlyArray<ServerProvider>;
  readonly empty?: ReactNode;
}) {
  const threads = useWorkingThreads(props.environmentId);
  const botOf = useBotByThread(props.environmentId);
  if (threads.length === 0) return props.empty ?? null;
  return (
    <ul className="-mb-1.5">
      {threads.map((thread) => {
        const bot = botOf(thread.id);
        return (
          <li key={thread.id} className="border-t border-border">
            <Link
              to="/$environmentId/$threadId"
              params={buildThreadRouteParams(scopeThreadRef(thread.environmentId, thread.id))}
              className="-mx-2 flex h-10 items-center gap-2.5 rounded-lg px-2 text-sm outline-none hover:bg-foreground/5 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
            >
              <span className="flex size-4.5 shrink-0 items-center justify-center">
                {bot === undefined ? (
                  <ProviderIcon
                    provider={
                      props.providers.find(
                        (provider) => provider.instanceId === thread.providerInstanceId,
                      ) ?? null
                    }
                  />
                ) : (
                  <BotAvatar id={bot.agent.id} appearance={bot.appearance} state="idle" size={18} />
                )}
              </span>
              <span dir={textDirection(thread.title)} className="truncate">
                {thread.title}
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/** What was at work when the computer was last connected; the agents may still be running. */
export function LastSeenCard(props: { readonly environmentId: EnvironmentId }) {
  const gt = useGT();
  const providers = useAtomValue(serverEnvironment.providersValueAtom(props.environmentId)) ?? [];
  return (
    <ComputerCard icon={ListIcon} title={gt`Running when it last connected`}>
      <WorkingThreads
        environmentId={props.environmentId}
        providers={providers}
        empty={
          <p className="text-sm text-muted-foreground">
            <T>No chats were working.</T>
          </p>
        }
      />
    </ComputerCard>
  );
}

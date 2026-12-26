import { useAtomValue } from "@effect/atom-react";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import { hostReportsMoveBlockers, threadCanMoveNow } from "@t3tools/client-runtime/state/peerLinks";
import { resolveProviderInstanceDisplayName } from "@t3tools/client-runtime/state/provider-instance-display";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import { AuthEnvironmentMaintainScope } from "@t3tools/contracts/auth";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import {
  hostPressureRanking,
  type ResourceTelemetryProcess,
} from "@t3tools/contracts/resourceTelemetry";
import type { ServerProcessSignal } from "@t3tools/contracts/server";
import { formatDuration } from "@t3tools/shared/usageLimitsCopy";
import { BotAvatar, useBots } from "@t3tools/tasks-web/bots";
import { Link, useNavigate } from "@tanstack/react-router";
import * as Option from "effect/Option";
import { T, plural, part, useGT, useMessages } from "gt-react";
import {
  AppWindowIcon,
  ArrowUpRightIcon,
  BotIcon,
  ChevronRightIcon,
  LayersIcon,
  OctagonXIcon,
  SquareTerminalIcon,
} from "lucide-react";
import { useState } from "react";

import { ProviderInstanceIcon } from "../components/chat/ProviderInstanceIcon";
import { useForceStopThread } from "../components/chat/useForceStopThread";
import { processIdentityKey } from "../components/settings/ResourceTelemetryDiagnostics.logic";
import { Button, InlineButton } from "../components/ui/button";
import { SharedTooltipTrigger } from "../components/ui/shared-tooltip";
import { Skeleton } from "../components/ui/skeleton";
import { toastManager } from "../components/ui/toast";
import { formatBytes } from "../lib/formatBytes";
import { cn } from "../lib/utils";
import { ensureLocalApi } from "../localApi";
import { useServerConfigs } from "../state/entities";
import { serverEnvironment } from "../state/server";
import { useEnvironmentScope } from "../state/session";
import { canMoveThreadsAtom, openThreadHandoffDialog } from "../state/threadHandoff";
import { useAtomCommand } from "../state/use-atom-command";
import { textDirection } from "../textDirection";
import { buildThreadRouteParams } from "../threadRoutes";
import {
  keepOrder,
  machineUsage,
  sortProcesses,
  sortWorkloads,
  usageOf,
  type MachineUsage,
  type UsageMetric,
} from "./computerPage.logic";
import { formatCpuShare } from "./ComputerVitals";
import { useWorkingThreads, type ComputerActivity, type WorkloadRow } from "./useComputerActivity";

const SHOWN_PROCESSES = 6;
/** Takes no room until the row is pointed at or focused, so names stay long. */
const SHOWN_WITH_ROW =
  "sr-only group-hover/workload:not-sr-only group-has-[:focus-visible]/workload:not-sr-only";
const METRICS: ReadonlyArray<UsageMetric> = ["cpu", "memory"];

function useOpenThread(environmentId: EnvironmentId) {
  const navigate = useNavigate();
  return (threadId: ThreadId) =>
    void navigate({
      to: "/$environmentId/$threadId",
      params: buildThreadRouteParams(scopeThreadRef(environmentId, threadId)),
    });
}

/** The bot whose own chat a row is, so the row wears its face. */
function useBotByThread(environmentId: EnvironmentId) {
  const { bots } = useBots(environmentId);
  return (threadId: ThreadId | null) =>
    threadId === null ? undefined : bots.find((bot) => bot.threadId === threadId);
}

function useWorkloadName() {
  const gt = useGT();
  return ({ workload, thread, provider }: WorkloadRow): string => {
    if (workload.kind === "app") return "Up.computer";
    if (workload.kind === "terminal") return gt`Terminal`;
    if (thread !== null) return thread.title;
    return provider === null
      ? (workload.agent ?? gt`Agent`)
      : resolveProviderInstanceDisplayName(provider);
  };
}

/** One list open at a time: which row, and in which list. */
interface OpenRow {
  readonly metric: UsageMetric;
  readonly key: string;
}

/**
 * What runs on the computer, once by processor and once by memory. Pointing at a row in one list
 * marks it in the other, and clicking it shows its processes.
 */
export function ComputerWorkloads(props: {
  readonly environmentId: EnvironmentId;
  readonly activity: ComputerActivity;
}) {
  const { environmentId, activity } = props;
  const { host, pressure, telemetry, measured, rows } = activity;
  const [hovered, setHovered] = useState<string | null>(null);
  const [open, setOpen] = useState<OpenRow | null>(null);
  const strained =
    pressure !== null &&
    (pressure.memory === "severe" || pressure.cpu === "severe" || pressure.macOSMemory != null);
  // Only the list of what the computer is short of warns.
  const pressing = strained ? hostPressureRanking(pressure) : null;
  const heaviest = strained ? pressure.heaviestAgents[0] : undefined;
  const culprit =
    heaviest === undefined
      ? undefined
      : (rows.find((row) => row.workload.key === `thread:${heaviest.threadId}`) ??
        rows.find(
          (row) => row.workload.agent === heaviest.agent && row.workload.threadId === null,
        ));
  const machine =
    host === null || telemetry === null
      ? null
      : machineUsage(
          host,
          rows.map((row) => row.workload),
        );
  return (
    <section aria-labelledby="computer-running-heading">
      <div className="flex min-h-7 flex-wrap items-center justify-between gap-x-6 gap-y-1">
        <h2 id="computer-running-heading" className="text-sm font-medium">
          <T>Running now</T>
        </h2>
        {measured && machine !== null ? <BandKeys /> : null}
      </div>
      {measured ? (
        <div className="mt-3 grid grid-cols-1 gap-x-10 gap-y-8 @3xl:grid-cols-2">
          {METRICS.map((metric) => (
            <section
              key={metric}
              aria-labelledby={`computer-usage-${metric}`}
              data-computer-usage={metric}
              className={cn("min-w-0", pressing === metric && "order-first @3xl:order-none")}
            >
              {machine === null ? (
                <UsageListPlaceholder metric={metric} />
              ) : (
                <UsageList
                  environmentId={environmentId}
                  metric={metric}
                  rows={rows}
                  machine={machine}
                  culpritKey={pressing === metric ? (culprit?.workload.key ?? null) : null}
                  hovered={hovered}
                  onHover={setHovered}
                  open={open}
                  onOpen={setOpen}
                />
              )}
            </section>
          ))}
        </div>
      ) : (
        <ThreadsWithoutUsage environmentId={environmentId} />
      )}
    </section>
  );
}

function UsageListHeading(props: {
  readonly metric: UsageMetric;
  readonly agents?: string;
  readonly free?: string;
}) {
  const gt = useGT();
  return (
    <div className="flex items-baseline gap-2 text-xs whitespace-nowrap text-muted-foreground tabular-nums">
      <h3 id={`computer-usage-${props.metric}`} className="font-medium text-foreground">
        {props.metric === "cpu"
          ? gt({ context: "machine load row label" })`CPU`
          : gt({ context: "machine load row label" })`Memory`}
      </h3>
      {props.agents === undefined ? null : <span>{gt`Agents ${{ amount: props.agents }}`}</span>}
      {props.free === undefined ? null : (
        <span className="ml-auto">
          {props.metric === "cpu"
            ? gt`${{ amount: props.free }} idle`
            : gt`${{ amount: props.free }} free`}
        </span>
      )}
    </div>
  );
}

/** The whole computer by one measure: a bar, and a row for every part of it, largest first. */
function UsageList(props: {
  readonly environmentId: EnvironmentId;
  readonly metric: UsageMetric;
  readonly rows: ReadonlyArray<WorkloadRow>;
  readonly machine: MachineUsage;
  readonly culpritKey: string | null;
  readonly hovered: string | null;
  readonly onHover: (key: string | null) => void;
  readonly open: OpenRow | null;
  readonly onOpen: (open: OpenRow | null) => void;
}) {
  const { environmentId, metric, machine, culpritKey, hovered, onHover, open, onOpen } = props;
  const nameOf = useWorkloadName();
  const botOf = useBotByThread(environmentId);
  // Readings change every second: rows trade places only while nobody points at or reads one.
  const [order, setOrder] = useState<ReadonlyArray<string> | null>(null);
  const sorted = sortWorkloads(props.rows, metric, machine.total.cpuCores);
  const held = order !== null && (hovered !== null || open !== null);
  const rows = held ? keepOrder(sorted, order, (row) => row.workload.key) : sorted;
  const keys = sorted.map((row) => row.workload.key);
  if (!held && (order === null || order.join("\n") !== keys.join("\n"))) setOrder(keys);
  const total = usageOf(machine.total, metric);
  const format = (value: number) =>
    metric === "memory" ? formatBytes(value) : formatCpuShare(value, total);
  const sum = (parts: ReadonlyArray<WorkloadRow>) =>
    parts.reduce((amount, row) => amount + usageOf(row.workload, metric), 0);
  const other = usageOf(machine.other, metric);
  return (
    <>
      <UsageListHeading
        metric={metric}
        agents={format(sum(rows.filter((row) => row.workload.kind === "agent")))}
        free={format(Math.max(0, total - sum(rows) - other))}
      />
      <UsageBand
        rows={rows}
        machine={machine}
        metric={metric}
        format={format}
        nameOf={nameOf}
        culpritKey={culpritKey}
        hovered={hovered}
        onHover={onHover}
      />
      <ul className="mt-2 divide-y divide-border/50" onPointerLeave={() => onHover(null)}>
        {rows.map((row) => {
          const { key } = row.workload;
          const expanded = open?.metric === metric && open.key === key;
          return (
            <WorkloadItem
              key={key}
              environmentId={environmentId}
              row={row}
              name={nameOf(row)}
              bot={botOf(row.workload.threadId)}
              metric={metric}
              format={format}
              culprit={culpritKey === key}
              highlighted={hovered === key || open?.key === key}
              expanded={expanded}
              onHover={() => onHover(key)}
              onToggle={() => onOpen(expanded ? null : { metric, key })}
            />
          );
        })}
        <li
          className={cn(
            "flex h-10 items-center gap-3 rounded-md px-2 text-sm text-muted-foreground transition-colors",
            hovered === OTHER_KEY && "bg-accent/50",
          )}
          onPointerEnter={() => onHover(OTHER_KEY)}
        >
          <span className="flex min-w-0 flex-1 items-center gap-2.5 pl-6">
            <LayersIcon aria-hidden className="size-4 shrink-0" />
            <span className="truncate">
              <T>Other apps</T>
            </span>
          </span>
          <span className="shrink-0 text-xs tabular-nums">{format(other)}</span>
        </li>
      </ul>
    </>
  );
}

const OTHER_KEY = "other";
const FREE_KEY = "free";
const AGENT_SHADE = "bg-foreground/70";
const APP_SHADE = "bg-foreground/35";
const OTHER_SHADE = "bg-foreground/20";

/** The whole computer as one bar: a segment for each row below it, and what is left. */
function UsageBand(props: {
  readonly rows: ReadonlyArray<WorkloadRow>;
  readonly machine: MachineUsage;
  readonly metric: UsageMetric;
  readonly format: (value: number) => string;
  readonly nameOf: (row: WorkloadRow) => string;
  readonly culpritKey: string | null;
  readonly hovered: string | null;
  readonly onHover: (key: string | null) => void;
}) {
  const { rows, machine, metric, format, nameOf, culpritKey, hovered, onHover } = props;
  const gt = useGT();
  const total = usageOf(machine.total, metric);
  const segments = [
    ...rows.map((row) => ({
      key: row.workload.key,
      name: nameOf(row),
      value: usageOf(row.workload, metric),
      className:
        culpritKey === row.workload.key
          ? "bg-warning"
          : row.workload.kind === "agent"
            ? AGENT_SHADE
            : APP_SHADE,
    })),
    {
      key: OTHER_KEY,
      name: gt`Other apps`,
      value: usageOf(machine.other, metric),
      className: OTHER_SHADE,
    },
  ].filter((segment) => segment.value / total >= 0.002);
  const used = segments.reduce((sum, segment) => sum + segment.value, 0);
  return (
    <div
      className="mt-2 flex h-3 gap-0.5 overflow-hidden rounded-sm bg-foreground/6"
      onPointerLeave={() => onHover(null)}
    >
      {segments.map((segment) => (
        <SharedTooltipTrigger
          key={segment.key}
          label={`${segment.name}, ${format(segment.value)}`}
          render={
            <span
              className={cn(
                "min-w-0.5 rounded-xs transition-opacity",
                segment.className,
                hovered !== null && hovered !== segment.key && "opacity-45",
              )}
              style={{ flexBasis: `${(segment.value / Math.max(total, used)) * 100}%` }}
              onPointerEnter={() => onHover(segment.key)}
            />
          }
        />
      ))}
      <SharedTooltipTrigger
        label={gt`Free, ${{ amount: format(Math.max(0, total - used)) }}`}
        render={<span className="flex-1" onPointerEnter={() => onHover(FREE_KEY)} />}
      />
    </div>
  );
}

/** What the shades of both bars mean. */
function BandKeys() {
  const gt = useGT();
  const keys = [
    { shade: AGENT_SHADE, name: gt`Agents` },
    { shade: APP_SHADE, name: "Up.computer" },
    { shade: OTHER_SHADE, name: gt`Other apps` },
  ];
  return (
    <ul className="flex gap-x-4 text-2xs whitespace-nowrap text-muted-foreground">
      {keys.map((key) => (
        <li key={key.name} className="flex items-center gap-1.5">
          <span aria-hidden className={cn("size-2 rounded-xs", key.shade)} />
          {key.name}
        </li>
      ))}
    </ul>
  );
}

type Bot = ReturnType<typeof useBots>["bots"][number];

function WorkloadIcon(props: { readonly row: WorkloadRow; readonly bot: Bot | undefined }) {
  const { row, bot } = props;
  if (bot !== undefined) {
    return <BotAvatar id={bot.agent.id} appearance={bot.appearance} state="idle" size={18} />;
  }
  if (row.workload.kind === "terminal") return <SquareTerminalIcon className="size-4" />;
  if (row.workload.kind === "app") return <AppWindowIcon className="size-4" />;
  if (row.provider === null) return <BotIcon className="size-4" />;
  return (
    <ProviderInstanceIcon
      driverKind={row.provider.driver}
      displayName={resolveProviderInstanceDisplayName(row.provider)}
      size="compact"
      iconClassName="size-4"
    />
  );
}

function WorkloadItem(props: {
  readonly environmentId: EnvironmentId;
  readonly row: WorkloadRow;
  readonly name: string;
  readonly bot: Bot | undefined;
  readonly metric: UsageMetric;
  readonly format: (value: number) => string;
  /** The computer is short of what this uses most: what helps stays in view. */
  readonly culprit: boolean;
  readonly highlighted: boolean;
  readonly expanded: boolean;
  readonly onHover: () => void;
  readonly onToggle: () => void;
}) {
  const { environmentId, row, name, bot, metric, format, culprit, highlighted, expanded } = props;
  const { workload, thread, sharedBy } = row;
  const gt = useGT();
  return (
    <li
      data-computer-workload={workload.key}
      className={cn(culprit && "rounded-md bg-warning-surface")}
      onPointerEnter={props.onHover}
    >
      <div
        className={cn(
          "group/workload relative flex h-10 items-center gap-3 rounded-md px-2 transition-colors",
          !culprit && highlighted && "bg-accent/50",
        )}
      >
        <button
          type="button"
          aria-expanded={expanded}
          className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 text-left text-sm outline-none before:absolute before:inset-0 before:rounded-md focus-visible:before:ring-2 focus-visible:before:ring-ring focus-visible:before:ring-inset"
          onClick={props.onToggle}
        >
          <ChevronRightIcon
            aria-hidden
            className={cn(
              "size-3.5 shrink-0 text-muted-foreground transition-transform",
              expanded && "rotate-90",
            )}
          />
          <span className="flex size-4 shrink-0 items-center justify-center text-muted-foreground">
            <WorkloadIcon row={row} bot={bot} />
          </span>
          <span className="flex min-w-0 items-baseline gap-2">
            <span dir={textDirection(name)} className="truncate">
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
        </button>
        {thread !== null && !culprit ? (
          <span className={SHOWN_WITH_ROW}>
            <WorkloadActions environmentId={environmentId} thread={thread} name={name} compact />
          </span>
        ) : null}
        <span
          className={cn(
            "shrink-0 text-xs tabular-nums",
            culprit && "font-medium text-warning-foreground",
            workload.kind === "app" && "text-muted-foreground",
          )}
        >
          {format(usageOf(workload, metric))}
        </span>
      </div>
      {thread !== null && culprit ? (
        <div className="pr-2 pb-2.5 pl-14.5">
          <WorkloadActions environmentId={environmentId} thread={thread} name={name} />
        </div>
      ) : null}
      {expanded ? (
        <WorkloadProcesses
          environmentId={environmentId}
          row={row}
          isBot={bot !== undefined}
          metric={metric}
          format={format}
        />
      ) : null}
    </li>
  );
}

function WorkloadActions(props: {
  readonly environmentId: EnvironmentId;
  readonly thread: EnvironmentThreadShell;
  readonly name: string;
  readonly compact?: boolean;
}) {
  const { environmentId, thread, name, compact = false } = props;
  const gt = useGT();
  const openThread = useOpenThread(environmentId);
  const forceStop = useForceStopThread(environmentId);
  const reportsBlockers = hostReportsMoveBlockers(useServerConfigs().get(environmentId));
  const canMoveHere = useAtomValue(canMoveThreadsAtom(environmentId));
  const stopping = forceStop.stoppingThreadId === thread.id;
  const canMove = canMoveHere && reportsBlockers && threadCanMoveNow(thread);
  const stop = async () => {
    const confirmed = await ensureLocalApi().dialogs.confirm(
      gt`Force stop the agent in ${{ name }}? Its current turn ends and everything it started is closed. The chat stays.`,
      { variant: "destructive" },
    );
    if (confirmed) await forceStop.forceStopThread(thread.id);
  };
  if (!compact) {
    return (
      <span className="flex flex-wrap items-center gap-1">
        {forceStop.canForceStop ? (
          <Button size="xs" variant="outline" disabled={stopping} onClick={() => void stop()}>
            {stopping ? <T>Force stopping...</T> : <T>Force stop</T>}
          </Button>
        ) : null}
        <Button size="xs" variant="ghost" onClick={() => openThread(thread.id)}>
          <T>Open chat</T>
        </Button>
        {canMove ? (
          <Button
            size="xs"
            variant="ghost"
            onClick={() => openThreadHandoffDialog(scopeThreadRef(environmentId, thread.id))}
          >
            <T>Move</T>
          </Button>
        ) : null}
      </span>
    );
  }
  return (
    <span className="relative flex items-center">
      {forceStop.canForceStop ? (
        <SharedTooltipTrigger
          label={gt`Force stop`}
          render={
            <Button
              size="icon-xs"
              variant="ghost-muted"
              aria-label={gt`Force stop ${{ name }}`}
              disabled={stopping}
              onClick={() => void stop()}
            >
              <OctagonXIcon />
            </Button>
          }
        />
      ) : null}
      <SharedTooltipTrigger
        label={gt`Open chat`}
        render={
          <Button
            size="icon-xs"
            variant="ghost-muted"
            aria-label={gt`Open ${{ name }}`}
            onClick={() => openThread(thread.id)}
          >
            <ArrowUpRightIcon />
          </Button>
        }
      />
    </span>
  );
}

function useQuitProcess(environmentId: EnvironmentId) {
  const gt = useGT();
  const m = useMessages();
  const signalProcess = useAtomCommand(serverEnvironment.signalProcess, { reportFailure: false });
  const [quitting, setQuitting] = useState<ReadonlySet<string>>(() => new Set());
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
    setQuitting((current) => new Set(current).add(key));
    const result = await signalProcess({ environmentId, input: { ...process.identity, signal } });
    if (result._tag === "Failure") {
      setQuitting((current) => new Set([...current].filter((entry) => entry !== key)));
      if (isAtomCommandInterrupted(result)) return;
      failed(thrownErrorMessage(squashAtomCommandFailure(result), m) ?? undefined);
    } else if (!result.value.signaled) {
      setQuitting((current) => new Set([...current].filter((entry) => entry !== key)));
      failed(Option.getOrUndefined(result.value.message));
    }
  };
  return { quitting, quit };
}

/** What a row is made of: the chats that share it and the processes it started. */
function WorkloadProcesses(props: {
  readonly environmentId: EnvironmentId;
  readonly row: WorkloadRow;
  readonly isBot: boolean;
  readonly metric: UsageMetric;
  readonly format: (value: number) => string;
}) {
  const { environmentId, row, isBot, metric, format } = props;
  const { workload, thread, sharedBy, provider, projectTitle } = row;
  const gt = useGT();
  const m = useMessages();
  const openThread = useOpenThread(environmentId);
  const canSignal = useEnvironmentScope(environmentId, AuthEnvironmentMaintainScope);
  const { quitting, quit } = useQuitProcess(environmentId);
  const [showAll, setShowAll] = useState(false);
  // Kept as it was when opened, so no process moves away from under the pointer.
  const [order] = useState(() => sortProcesses(workload.processes, metric).map(processIdentityKey));
  const ordered = keepOrder(workload.processes, order, processIdentityKey);
  const processes = showAll ? ordered : ordered.slice(0, SHOWN_PROCESSES);
  const hidden = ordered.length - processes.length;
  const root = workload.processes[0];
  const facts = [
    isBot ? gt`Bot` : thread?.sidebarHidden === true ? gt`Task agent` : null,
    isBot ? null : projectTitle,
    provider !== null && workload.threadId !== null
      ? resolveProviderInstanceDisplayName(provider)
      : null,
    gt`${plural(
      { count: workload.processes.length },
      {
        one: part`${{ count: workload.processes.length }} process`,
        other: part`${{ count: workload.processes.length }} processes`,
      },
    )}`,
    root === undefined ? null : gt`running for ${{ time: formatDuration(root.runTimeMs, m) }}`,
  ].filter((fact) => fact !== null);
  return (
    <div className="pt-1 pr-2 pb-3 pl-14.5 text-xs">
      <p className="text-muted-foreground">{facts.join(" · ")}</p>
      {sharedBy.length > 0 ? (
        <p className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1">
          {sharedBy.map((thread) => (
            <InlineButton key={thread.id} onClick={() => openThread(thread.id)}>
              {thread.title}
            </InlineButton>
          ))}
        </p>
      ) : null}
      <ul className="mt-1.5">
        {processes.map((process) => {
          const key = processIdentityKey(process);
          const isQuitting = quitting.has(key);
          return (
            <li key={key} className="group/process flex h-7 items-center gap-3">
              <span className="flex min-w-0 flex-1 items-baseline gap-2">
                <span className="shrink-0">{process.name}</span>
                <span className="truncate font-mono text-2xs text-muted-foreground">
                  {process.command}
                </span>
              </span>
              <span
                className={cn(
                  "whitespace-nowrap",
                  !isQuitting &&
                    "sr-only group-focus-within/process:not-sr-only group-hover/process:not-sr-only",
                )}
              >
                {!canSignal || workload.kind === "app" ? null : isQuitting ? (
                  <span className="text-muted-foreground">
                    <T>Quitting...</T>
                  </span>
                ) : (
                  <span className="flex gap-2.5">
                    <InlineButton tone="muted" onClick={() => void quit(process, "SIGINT")}>
                      <T>Quit</T>
                    </InlineButton>
                    <InlineButton tone="muted" onClick={() => void quit(process, "SIGKILL")}>
                      <T>Force quit</T>
                    </InlineButton>
                  </span>
                )}
              </span>
              <span className="shrink-0 text-muted-foreground tabular-nums">
                {format(metric === "memory" ? process.residentBytes : process.cpuPercent / 100)}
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
    </div>
  );
}

/** The chats at work when their usage is unknown: the computer is away or does not measure it. */
function ThreadsWithoutUsage(props: {
  readonly environmentId: EnvironmentId;
  readonly away?: boolean;
}) {
  const threads = useWorkingThreads(props.environmentId);
  return (
    <>
      {props.away ? null : (
        <p className="mt-0.5 text-xs text-muted-foreground">
          <T>This computer does not report what each agent uses.</T>
        </p>
      )}
      <ul className="mt-2 divide-y divide-border/50">
        {threads.map((thread) => (
          <li key={thread.id}>
            <Link
              to="/$environmentId/$threadId"
              params={buildThreadRouteParams(scopeThreadRef(thread.environmentId, thread.id))}
              className="flex h-10 items-center rounded-md px-2 text-sm outline-none hover:bg-accent/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
            >
              <span dir={textDirection(thread.title)} className="truncate">
                {thread.title}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}

/** What was at work when the computer was last connected; the agents may still be running. */
export function LastSeenWorkloads(props: { readonly environmentId: EnvironmentId }) {
  const threads = useWorkingThreads(props.environmentId);
  if (threads.length === 0) return null;
  return (
    <section>
      <h2 className="flex h-7 items-center text-sm font-medium">
        <T>Running when it last connected</T>
      </h2>
      <ThreadsWithoutUsage environmentId={props.environmentId} away />
    </section>
  );
}

function UsageListPlaceholder(props: { readonly metric: UsageMetric }) {
  return (
    <>
      <UsageListHeading metric={props.metric} />
      <div aria-hidden>
        <Skeleton className="mt-2 h-3" />
        <div className="mt-6 flex flex-col gap-6 px-2">
          <Skeleton className="h-4 w-3/5" />
          <Skeleton className="h-4 w-2/5" />
          <Skeleton className="h-4 w-1/2" />
        </div>
      </div>
    </>
  );
}

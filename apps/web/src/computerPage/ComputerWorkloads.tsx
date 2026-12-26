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
import { resolveThreadListStatus } from "@t3tools/client-runtime/state/thread-status";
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
import { useState, type ReactNode } from "react";

import { ProviderInstanceIcon } from "../components/chat/ProviderInstanceIcon";
import { useForceStopThread } from "../components/chat/useForceStopThread";
import { processIdentityKey } from "../components/settings/ResourceTelemetryDiagnostics.logic";
import { Button, InlineButton } from "../components/ui/button";
import { SharedTooltipTrigger } from "../components/ui/shared-tooltip";
import { Skeleton } from "../components/ui/skeleton";
import { Toggle, ToggleGroup } from "../components/ui/toggle-group";
import { toastManager } from "../components/ui/toast";
import { formatBytes } from "../lib/formatBytes";
import { cn } from "../lib/utils";
import { ensureLocalApi } from "../localApi";
import {
  THREAD_STATUS_LABELS,
  type ThreadStatusLabelKind,
} from "../sidebarThreadRow/ThreadStatusLabel";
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
  sortWorkloads,
  usageOf,
  type MachineUsage,
  type Usage,
  type UsageMetric,
} from "./computerPage.logic";
import { formatCpuShare } from "./ComputerVitals";
import { useWorkingThreads, type ComputerActivity, type WorkloadRow } from "./useComputerActivity";

const SHOWN_PROCESSES = 6;
/** The columns every row and the header share: name, status, CPU, memory. */
const ROW_GRID =
  "grid grid-cols-[minmax(0,1fr)_auto_4.5rem] items-center gap-x-3 @xl:grid-cols-[minmax(0,1fr)_auto_4rem_5rem]";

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

/**
 * What runs on the computer and how much of it each part uses: one band for the whole
 * computer, then a row for every part of the band. Clicking a row shows its processes.
 */
export function ComputerWorkloads(props: {
  readonly environmentId: EnvironmentId;
  readonly activity: ComputerActivity;
  readonly summary: string | null;
}) {
  const { environmentId, activity, summary } = props;
  const { host, pressure, telemetry, measured } = activity;
  const gt = useGT();
  const nameOf = useWorkloadName();
  const botOf = useBotByThread(environmentId);
  const strained =
    pressure !== null &&
    (pressure.memory === "severe" || pressure.cpu === "severe" || pressure.macOSMemory != null);
  const pressing: UsageMetric = strained ? hostPressureRanking(pressure) : "memory";
  // Until the person picks one, the list shows what the computer is short of.
  const [picked, setPicked] = useState<UsageMetric | null>(null);
  const metric = picked ?? pressing;
  const [hovered, setHovered] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  // Readings change every second: rows trade places only while nobody points at or reads one.
  const [order, setOrder] = useState<ReadonlyArray<string> | null>(null);
  const sorted = sortWorkloads(activity.rows, metric);
  const held = order !== null && (hovered !== null || expanded !== null);
  const rows = held ? keepOrder(sorted, order) : sorted;
  const keys = sorted.map((row) => row.workload.key);
  if (!held && (order === null || order.join("\n") !== keys.join("\n"))) setOrder(keys);
  const machine =
    host === null
      ? null
      : machineUsage(
          host,
          rows.map((row) => row.workload),
        );
  const culprits = new Set(
    strained
      ? pressure.heaviestAgents
          .slice(0, 1)
          .map(
            (agent) =>
              (
                rows.find((row) => row.workload.key === `thread:${agent.threadId}`) ??
                rows.find(
                  (row) => row.workload.agent === agent.agent && row.workload.threadId === null,
                )
              )?.workload.key,
          )
      : [],
  );
  return (
    <section aria-labelledby="computer-running-heading">
      <div className="flex h-7 items-center gap-2">
        <h2 id="computer-running-heading" className="text-sm font-medium">
          <T>Running now</T>
        </h2>
        {summary !== null ? (
          <span className="min-w-0 truncate text-xs text-muted-foreground">{summary}</span>
        ) : null}
        {measured ? (
          <ToggleGroup
            aria-label={gt`Sort and compare by`}
            className="ml-auto"
            value={[metric]}
            onValueChange={(next) => {
              if (next[0] !== "memory" && next[0] !== "cpu") return;
              setPicked(next[0]);
              setOrder(null);
            }}
          >
            <Toggle value="cpu">{gt({ context: "machine load row label" })`CPU`}</Toggle>
            <Toggle value="memory">{gt({ context: "machine load row label" })`Memory`}</Toggle>
          </ToggleGroup>
        ) : null}
      </div>
      {!measured ? (
        <ThreadsWithoutUsage environmentId={environmentId} />
      ) : machine === null || telemetry === null ? (
        <WorkloadsPlaceholder />
      ) : (
        <>
          <UsageBand
            rows={rows}
            machine={machine}
            metric={metric}
            nameOf={nameOf}
            culprits={culprits}
            hovered={hovered}
            onHover={setHovered}
          />
          <ul className="mt-2 divide-y divide-border/50" onPointerLeave={() => setHovered(null)}>
            {rows.map((row) => (
              <WorkloadItem
                key={row.workload.key}
                environmentId={environmentId}
                row={row}
                name={nameOf(row)}
                bot={botOf(row.workload.threadId)}
                metric={metric}
                cores={machine.total.cpuCores}
                culprit={culprits.has(row.workload.key)}
                highlighted={hovered === row.workload.key}
                expanded={expanded === row.workload.key}
                onHover={() => setHovered(row.workload.key)}
                onToggle={() =>
                  setExpanded(expanded === row.workload.key ? null : row.workload.key)
                }
              />
            ))}
            <li
              className={cn(
                ROW_GRID,
                "h-10 rounded-md px-2 text-sm transition-colors",
                hovered === OTHER_KEY && "bg-accent/50",
              )}
              onPointerEnter={() => setHovered(OTHER_KEY)}
            >
              <span className="flex min-w-0 items-center gap-2.5 pl-6 text-muted-foreground">
                <LayersIcon aria-hidden className="size-4 shrink-0" />
                <span className="truncate">
                  <T>Other apps</T>
                </span>
              </span>
              <span />
              <UsageCells
                usage={machine.other}
                cores={machine.total.cpuCores}
                metric={metric}
                quiet
              />
            </li>
          </ul>
        </>
      )}
    </section>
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
  readonly nameOf: (row: WorkloadRow) => string;
  readonly culprits: ReadonlySet<string | undefined>;
  readonly hovered: string | null;
  readonly onHover: (key: string | null) => void;
}) {
  const { rows, machine, metric, nameOf, culprits, hovered, onHover } = props;
  const gt = useGT();
  const total = usageOf(machine.total, metric);
  const format = (value: number) =>
    metric === "memory" ? formatBytes(value) : formatCpuShare(value, total);
  const segments = [
    ...rows.map((row) => ({
      key: row.workload.key,
      name: nameOf(row),
      value: usageOf(row.workload, metric),
      className: culprits.has(row.workload.key)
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
  const free = Math.max(0, total - used);
  const sum = (kinds: ReadonlyArray<string>) =>
    rows
      .filter((row) => kinds.includes(row.workload.kind))
      .reduce((amount, row) => amount + usageOf(row.workload, metric), 0);
  return (
    <div className="mt-3" onPointerLeave={() => onHover(null)}>
      <div className="flex h-3 gap-0.5 overflow-hidden rounded-sm bg-foreground/6">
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
          label={gt`Free, ${{ amount: format(free) }}`}
          render={<span className="flex-1" onPointerEnter={() => onHover(FREE_KEY)} />}
        />
      </div>
      <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-2xs text-muted-foreground tabular-nums">
        <BandKey shade={AGENT_SHADE} name={gt`Agents`} amount={format(sum(["agent"]))} />
        <BandKey shade={APP_SHADE} name="Up.computer" amount={format(sum(["app", "terminal"]))} />
        <BandKey
          shade={OTHER_SHADE}
          name={gt`Other apps`}
          amount={format(usageOf(machine.other, metric))}
        />
        <span className="ml-auto">
          {metric === "memory"
            ? gt`${{ amount: format(free) }} free`
            : gt`${{ amount: format(free) }} idle`}
        </span>
      </p>
    </div>
  );
}

function BandKey(props: {
  readonly shade: string;
  readonly name: string;
  readonly amount: string;
}) {
  return (
    <span className="flex items-center gap-1.5">
      <span aria-hidden className={cn("size-2 rounded-xs", props.shade)} />
      {`${props.name} ${props.amount}`}
    </span>
  );
}

function UsageCells(props: {
  readonly usage: Usage;
  readonly cores: number;
  readonly metric: UsageMetric;
  readonly quiet?: boolean;
  readonly culprit?: boolean;
}) {
  const { usage, cores, metric, quiet = false, culprit = false } = props;
  const gt = useGT();
  const tone = (own: UsageMetric) =>
    own !== metric
      ? "text-muted-foreground max-@xl:hidden"
      : culprit
        ? "font-medium text-warning-foreground"
        : quiet
          ? "text-muted-foreground"
          : "text-foreground";
  return (
    <>
      <span className={cn("text-end text-xs whitespace-nowrap tabular-nums", tone("cpu"))}>
        <span className="sr-only">{gt({ context: "machine load row label" })`CPU`} </span>
        {formatCpuShare(usage.cpuCores, cores)}
      </span>
      <span className={cn("text-end text-xs whitespace-nowrap tabular-nums", tone("memory"))}>
        <span className="sr-only">{gt({ context: "machine load row label" })`Memory`} </span>
        {formatBytes(usage.memoryBytes)}
      </span>
    </>
  );
}

/** Working, waiting and failed read as in the sidebar; a finished chat still holding memory is idle. */
function WorkloadStatus(props: { readonly thread: EnvironmentThreadShell }) {
  const m = useMessages();
  const status = resolveThreadListStatus(props.thread);
  const entry =
    status in THREAD_STATUS_LABELS ? THREAD_STATUS_LABELS[status as ThreadStatusLabelKind] : null;
  return (
    <span className={cn("text-xs whitespace-nowrap", entry?.className ?? "text-muted-foreground")}>
      {entry === null ? <T>Idle</T> : m(entry.label)}
    </span>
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
  readonly cores: number;
  /** The computer is short of what this uses most: its actions stay in view. */
  readonly culprit: boolean;
  readonly highlighted: boolean;
  readonly expanded: boolean;
  readonly onHover: () => void;
  readonly onToggle: () => void;
}) {
  const { environmentId, row, name, bot, metric, cores, culprit, highlighted, expanded } = props;
  const { workload, thread, projectTitle, sharedBy } = row;
  const gt = useGT();
  const context =
    bot !== undefined
      ? gt`Bot`
      : thread?.sidebarHidden === true
        ? [gt`Task agent`, projectTitle].filter((text) => text !== null).join(" · ")
        : sharedBy.length > 0
          ? gt`${plural(
              { count: sharedBy.length },
              {
                one: part`Used by ${{ count: sharedBy.length }} chat`,
                other: part`Shared by ${{ count: sharedBy.length }} chats`,
              },
            )}`
          : projectTitle;
  return (
    <li
      data-computer-workload={workload.key}
      className={cn(culprit && "rounded-md bg-warning-surface")}
      onPointerEnter={props.onHover}
    >
      <div
        className={cn(
          ROW_GRID,
          "group/workload relative h-10 rounded-md px-2 transition-colors",
          !culprit && (highlighted || expanded) && "bg-accent/50",
        )}
      >
        <button
          type="button"
          aria-expanded={expanded}
          className="flex min-w-0 cursor-pointer items-center gap-2.5 text-left text-sm outline-none before:absolute before:inset-0 before:rounded-md focus-visible:before:ring-2 focus-visible:before:ring-ring focus-visible:before:ring-inset"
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
            {context !== null ? (
              <span
                className={cn(
                  "max-w-44 shrink-[4] truncate text-xs text-muted-foreground",
                  thread !== null && "hidden @2xl:inline",
                )}
              >
                {context}
              </span>
            ) : null}
          </span>
        </button>
        {thread === null ? (
          <span />
        ) : (
          <span className="relative flex min-w-13 items-center justify-end gap-2">
            <WorkloadActions
              environmentId={environmentId}
              thread={thread}
              culprit={culprit}
              name={name}
            />
            <span
              className={cn(
                "flex transition-opacity",
                !culprit &&
                  "group-hover/workload:opacity-0 group-has-[:focus-visible]/workload:opacity-0",
              )}
            >
              <WorkloadStatus thread={thread} />
            </span>
          </span>
        )}
        <UsageCells
          usage={workload}
          cores={cores}
          metric={metric}
          culprit={culprit}
          quiet={workload.kind === "app"}
        />
      </div>
      {expanded ? (
        <WorkloadProcesses environmentId={environmentId} row={row} metric={metric} cores={cores} />
      ) : null}
    </li>
  );
}

function WorkloadActions(props: {
  readonly environmentId: EnvironmentId;
  readonly thread: EnvironmentThreadShell;
  readonly culprit: boolean;
  readonly name: string;
}) {
  const { environmentId, thread, culprit, name } = props;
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
  const openChat = (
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
  );
  if (culprit) {
    return (
      <span className="relative flex items-center gap-1">
        {canMove ? (
          <Button
            size="xs"
            variant="ghost"
            onClick={() => openThreadHandoffDialog(scopeThreadRef(environmentId, thread.id))}
          >
            <T>Move</T>
          </Button>
        ) : null}
        {openChat}
        {forceStop.canForceStop ? (
          <Button size="xs" variant="outline" disabled={stopping} onClick={() => void stop()}>
            {stopping ? <T>Force stopping...</T> : <T>Force stop</T>}
          </Button>
        ) : null}
      </span>
    );
  }
  return (
    <span className="absolute inset-y-0 right-0 flex items-center opacity-0 transition-opacity group-hover/workload:opacity-100 group-has-[:focus-visible]/workload:opacity-100">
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
      {openChat}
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
  readonly metric: UsageMetric;
  readonly cores: number;
}) {
  const { environmentId, row, metric, cores } = props;
  const { workload, sharedBy, provider } = row;
  const gt = useGT();
  const m = useMessages();
  const openThread = useOpenThread(environmentId);
  const canSignal = useEnvironmentScope(environmentId, AuthEnvironmentMaintainScope);
  const { quitting, quit } = useQuitProcess(environmentId);
  const [showAll, setShowAll] = useState(false);
  const processes = showAll ? workload.processes : workload.processes.slice(0, SHOWN_PROCESSES);
  const hidden = workload.processes.length - processes.length;
  const root = workload.processes[0];
  const facts = [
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
            <li
              key={key}
              className="group/process grid h-7 grid-cols-[minmax(0,1fr)_auto_4.5rem] items-center gap-x-3 @xl:grid-cols-[minmax(0,1fr)_auto_4rem_5rem]"
            >
              <span className="flex min-w-0 items-baseline gap-2">
                <span className="shrink-0">{process.name}</span>
                <span className="truncate font-mono text-2xs text-muted-foreground">
                  {process.command}
                </span>
              </span>
              <span
                className={cn(
                  "flex gap-2.5",
                  !isQuitting &&
                    "opacity-0 group-focus-within/process:opacity-100 group-hover/process:opacity-100",
                )}
              >
                {!canSignal || workload.kind === "app" ? null : isQuitting ? (
                  <span className="text-muted-foreground">
                    <T>Quitting...</T>
                  </span>
                ) : (
                  <>
                    <InlineButton tone="muted" onClick={() => void quit(process, "SIGINT")}>
                      <T>Quit</T>
                    </InlineButton>
                    <InlineButton tone="muted" onClick={() => void quit(process, "SIGKILL")}>
                      <T>Force quit</T>
                    </InlineButton>
                  </>
                )}
              </span>
              <UsageCells
                usage={{ memoryBytes: process.residentBytes, cpuCores: process.cpuPercent / 100 }}
                cores={cores}
                metric={metric}
                quiet
              />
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
              className="flex h-10 items-center justify-between gap-3 rounded-md px-2 text-sm outline-none hover:bg-accent/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
            >
              <span dir={textDirection(thread.title)} className="truncate">
                {thread.title}
              </span>
              {props.away ? null : <WorkloadStatus thread={thread} />}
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

function WorkloadsPlaceholder(): ReactNode {
  return (
    <div aria-hidden className="mt-3">
      <Skeleton className="h-3" />
      <div className="mt-8 flex flex-col gap-5 px-2">
        <Skeleton className="h-4 w-2/5" />
        <Skeleton className="h-4 w-1/3" />
        <Skeleton className="h-4 w-1/2" />
      </div>
    </div>
  );
}

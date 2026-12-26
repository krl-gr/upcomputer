import { summarizeHostStorage, percentOf } from "@t3tools/client-runtime/host-storage";
import type {
  HostPressure,
  HostPressureLevel,
  HostResourcesSnapshot,
} from "@t3tools/contracts/resourceTelemetry";
import { T, plural, part, useGT } from "gt-react";
import { useState, type ReactNode } from "react";

import { Skeleton } from "../components/ui/skeleton";
import { formatBytes, formatFixed } from "../lib/formatBytes";
import { cn } from "../lib/utils";
import { historyPoints, type HistoryPoint, type UsageMetric } from "./computerPage.logic";
import type { ComputerActivity } from "./useComputerActivity";

const MAX_DISKS = 3;
/** The room under each number: a chart, or two disks. */
const CHART_HEIGHT = 52;

/** One colour for the whole page: only what stalls work now is tinted, the rest is a word. */
const LEVEL_TEXT: Record<HostPressureLevel, string> = {
  none: "text-foreground/70",
  elevated: "text-foreground/70",
  severe: "text-warning-foreground",
};

/** A part of the whole computer's processor, so every row adds up to the CPU reading. */
export function formatCpuShare(cores: number, totalCores: number): string {
  const percent = totalCores > 0 ? (cores / totalCores) * 100 : 0;
  if (percent > 0.05 && percent < 1) return "<1%";
  return `${formatFixed(percent, 0)}%`;
}

/** How loaded the computer is as a whole: processor, memory and disk. */
export function ComputerVitals(props: { readonly activity: ComputerActivity }) {
  const { host, hostFailed, pressure, telemetry, history, measured } = props.activity;
  const gt = useGT();
  const total =
    host === null ? null : { memoryBytes: host.totalMemoryBytes, cpuCores: host.cpuCount };
  const usedMemory = host === null ? 0 : host.totalMemoryBytes - host.availableMemoryBytes;
  const chart = (metric: UsageMetric, level: HostPressureLevel) =>
    total === null ? (
      <div className="mt-2.5" style={{ height: CHART_HEIGHT + 22 }} />
    ) : !measured ? null : (
      <UsageChart
        points={historyPoints(history, total, metric)}
        metric={metric}
        cores={total.cpuCores}
        level={level}
        label={
          metric === "memory"
            ? gt`Memory used by Up.computer and its agents over the last 15 minutes`
            : gt`CPU used by Up.computer and its agents over the last 15 minutes`
        }
      />
    );
  const cpu = pressure?.cpu ?? "none";
  const memory = pressure?.memory ?? "none";
  if (hostFailed) {
    return (
      <p className="text-xs text-muted-foreground">
        <T>This computer did not report its CPU, memory and disk.</T>
      </p>
    );
  }
  return (
    <section
      aria-label={gt`Load`}
      className="grid divide-y divide-border/60 rounded-xl border border-border/60 bg-card/40 shadow-xs/5 @lg:grid-cols-3 @lg:divide-x @lg:divide-y-0"
    >
      <Vital
        title={gt({ context: "machine load row label" })`CPU`}
        level={cpu}
        levelLabel={cpu === "severe" ? gt`Overloaded` : gt`Busy`}
        value={
          host === null || host.cpuUtilization === null
            ? null
            : `${percentOf(host.cpuUtilization)}%`
        }
        detail={
          host === null
            ? null
            : gt`of ${plural(
                { count: host.cpuCount },
                {
                  one: part`${{ count: host.cpuCount }} core`,
                  other: part`${{ count: host.cpuCount }} cores`,
                },
              )}`
        }
      >
        {chart("cpu", cpu)}
      </Vital>
      <Vital
        title={gt({ context: "machine load row label" })`Memory`}
        level={memory}
        levelLabel={memory === "severe" ? gt`Almost full` : gt`Getting full`}
        value={host === null ? null : formatBytes(usedMemory)}
        detail={host === null ? null : gt`of ${{ total: formatBytes(host.totalMemoryBytes) }}`}
      >
        {chart("memory", memory)}
      </Vital>
      <DiskVital
        host={host}
        pressure={pressure}
        measured={measured}
        rates={
          telemetry === null
            ? null
            : {
                read: telemetry.groups.allT3.ioReadBytesPerSecond,
                write: telemetry.groups.allT3.ioWriteBytesPerSecond,
              }
        }
      />
    </section>
  );
}

function Vital(props: {
  readonly title: string;
  readonly level: HostPressureLevel;
  readonly levelLabel: string;
  /** Null while the first reading is on its way. */
  readonly value: string | null;
  readonly detail: string | null;
  readonly children: ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-col px-3 pt-3.5 pb-3 @2xl:px-4">
      <div className="flex items-center justify-between gap-2 text-xs">
        <h2 className="text-muted-foreground">{props.title}</h2>
        {props.level === "none" ? null : (
          <span className={LEVEL_TEXT[props.level]}>{props.levelLabel}</span>
        )}
      </div>
      <p className="mt-1 flex min-h-8 min-w-0 items-baseline gap-x-1.5 whitespace-nowrap tabular-nums @lg:flex-col @2xl:flex-row">
        {props.value === null ? (
          <Skeleton className="h-6 w-24 self-center" />
        ) : (
          <>
            <span className="text-2xl font-medium tracking-tight">{props.value}</span>
            <span className="truncate text-xs text-muted-foreground">{props.detail}</span>
          </>
        )}
      </p>
      {props.children}
    </div>
  );
}

/**
 * The part Up.computer and its agents use, on the whole computer's scale, so a low line means
 * they barely use it.
 * Hovering reads one moment.
 */
function UsageChart(props: {
  readonly points: ReadonlyArray<HistoryPoint>;
  readonly metric: UsageMetric;
  readonly cores: number;
  readonly level: HostPressureLevel;
  readonly label: string;
}) {
  const { points, metric, cores, level, label } = props;
  const gt = useGT();
  const [hovered, setHovered] = useState<number | null>(null);
  const last = points.length - 1;
  const point = hovered === null ? undefined : points[Math.min(hovered, last)];
  const x = (index: number) => (last <= 0 ? 0 : (index / last) * 100);
  const y = (share: number) => CHART_HEIGHT - 1 - share * (CHART_HEIGHT - 2);
  const line = points.map((entry, index) => `${x(index)},${y(entry.share)}`).join(" L");
  const minutesAgo = point === undefined ? 0 : Math.round((points[last]!.at - point.at) / 60_000);
  const amount =
    point === undefined
      ? null
      : metric === "memory"
        ? formatBytes(point.value)
        : formatCpuShare(point.value, cores);
  return (
    <div className="mt-auto pt-2.5">
      <div
        role="img"
        aria-label={label}
        className="relative border-b border-border"
        style={{ height: CHART_HEIGHT }}
        onPointerMove={(event) => {
          if (last < 1) return;
          const box = event.currentTarget.getBoundingClientRect();
          setHovered(Math.round(((event.clientX - box.left) / box.width) * last));
        }}
        onPointerLeave={() => setHovered(null)}
      >
        {last >= 1 ? (
          <svg
            aria-hidden
            viewBox={`0 0 100 ${CHART_HEIGHT}`}
            preserveAspectRatio="none"
            className={cn("absolute inset-0 size-full", LEVEL_TEXT[level])}
          >
            <path
              d={`M0,${CHART_HEIGHT} L${line} L100,${CHART_HEIGHT} Z`}
              className="fill-current opacity-12"
            />
            <path
              d={`M${line}`}
              className="stroke-current"
              fill="none"
              strokeWidth={1.5}
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
        ) : null}
        {point !== undefined ? (
          <span
            aria-hidden
            className="absolute inset-y-0 w-px bg-foreground/40"
            style={{ left: `${x(Math.min(hovered!, last))}%` }}
          />
        ) : null}
      </div>
      <p className="mt-1.5 flex justify-between gap-2 text-2xs text-muted-foreground tabular-nums">
        {point === undefined ? (
          <>
            <span className="truncate">
              <T>Agents and Up.computer</T>
            </span>
            <span className="shrink-0 @lg:hidden @2xl:inline">
              <T>Last 15 min</T>
            </span>
          </>
        ) : (
          <>
            <span className="truncate text-foreground">{amount}</span>
            <span className="shrink-0">
              {minutesAgo === 0 ? gt`Now` : gt`${{ minutes: minutesAgo }} min ago`}
            </span>
          </>
        )}
      </p>
    </div>
  );
}

function DiskVital(props: {
  readonly host: HostResourcesSnapshot | null;
  readonly pressure: HostPressure | null;
  readonly measured: boolean;
  readonly rates: { readonly read: number; readonly write: number } | null;
}) {
  const { host, pressure, measured, rates } = props;
  const gt = useGT();
  const storage = host === null ? null : summarizeHostStorage(host);
  const disk = pressure?.disk ?? "none";
  const io = pressure?.io ?? "none";
  const level = disk === "none" ? io : disk;
  // Free space is measured on the fullest volume Up.computer writes to when that is the problem.
  const freeBytes =
    storage === null
      ? null
      : disk !== "none" && pressure?.diskFreeBytes != null
        ? Math.min(storage.primary.freeBytes, pressure.diskFreeBytes)
        : storage.primary.freeBytes;
  const disks = storage?.disks.slice(0, MAX_DISKS) ?? [];
  return (
    <Vital
      title={gt({ context: "machine load row label" })`Disk`}
      level={level}
      levelLabel={
        disk === "severe"
          ? gt`Almost full`
          : disk === "elevated"
            ? gt`Getting full`
            : gt`Slow to respond`
      }
      value={freeBytes === null ? null : formatBytes(freeBytes)}
      detail={
        storage === null ? null : gt`free of ${{ total: formatBytes(storage.primary.totalBytes) }}`
      }
    >
      {storage === null ? null : (
        <>
          <ul
            className="mt-auto flex flex-col justify-end gap-1.5 pt-2.5"
            style={{ minHeight: CHART_HEIGHT }}
          >
            {(disks.length > 0
              ? disks
              : [{ ...storage.primary, mount: "", displayName: gt`Storage`, isT3Storage: true }]
            ).map((entry) => (
              <li key={entry.mount} className="text-2xs text-muted-foreground">
                <span className="flex justify-between gap-2">
                  <span className="truncate">
                    {entry.displayName === "/" ? <T>System disk</T> : entry.displayName}
                  </span>
                  <span className="shrink-0 tabular-nums">
                    {gt`${{ percent: entry.usedPercent }}% used`}
                  </span>
                </span>
                <span className="mt-1 block h-1 overflow-hidden rounded-full bg-foreground/10">
                  <span
                    className={cn(
                      "block h-full rounded-full",
                      disk === "severe" && entry.isT3Storage ? "bg-warning" : "bg-foreground/55",
                    )}
                    style={{ width: `${entry.usedPercent}%` }}
                  />
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-1.5 min-h-4 truncate text-2xs text-muted-foreground tabular-nums @lg:hidden @2xl:block">
            {rates === null || !measured
              ? null
              : gt`Agents read ${{ read: formatBytes(rates.read) }}/s, write ${{ write: formatBytes(rates.write) }}/s`}
          </p>
        </>
      )}
    </Vital>
  );
}

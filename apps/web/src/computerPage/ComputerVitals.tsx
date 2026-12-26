import { summarizeHostStorage } from "@t3tools/client-runtime/host-storage";
import type { HostPowerSnapshot } from "@t3tools/contracts/background";
import type { HostPressure, HostResourcesSnapshot } from "@t3tools/contracts/resourceTelemetry";
import { T, plural, part, useGT } from "gt-react";
import {
  ActivityIcon,
  CpuIcon,
  GaugeIcon,
  HardDriveIcon,
  MemoryStickIcon,
  PlugIcon,
  ThermometerIcon,
  UnplugIcon,
} from "lucide-react";
import { useState, type ReactNode } from "react";

import { Skeleton } from "../components/ui/skeleton";
import { formatBytes, formatFixed } from "../lib/formatBytes";
import { cn } from "../lib/utils";
import { ComputerCard } from "./ComputerCard";
import { formatCpuShare, formatShare, formatTotalBytes, splitBytes } from "./computerFormat";
import {
  heatOf,
  historyPoints,
  LOAD_SCALE,
  loadColor,
  shareOf,
  usageSum,
  warnsAbout,
  type Heat,
  type HistoryPoint,
} from "./computerPage.logic";
import type { ComputerActivity } from "./useComputerActivity";
import { usePowerText } from "./usePowerText";

const WINDOW_MS = 15 * 60_000;

/** How loaded the computer is as a whole: processor, memory, the last minutes, disk and heat. */
export function ComputerVitals(props: { readonly activity: ComputerActivity }) {
  const { host, pressure, telemetry, history, measured, rows } = props.activity;
  const gt = useGT();
  const agents = measured
    ? usageSum(rows.map((row) => row.workload).filter((workload) => workload.kind === "agent"))
    : null;
  const power = telemetry?.power ?? null;
  const heat = heatOf(power);
  const showsSpeed = heat === null && measured;
  return (
    <>
      <CpuCard host={host} pressure={pressure} agentCores={agents?.cpuCores ?? null} />
      <MemoryCard host={host} pressure={pressure} agentBytes={agents?.memoryBytes ?? null} />
      {measured ? (
        <HistoryCard
          points={
            host === null
              ? []
              : historyPoints(history, {
                  memoryBytes: host.totalMemoryBytes,
                  cpuCores: host.cpuCount,
                })
          }
          label={gt`CPU and memory used by chats and Up.computer over the last 15 minutes`}
        />
      ) : null}
      <DiskCard host={host} pressure={pressure} alone={heat === null && !showsSpeed} />
      {heat !== null && power !== null ? (
        <HeatCard heat={heat} power={power} />
      ) : showsSpeed ? (
        <DiskSpeedCard
          read={telemetry?.groups.allT3.ioReadBytesPerSecond ?? null}
          write={telemetry?.groups.allT3.ioWriteBytesPerSecond ?? null}
        />
      ) : null}
    </>
  );
}

function Value(props: { readonly amount: string | null; readonly children: ReactNode }) {
  return props.amount === null ? (
    <Skeleton className="mt-1 mb-2 h-6 w-28" />
  ) : (
    <p className="flex items-baseline gap-1.5 whitespace-nowrap">
      <span className="text-3xl font-semibold tracking-tight tabular-nums">{props.amount}</span>
      <span className="truncate text-sm text-muted-foreground">{props.children}</span>
    </p>
  );
}

const Level = (props: { readonly warning?: boolean; readonly children: ReactNode }) => (
  <p className={cn("text-sm font-medium", props.warning && "text-warning-foreground")}>
    {props.children}
  </p>
);

const Note = (props: { readonly children: ReactNode }) => (
  <div className="mt-auto text-sm text-muted-foreground tabular-nums">{props.children}</div>
);

/** Where a reading is between room to spare and full. */
function LoadScale(props: { readonly share: number }) {
  // The marker stays inside the track at both ends.
  const at = `calc(${(props.share * 100).toFixed(1)}% + ${(5 - props.share * 10).toFixed(1)}px)`;
  return (
    <div aria-hidden className="relative mt-3.5 mb-3 h-1.5 shrink-0">
      <span
        className="absolute inset-0 rounded-full opacity-20"
        style={{ background: LOAD_SCALE }}
      />
      <span
        className="absolute inset-0 rounded-full"
        style={{ background: LOAD_SCALE, clipPath: `inset(0 calc(100% - ${at}) 0 0)` }}
      />
      <span
        className="absolute -top-0.5 size-2.5 -translate-x-1/2 rounded-full ring-2 ring-card"
        style={{ left: at, background: loadColor(props.share) }}
      />
    </div>
  );
}

function CpuCard(props: {
  readonly host: HostResourcesSnapshot | null;
  readonly pressure: HostPressure | null;
  readonly agentCores: number | null;
}) {
  const { host, pressure, agentCores } = props;
  const gt = useGT();
  const share = host?.cpuUtilization ?? null;
  return (
    <ComputerCard
      icon={CpuIcon}
      title={gt({ context: "machine load row label" })`CPU`}
      className="order-1 min-h-42"
    >
      <Value
        amount={
          host === null || share === null
            ? null
            : formatFixed(share * host.cpuCount, 1).replace(/[.,]0$/, "")
        }
      >
        {host === null
          ? null
          : gt`of ${plural(
              { count: host.cpuCount },
              {
                one: part`${{ count: host.cpuCount }} core`,
                other: part`${{ count: host.cpuCount }} cores`,
              },
            )}`}
      </Value>
      {pressure === null ? null : (
        <Level warning={warnsAbout(pressure, "cpu")}>
          {pressure.cpu === "severe" ? (
            <T>Overloaded</T>
          ) : pressure.cpu === "elevated" ? (
            <T>Busy</T>
          ) : (
            <T>Comfortable</T>
          )}
        </Level>
      )}
      {host === null || share === null ? null : (
        <>
          <LoadScale share={shareOf(share, 1)} />
          <Note>
            <p>{gt`${{ amount: formatShare(1 - shareOf(share, 1)) }} is free.`}</p>
            {agentCores === null ? null : (
              <p>{gt`Chats use ${{ amount: formatCpuShare(agentCores, host.cpuCount) }}.`}</p>
            )}
          </Note>
        </>
      )}
    </ComputerCard>
  );
}

function MemoryCard(props: {
  readonly host: HostResourcesSnapshot | null;
  readonly pressure: HostPressure | null;
  readonly agentBytes: number | null;
}) {
  const { host, pressure, agentBytes } = props;
  const gt = useGT();
  const used =
    host === null
      ? null
      : splitBytes(formatBytes(host.totalMemoryBytes - host.availableMemoryBytes));
  return (
    <ComputerCard
      icon={MemoryStickIcon}
      title={gt({ context: "machine load row label" })`Memory`}
      className="order-1 min-h-42"
    >
      <Value amount={used?.amount ?? null}>
        {host === null || used === null
          ? null
          : gt`${{ unit: used.unit }} of ${{ total: formatTotalBytes(host.totalMemoryBytes) }}`}
      </Value>
      {pressure === null ? null : (
        <Level warning={warnsAbout(pressure, "memory")}>
          {pressure.memory === "severe" ? (
            <T>Almost full</T>
          ) : pressure.memory === "elevated" ? (
            <T>Getting full</T>
          ) : (
            <T>Comfortable</T>
          )}
        </Level>
      )}
      {host === null ? null : (
        <>
          <LoadScale
            share={shareOf(
              host.totalMemoryBytes - host.availableMemoryBytes,
              host.totalMemoryBytes,
            )}
          />
          <Note>
            <p>{gt`${{ amount: formatBytes(host.availableMemoryBytes) }} is free.`}</p>
            {agentBytes === null ? null : (
              <p>{gt`Chats use ${{ amount: formatBytes(agentBytes) }}.`}</p>
            )}
          </Note>
        </>
      )}
    </ComputerCard>
  );
}

const CHART_HEIGHT = 100;
const chartY = (share: number) => CHART_HEIGHT - 1 - share * (CHART_HEIGHT - 4);

/**
 * What chats and Up.computer used, on the whole computer's scale, so a low line means they
 * barely use it. Pointing at it reads one moment.
 */
function HistoryCard(props: {
  readonly points: ReadonlyArray<HistoryPoint>;
  readonly label: string;
}) {
  const { points, label } = props;
  const gt = useGT();
  const [pointedAt, setPointedAt] = useState<number | null>(null);
  const last = points.at(-1);
  const end = last?.at ?? 0;
  const x = (at: number) => Math.max(0, 100 - ((end - at) / WINDOW_MS) * 100);
  const point =
    pointedAt === null
      ? last
      : points.reduce<HistoryPoint | undefined>(
          (nearest, entry) =>
            nearest === undefined ||
            Math.abs(x(entry.at) - pointedAt) < Math.abs(x(nearest.at) - pointedAt)
              ? entry
              : nearest,
          undefined,
        );
  const line = (read: (entry: HistoryPoint) => number) =>
    points.map((entry) => `${x(entry.at)},${chartY(read(entry))}`).join(" L");
  const memory = line((entry) => entry.memory);
  const firstX = points[0] === undefined ? 0 : x(points[0].at);
  const minutesAgo =
    point === undefined || pointedAt === null ? 15 : Math.round((end - point.at) / 60_000);
  return (
    <ComputerCard
      icon={ActivityIcon}
      title={gt`Last 15 minutes`}
      className="order-3 col-span-2 min-h-51"
      aside={
        <p className="ml-auto flex shrink-0 items-center text-xs tabular-nums">
          <LegendEntry className="bg-foreground" share={point?.cpu}>
            {gt({ context: "machine load row label" })`CPU`}
          </LegendEntry>
          <LegendEntry className="bg-info" share={point?.memory}>
            {gt({ context: "machine load row label" })`Memory`}
          </LegendEntry>
        </p>
      }
    >
      <div
        role="img"
        aria-label={label}
        className="relative mr-1 min-h-21 flex-1"
        onPointerMove={(event) => {
          const box = event.currentTarget.getBoundingClientRect();
          setPointedAt(((event.clientX - box.left) / box.width) * 100);
        }}
        onPointerLeave={() => setPointedAt(null)}
      >
        <svg
          aria-hidden
          viewBox={`0 0 100 ${CHART_HEIGHT}`}
          preserveAspectRatio="none"
          className="absolute inset-0 size-full overflow-visible"
        >
          {[0, 0.5, 1].map((share) => (
            <line
              key={share}
              x1={0}
              x2={100}
              y1={chartY(share)}
              y2={chartY(share)}
              className="stroke-border"
              vectorEffect="non-scaling-stroke"
            />
          ))}
          {points.length < 2 ? null : (
            <>
              <path
                d={`M${firstX},${chartY(0)} L${memory} L100,${chartY(0)} Z`}
                className="fill-info/9"
              />
              <path
                d={`M${memory}`}
                fill="none"
                strokeWidth={2}
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
                className="stroke-info"
              />
              <path
                d={`M${line((entry) => entry.cpu)}`}
                fill="none"
                strokeWidth={2}
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
                className="stroke-foreground"
              />
            </>
          )}
        </svg>
        {point === undefined ? null : (
          <>
            {pointedAt === null ? null : (
              <span
                aria-hidden
                className="absolute inset-y-0 w-px bg-foreground/30"
                style={{ left: `${x(point.at)}%` }}
              />
            )}
            <ChartDot className="bg-info" x={x(point.at)} y={chartY(point.memory)} />
            <ChartDot className="bg-foreground" x={x(point.at)} y={chartY(point.cpu)} />
          </>
        )}
      </div>
      <p className="mt-2 flex justify-between gap-2 text-xs text-muted-foreground tabular-nums">
        <span>{minutesAgo === 0 ? gt`Now` : gt`${{ minutes: minutesAgo }} min ago`}</span>
        <span className="truncate">
          <T>Chats and Up.computer</T>
        </span>
        <span>{gt`Now`}</span>
      </p>
    </ComputerCard>
  );
}

const LegendEntry = (props: {
  readonly className: string;
  readonly share: number | undefined;
  readonly children: ReactNode;
}) => (
  <>
    <span aria-hidden className={cn("mr-1.5 ml-3.5 h-0.75 w-2.5 rounded-full", props.className)} />
    {props.children}
    <span className="ml-1 min-w-7 font-medium text-foreground">
      {props.share === undefined ? null : formatShare(props.share)}
    </span>
  </>
);

const ChartDot = (props: {
  readonly className: string;
  readonly x: number;
  readonly y: number;
}) => (
  <span
    aria-hidden
    className={cn(
      "absolute size-2.25 -translate-1/2 rounded-full ring-2 ring-card",
      props.className,
    )}
    style={{ left: `${props.x}%`, top: `${(props.y / CHART_HEIGHT) * 100}%` }}
  />
);

const GAUGE_TICKS = Array.from({ length: 64 }, (_, index) => {
  const share = index / 63;
  const angle = ((-228 + 276 * share) * Math.PI) / 180;
  const at = (radius: number) => ({
    x: 60 + radius * Math.cos(angle),
    y: 60 + radius * Math.sin(angle),
  });
  return { share, from: at(47), to: at(56) };
});

function DiskCard(props: {
  readonly host: HostResourcesSnapshot | null;
  readonly pressure: HostPressure | null;
  /** Nothing shares its row. */
  readonly alone: boolean;
}) {
  const { host, pressure, alone } = props;
  const gt = useGT();
  const storage = host === null ? null : summarizeHostStorage(host);
  const low = pressure !== null && pressure.disk !== "none";
  const slow = pressure !== null && pressure.io !== "none";
  const warning = warnsAbout(pressure, "disk");
  // Up.computer can write to several volumes; while one runs low, that one is what matters.
  const freeBytes =
    storage === null
      ? 0
      : low && pressure.diskFreeBytes !== null
        ? Math.min(storage.primary.freeBytes, pressure.diskFreeBytes)
        : storage.primary.freeBytes;
  const usedPercent =
    storage === null
      ? 0
      : Math.max(
          storage.primary.usedPercent,
          ...(low ? storage.disks.map((disk) => disk.usedPercent) : []),
        );
  const free = splitBytes(formatTotalBytes(freeBytes));
  const others =
    storage === null || storage.primarySource !== "t3"
      ? []
      : storage.disks.filter((disk) => !disk.isT3Storage).slice(0, 2);
  return (
    <ComputerCard
      icon={HardDriveIcon}
      title={gt({ context: "machine load row label" })`Disk`}
      className={cn("order-4 min-h-42", alone && "col-span-2")}
    >
      {host === null ? (
        <span className="mx-auto mt-1 size-24 overflow-hidden rounded-full">
          <Skeleton className="size-full" />
        </span>
      ) : storage === null ? (
        <Note>
          <T>This computer does not report its disk.</T>
        </Note>
      ) : (
        <>
          <div className="relative mx-auto -mt-1 mb-1 h-24.5 w-27 shrink-0">
            <svg aria-hidden viewBox="0 0 120 120" className="size-27">
              {GAUGE_TICKS.map((tick) => (
                <line
                  key={tick.share}
                  x1={tick.from.x}
                  y1={tick.from.y}
                  x2={tick.to.x}
                  y2={tick.to.y}
                  strokeWidth={2}
                  strokeLinecap="round"
                  className="stroke-foreground/15"
                  style={
                    tick.share * 100 <= usedPercent ? { stroke: loadColor(tick.share) } : undefined
                  }
                />
              ))}
            </svg>
            <p className="absolute inset-x-0 top-1.5 bottom-0 flex flex-col items-center justify-center text-xs text-muted-foreground">
              <span
                className={cn(
                  "text-2xl font-semibold tracking-tight tabular-nums",
                  warning ? "text-warning-foreground" : "text-foreground",
                )}
              >
                {free.amount}
              </span>
              {gt`${{ unit: free.unit }} free`}
            </p>
          </div>
          <div className="mt-auto text-center text-sm text-muted-foreground tabular-nums">
            {low || slow ? (
              <Level warning={warning || warnsAbout(pressure, "io")}>
                {pressure?.disk === "severe" ? (
                  <T>Almost full</T>
                ) : low ? (
                  <T>Getting full</T>
                ) : (
                  <T>Slow to respond</T>
                )}
              </Level>
            ) : null}
            {others.length > 0 ? (
              others.map((disk) => (
                <p key={disk.mount} className="truncate">
                  {gt`${{ name: disk.displayName }}: ${{ percent: 100 - disk.usedPercent }}% free`}
                </p>
              ))
            ) : (
              <p>{gt`${{ percent: storage.primary.usedPercent }}% of ${{ total: formatTotalBytes(storage.primary.totalBytes) }} used`}</p>
            )}
          </div>
        </>
      )}
    </ComputerCard>
  );
}

const HEAT_SHARE: Record<Heat, number> = {
  nominal: 0.12,
  fair: 0.6,
  serious: 0.82,
  critical: 0.96,
};

function HeatCard(props: { readonly heat: Heat; readonly power: HostPowerSnapshot }) {
  const { heat, power } = props;
  const gt = useGT();
  const powerText = usePowerText(power);
  const [word, detail] = {
    nominal: [gt({ context: "computer temperature" })`Normal`, gt`Runs at full speed.`],
    fair: [gt({ context: "computer temperature" })`Warm`, gt`Fans may get louder.`],
    serious: [gt({ context: "computer temperature" })`Hot`, gt`It slows down to cool off.`],
    critical: [gt({ context: "computer temperature" })`Too hot`, gt`It needs a break.`],
  }[heat];
  const PowerIcon = power.onBattery === "true" ? UnplugIcon : PlugIcon;
  return (
    <ComputerCard
      icon={ThermometerIcon}
      title={gt({ context: "computer temperature" })`Heat`}
      className="order-4 min-h-42"
    >
      <p className="truncate text-3xl font-semibold tracking-tight">{word}</p>
      <Level>{detail}</Level>
      <LoadScale share={HEAT_SHARE[heat]} />
      {powerText === null ? null : (
        <Note>
          <p className="flex items-center gap-1.5">
            <PowerIcon aria-hidden className="size-3.5 shrink-0" />
            {powerText}
          </p>
        </Note>
      )}
    </ComputerCard>
  );
}

function DiskSpeedCard(props: { readonly read: number | null; readonly write: number | null }) {
  const { read, write } = props;
  const gt = useGT();
  const total = read === null || write === null ? null : splitBytes(formatBytes(read + write));
  return (
    <ComputerCard icon={GaugeIcon} title={gt`Disk speed`} className="order-4 min-h-42">
      <Value amount={total?.amount ?? null}>
        {total === null ? null : gt`${{ unit: total.unit }}/s`}
      </Value>
      <Level>
        <T>Chats and Up.computer</T>
      </Level>
      {read === null || write === null ? null : (
        <dl className="mt-auto grid grid-cols-[1fr_auto] gap-x-2 gap-y-1 text-sm tabular-nums">
          <dt className="text-muted-foreground">
            <T context="disk speed">Read</T>
          </dt>
          <dd>{gt`${{ amount: formatBytes(read) }}/s`}</dd>
          <dt className="text-muted-foreground">
            <T context="disk speed">Write</T>
          </dt>
          <dd>{gt`${{ amount: formatBytes(write) }}/s`}</dd>
        </dl>
      )}
    </ComputerCard>
  );
}

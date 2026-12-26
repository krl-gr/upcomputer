import type { HostPressure } from "@t3tools/contracts/resourceTelemetry";
import { percentOf } from "@t3tools/client-runtime/host-storage";
import { plural, part, useGT } from "gt-react";
import type { ReactNode } from "react";

import { Skeleton } from "../components/ui/skeleton";
import { cn } from "../lib/utils";
import {
  COMPUTER_STATUS_DOT_CLASS,
  type ComputerStatus,
  type SidebarComputer,
} from "../sidebarComputers/useSidebarComputers";
import { textDirection } from "../textDirection";
import {
  computerCondition,
  warnsAbout,
  type ComputerCondition,
  type ComputerReach,
} from "./computerPage.logic";
import type { ComputerActivity } from "./useComputerActivity";

/** The computer's name, whether it answers, how loaded it is and what its chats do. */
export function ComputerHero(props: {
  readonly computer: SidebarComputer;
  readonly reach: ComputerReach;
  readonly updating: boolean;
  readonly activity: ComputerActivity;
}) {
  const { computer, reach, updating, activity } = props;
  return (
    <header className="px-5 pt-1 pb-7 text-center">
      <h1
        dir={textDirection(computer.name)}
        className="truncate text-2xl font-semibold tracking-tight"
      >
        {computer.name}
      </h1>
      <ComputerStatusLine computer={computer} reach={reach} updating={updating} />
      {reach === "away" ? (
        <AwayReading computer={computer} updating={updating} />
      ) : (
        <LiveReading computer={computer} activity={activity} />
      )}
    </header>
  );
}

function ComputerStatusLine(props: {
  readonly computer: SidebarComputer;
  readonly reach: ComputerReach;
  readonly updating: boolean;
}) {
  const { computer, reach, updating } = props;
  const gt = useGT();
  const { connection } = computer.presentation;
  const [status, text]: readonly [ComputerStatus, string] = updating
    ? ["connecting", gt`Updating`]
    : computer.unsupported
      ? ["outdated", gt`Update needed`]
      : connection.awaitingApproval === true
        ? ["connecting", gt`Waiting for approval`]
        : reach === "away"
          ? ["offline", gt`Offline`]
          : reach === "connecting"
            ? [
                "connecting",
                connection.phase === "reconnecting" ? gt`Reconnecting...` : gt`Connecting...`,
              ]
            : computer.status === "outdated"
              ? ["outdated", gt`Online, update available`]
              : ["online", gt`Online`];
  return (
    <p
      role="status"
      data-computer-page-status={status}
      className="mt-0.5 flex items-center justify-center gap-1.5 text-sm text-muted-foreground"
    >
      <span
        aria-hidden
        className={cn("size-1.75 shrink-0 rounded-full", COMPUTER_STATUS_DOT_CLASS[status])}
      />
      {text}
    </p>
  );
}

function AwayReading(props: { readonly computer: SidebarComputer; readonly updating: boolean }) {
  const { computer, updating } = props;
  const gt = useGT();
  const { connection } = computer.presentation;
  if (updating || connection.awaitingApproval === true) return null;
  return (
    <>
      <p className="mt-3 text-5xl font-light tracking-tight">
        {computer.unsupported ? gt`Too old to connect` : gt`Not answering`}
      </p>
      {connection.phase === "reconnecting" ? (
        <p className="mt-3 text-base font-semibold">{gt`Trying again on its own`}</p>
      ) : null}
    </>
  );
}

function LiveReading(props: {
  readonly computer: SidebarComputer;
  readonly activity: ComputerActivity;
}) {
  const { host, hostFailed, pressure } = props.activity;
  const gt = useGT();
  const cpuShare = host?.cpuUtilization ?? null;
  const memoryShare =
    host === null || host.totalMemoryBytes === 0
      ? null
      : (host.totalMemoryBytes - host.availableMemoryBytes) / host.totalMemoryBytes;
  return (
    <>
      {hostFailed ? null : (
        <div className="mt-2.5 mb-3.5 flex justify-center divide-x divide-border">
          <Reading
            share={cpuShare}
            // Linux and Windows need a second sample before they can tell.
            waiting={host === null || host.cpuUtilization === null}
            warning={warnsAbout(pressure, "cpu")}
          >
            {gt({ context: "machine load row label" })`CPU`}
          </Reading>
          <Reading
            share={memoryShare}
            waiting={host === null}
            warning={warnsAbout(pressure, "memory")}
          >
            {gt({ context: "machine load row label" })`Memory`}
          </Reading>
        </div>
      )}
      {pressure === null || host === null ? null : (
        <ConditionLine pressure={pressure} cpuShare={cpuShare} />
      )}
      <ChatsLine computer={props.computer} />
    </>
  );
}

function Reading(props: {
  readonly share: number | null;
  readonly waiting: boolean;
  readonly warning: boolean;
  readonly children: ReactNode;
}) {
  const { share, waiting, warning, children } = props;
  return (
    <div
      className={cn("w-43 text-sm", warning ? "text-warning-foreground" : "text-muted-foreground")}
    >
      {waiting || share === null ? (
        <Skeleton className="mx-auto my-3.5 h-13 w-24" />
      ) : (
        <p
          className={cn(
            "flex h-20 items-center justify-center text-7xl font-extralight tracking-tighter",
            !warning && "text-foreground",
          )}
        >
          {percentOf(share)}
          <span
            className={cn(
              "mt-1 ml-0.5 self-start text-3xl font-normal tracking-normal",
              !warning && "text-muted-foreground",
            )}
          >
            %
          </span>
        </p>
      )}
      <p>{children}</p>
    </div>
  );
}

function ConditionLine(props: {
  readonly pressure: HostPressure;
  readonly cpuShare: number | null;
}) {
  const gt = useGT();
  const words: Record<ComputerCondition, string> = {
    memory: gt`Low on memory`,
    disk: gt`Almost out of disk space`,
    cpu: gt`CPU overloaded`,
    io: gt`Waiting for the disk`,
    busy: gt`Busy, but keeping up`,
    filling: gt`Filling up`,
    easy: gt`Taking it easy`,
    calm: gt`Room to spare`,
  };
  return (
    <p className="text-base font-semibold">
      {words[computerCondition(props.pressure, props.cpuShare)]}
    </p>
  );
}

function ChatsLine(props: { readonly computer: SidebarComputer }) {
  const { working, approval, input, failed } = props.computer.counts;
  const gt = useGT();
  const facts = [
    working === 0 && approval + input + failed > 0
      ? null
      : gt`${plural(
          { count: working },
          {
            "=0": "No chats working",
            one: part`${{ count: working }} chat working`,
            other: part`${{ count: working }} chats working`,
          },
        )}`,
    approval === 0
      ? null
      : gt`${plural(
          { count: approval },
          {
            one: part`${{ count: approval }} needs approval`,
            other: part`${{ count: approval }} need approval`,
          },
        )}`,
    input === 0
      ? null
      : gt`${plural(
          { count: input },
          {
            one: part`${{ count: input }} needs your answer`,
            other: part`${{ count: input }} need your answer`,
          },
        )}`,
    failed === 0
      ? null
      : gt`${plural(
          { count: failed },
          {
            one: part`${{ count: failed }} failed`,
            other: part`${{ count: failed }} failed`,
          },
        )}`,
  ].filter((fact) => fact !== null);
  return <p className="text-sm text-muted-foreground">{facts.join(", ")}</p>;
}

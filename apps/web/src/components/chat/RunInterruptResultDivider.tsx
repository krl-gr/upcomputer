import { useAtomValue } from "@effect/atom-react";
import { runStopReasonLabel } from "@t3tools/client-runtime/contract-labels";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { runInterruptReason } from "@t3tools/client-runtime/work-log/run-end";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { OrchestrationV2TurnItem } from "@t3tools/contracts/orchestrationV2";
import { useGT, useMessages } from "gt-react";
import { CheckIcon, CircleStopIcon, XIcon, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

import { environmentThreadDetails } from "../../state/threads";
import { TimelineSystemDivider } from "./TimelineSystemDivider";
import {
  runInterruptResultPresentation,
  type RunInterruptResultKind,
} from "./RunInterruptResultDivider.logic";

const ICONS: Record<RunInterruptResultKind, LucideIcon> = {
  interrupted: XIcon,
  finished: CheckIcon,
  stopped: CircleStopIcon,
  failed: XIcon,
};

export function RunInterruptResultDivider(props: {
  readonly item: Extract<OrchestrationV2TurnItem, { readonly type: "run_interrupt_result" }>;
  readonly environmentId: EnvironmentId;
  /** Names the thread whose agent stopped the run, when a person did not. */
  readonly stoppedBy?: ReactNode;
}) {
  const { item } = props;
  const m = useMessages();
  // The timeline hides the request row, but the thread keeps it next to its result.
  const requestMessage = useAtomValue(
    environmentThreadDetails.threadAtom(scopeThreadRef(props.environmentId, item.threadId)),
    (thread) => {
      if (item.runId === null) return null;
      for (const candidate of thread?.projection.turnItems ?? []) {
        if (candidate.type === "run_interrupt_request" && candidate.runId === item.runId) {
          return candidate.message;
        }
      }
      return null;
    },
  );
  return (
    <RunInterruptResultDividerView
      resultMessage={runStopReasonLabel(
        runInterruptReason(requestMessage ?? undefined, item.message),
        m,
      )}
      requestMessage={requestMessage}
      stoppedBy={props.stoppedBy}
    />
  );
}

function RunInterruptResultDividerView(props: {
  readonly resultMessage: string;
  readonly requestMessage: string | null;
  readonly stoppedBy?: ReactNode;
}) {
  const gt = useGT();
  const presentation = runInterruptResultPresentation(props, gt);
  return (
    <TimelineSystemDivider
      label={presentation.label}
      // A string detail truncates; the request message is read whole.
      detail={
        <span className="wrap-anywhere whitespace-pre-wrap">
          {presentation.detail}
          {presentation.kind === "interrupted" && props.stoppedBy ? <> {props.stoppedBy}</> : null}
        </span>
      }
      tone={presentation.tone}
      icon={ICONS[presentation.kind]}
    />
  );
}

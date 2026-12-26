import { useAtomValue } from "@effect/atom-react";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { hostReportsMoveBlockers, threadCanMoveNow } from "@t3tools/client-runtime/state/peerLinks";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { useNavigate } from "@tanstack/react-router";
import { T, useGT } from "gt-react";

import { useForceStopThread } from "../components/chat/useForceStopThread";
import { Button } from "../components/ui/button";
import { ensureLocalApi } from "../localApi";
import { useServerConfigs } from "../state/entities";
import { canMoveThreadsAtom, openThreadHandoffDialog } from "../state/threadHandoff";
import { buildThreadRouteParams } from "../threadRoutes";

export function useOpenChat(environmentId: EnvironmentId) {
  const navigate = useNavigate();
  return (threadId: ThreadId) =>
    void navigate({
      to: "/$environmentId/$threadId",
      params: buildThreadRouteParams(scopeThreadRef(environmentId, threadId)),
    });
}

/** What can be done with a chat's agent. In a notice Force stop is the fix, so it stands out. */
export function ChatActions(props: {
  readonly environmentId: EnvironmentId;
  readonly thread: EnvironmentThreadShell;
  readonly name: string;
  readonly inNotice?: boolean;
}) {
  const { environmentId, thread, name, inNotice = false } = props;
  const gt = useGT();
  const openChat = useOpenChat(environmentId);
  const forceStop = useForceStopThread(environmentId);
  const reportsBlockers = hostReportsMoveBlockers(useServerConfigs().get(environmentId));
  const canMoveHere = useAtomValue(canMoveThreadsAtom(environmentId));
  const canMove = canMoveHere && reportsBlockers && threadCanMoveNow(thread);
  const stopping = forceStop.stoppingThreadId === thread.id;
  const stop = async () => {
    const confirmed = await ensureLocalApi().dialogs.confirm(
      gt`Force stop the agent in ${{ name }}? Its current turn ends and everything it started is closed. The chat stays.`,
      { variant: "destructive" },
    );
    if (confirmed) await forceStop.forceStopThread(thread.id);
  };
  return (
    <>
      <Button size="sm" variant="outline" onClick={() => openChat(thread.id)}>
        <T>Open chat</T>
      </Button>
      {canMove ? (
        <Button
          size="sm"
          variant="outline"
          onClick={() => openThreadHandoffDialog(scopeThreadRef(environmentId, thread.id))}
        >
          <T>Move</T>
        </Button>
      ) : null}
      {forceStop.canForceStop ? (
        <Button
          size="sm"
          variant={inNotice ? "inverted" : "outline"}
          disabled={stopping}
          onClick={() => void stop()}
        >
          {stopping ? <T>Force stopping...</T> : <T>Force stop</T>}
        </Button>
      ) : null}
    </>
  );
}

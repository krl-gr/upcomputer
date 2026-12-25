import { useEffect, useEffectEvent } from "react";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ArtifactCreated } from "@t3tools/tasks-client/artifacts/artifactStore";
import { useRouter, useRouterState } from "@tanstack/react-router";

import { useMediaQuery } from "../../../../../apps/web/src/hooks/useMediaQuery.ts";
import { RIGHT_PANEL_INLINE_LAYOUT_MEDIA_QUERY } from "../../../../../apps/web/src/rightPanelLayout.ts";
import { useTasksWebAccess } from "../../environmentApi.ts";
import { artifactStore } from "../artifactData.ts";
import { openCreatedArtifact, readChatOnScreen } from "./openArtifact.ts";

/**
 * Opens an artifact beside the chat on screen the moment a bot makes it there. Only then: an
 * update, a reconnect or another chat's artifact opens nothing. In a window too narrow for a
 * panel beside the chat it would cover the chat, so the link in the reply is enough.
 */
export function ArtifactAutoOpen() {
  const router = useRouter();
  const environmentId = useRouterState({
    select: () => readChatOnScreen(router)?.environmentId ?? null,
  });
  const covers = useMediaQuery(RIGHT_PANEL_INLINE_LAYOUT_MEDIA_QUERY);
  return environmentId === null || covers ? null : <Listener environmentId={environmentId} />;
}

function Listener(props: { readonly environmentId: EnvironmentId }) {
  const { environmentId } = props;
  const router = useRouter();
  const { canReadTasks } = useTasksWebAccess(environmentId);
  const onCreated = useEffectEvent((created: ArtifactCreated) => {
    const chatRef = readChatOnScreen(router);
    if (chatRef?.environmentId !== environmentId || chatRef.threadId !== created.threadId) return;
    openCreatedArtifact(chatRef, { environmentId, id: created.artifactId }, created.title);
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the server announces new artifacts over the environment's change stream
  useEffect(
    () => (canReadTasks ? artifactStore.subscribeCreated(environmentId, onCreated) : undefined),
    [environmentId, canReadTasks],
  );
  return null;
}

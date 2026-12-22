import { useNavigate } from "@tanstack/react-router";

import { usePrimaryEnvironmentId } from "../../../../../apps/web/src/state/environments.ts";
import { readShownBots } from "../../bots/botData.tsx";
import type { Artifact } from "../model.ts";
import { sourceBotId } from "../prototype/store.ts";

/**
 * Opens the chat the artifact came from. Beside that chat already, it stays where it is.
 * Kept out of `openArtifact.ts`: every chat message loads that file through its links, and the
 * bot data behind this hook would make an import cycle there.
 */
export function useOpenSourceChat() {
  const navigate = useNavigate();
  const environmentId = usePrimaryEnvironmentId();
  return (artifact: Artifact) => {
    if (!environmentId) return;
    const bots = readShownBots(environmentId) ?? [];
    const threadId = bots.find((bot) => bot.agent.id === sourceBotId(artifact))?.threadId;
    if (!threadId) return;
    void navigate({
      to: "/$environmentId/$threadId",
      params: { environmentId, threadId },
    } as never);
  };
}

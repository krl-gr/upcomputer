import { readLinkedArtifactNotice } from "@t3tools/client-runtime/linked-artifact-notice";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { collectArtifactLinks } from "@t3tools/tasks-contracts/v1";
import * as Effect from "effect/Effect";
import { getMessages } from "gt-react";

import { appAtomRegistry } from "../../rpc/atomRegistry";
import { peerLinkEnvironment } from "../../state/peerLinks";
import { environmentPresentations } from "../../state/presentation";
import { toastManager } from "../ui/toast";

/** After artifacts went into a chat's message, says why its agent can't open one of them yet. */
export async function showLinkedArtifactNotice(
  chat: EnvironmentId,
  /** The artifacts' computers; an artifact that names none is on the chat's own. */
  holders: ReadonlyArray<EnvironmentId | undefined>,
): Promise<void> {
  for (const holder of new Set(holders)) {
    if (holder === undefined || holder === chat) continue;
    const notice = await Effect.runPromise(
      readLinkedArtifactNotice(
        {
          registry: appAtomRegistry,
          presentationAtom: environmentPresentations.presentationAtom,
          peerLinks: peerLinkEnvironment,
        },
        { chat, holder },
      ),
    );
    if (!notice) continue;
    const m = await getMessages();
    toastManager.add({
      type: "warning",
      title: m(notice.title),
      description: m(notice.description),
    });
  }
}

/** The same for the artifact links in a text the person pastes into the message. */
export const showPastedArtifactNotice = (chat: EnvironmentId, text: string) =>
  showLinkedArtifactNotice(
    chat,
    collectArtifactLinks(text).map(({ link }) => link.environmentId),
  );

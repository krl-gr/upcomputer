import { readLinkedArtifactNotice } from "@t3tools/client-runtime/linked-artifact-notice";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import * as Effect from "effect/Effect";
import { getMessages } from "gt-react-native";

import * as Dialog from "../../components/ui/Dialog";
import { appAtomRegistry } from "../../state/atom-registry";
import { peerLinkEnvironment } from "../../state/peerLinks";
import { environmentPresentations } from "../../state/presentation";

/** After an artifact went into a chat's message, says why its agent can't open it yet. */
export async function showLinkedArtifactNotice(
  chat: EnvironmentId,
  holder: EnvironmentId,
): Promise<void> {
  if (holder === chat) return;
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
  if (!notice) return;
  const m = await getMessages();
  Dialog.alert(m(notice.title), m(notice.description));
}

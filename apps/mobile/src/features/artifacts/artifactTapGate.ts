import {
  ARTIFACT_SEND_NEEDS_PERSON,
  type ArtifactPageMessage,
} from "@t3tools/tasks-client/artifacts/pageMessages";

import { watchTaps } from "../bots/chat/panelTaps";

/** As long as a browser lets a page act on a click. */
const TAP_MS = 5000;

/**
 * Lets a page send one message for each tap on it. The web view's own word is not enough: iOS
 * counts every script the app runs in it as the person's action, and the app runs one to load the
 * page. `handlers` go on the view around the web view.
 */
export function artifactTapGate() {
  let tappedAt: number | null = null;
  return {
    handlers: watchTaps(() => (tappedAt = Date.now())),
    pass: (message: Extract<ArtifactPageMessage, { type: "send" }>) => {
      const tapped = tappedAt !== null && Date.now() - tappedAt < TAP_MS;
      tappedAt = null;
      return tapped ? message : { ...message, refusal: ARTIFACT_SEND_NEEDS_PERSON };
    },
  };
}

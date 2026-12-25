import type { ThreadId } from "@t3tools/contracts/baseSchemas";
import type { ExperimentalWebDraftThread } from "./WebFeature";
import { WEB_PRODUCT } from "./productEntry";

const featureDrafts = WEB_PRODUCT.features.flatMap((feature) => feature.draftThreads ?? []);

/** Whether a feature opened this draft and lists it itself, such as a new bot's chat. */
export const isFeatureDraftThread = (threadId: ThreadId): boolean =>
  featureDrafts.some((drafts) => drafts.owns(threadId));

/** Has the draft's feature create its thread, before the first message is sent to it. */
export async function createFeatureDraftThread(draft: ExperimentalWebDraftThread): Promise<void> {
  await featureDrafts.find((drafts) => drafts.owns(draft.threadId))?.create(draft);
}

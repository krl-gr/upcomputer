import { useLayoutEffect, useSyncExternalStore } from "react";
import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { ModelSelection } from "@t3tools/contracts/modelSelection";
import { formatModelSlugName } from "@t3tools/shared/model";

import { resolveModelPickerSelectedModel } from "../components/chat/ModelPickerContent";
import { getDisplayModelName, type ModelEsque } from "../components/chat/providerIconUtils";
import { isRuntimeModelDefaultAlias } from "../providerModels";
import { isProviderInstanceRunnable, type ProviderInstanceEntry } from "../providerInstances";

/*
 * The model a bot chat's next message goes to, as its composer resolved it. The compact composer
 * hides its model picker, so the chat names the model elsewhere, and only the composer knows it:
 * its draft, the thread, the project and the providers' state all take part.
 */

export type ComposerShownModel =
  /** No agent can take the message. */
  | { readonly kind: "none" }
  | {
      readonly kind: "model";
      readonly selection: ModelSelection;
      /** Null while the agent has no model picked, as OpenCode without a default. */
      readonly name: string | null;
      /** The agent's name while the agent itself picks the model and has not named it. */
      readonly defaultOf: string | null;
      /** False once the model left its agent's list, or its agent cannot run. */
      readonly available: boolean;
    };

export function resolveComposerShownModel(input: {
  readonly entries: ReadonlyArray<ProviderInstanceEntry>;
  readonly entry: ProviderInstanceEntry | undefined;
  readonly selection: ModelSelection;
  readonly options: ReadonlyArray<ModelEsque>;
}): ComposerShownModel {
  const { entries, entry, selection, options } = input;
  if (entry === undefined || !entries.some(isProviderInstanceRunnable)) return { kind: "none" };
  const model = resolveModelPickerSelectedModel({
    driverKind: entry.driverKind,
    model: selection.model,
    options,
  });
  const agentPicks = model
    ? model.name === "Default"
    : isRuntimeModelDefaultAlias(entry.driverKind, selection.model);
  return {
    kind: "model",
    selection,
    defaultOf: agentPicks ? entry.displayName : null,
    // A model that left the list is known by its id only.
    name:
      model && !model.isUnavailable
        ? getDisplayModelName(model)
        : formatModelSlugName(selection.model) || null,
    available: isProviderInstanceRunnable(entry) && model?.isUnavailable !== true,
  };
}

// As text, so an unchanged model re-renders nothing. Kept after the chat closes: the bot's
// settings start from it.
const shownModels = new Map<string, string>();
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const keyOf = (environmentId: EnvironmentId, threadId: ThreadId) =>
  scopedThreadKey(scopeThreadRef(environmentId, threadId));

const parse = (text: string | undefined) =>
  text === undefined ? null : (JSON.parse(text) as ComposerShownModel);

/** Shares the model the chat's composer shows. Null `threadId` or `model` shares nothing. */
export function useShareComposerShownModel(
  environmentId: EnvironmentId,
  threadId: ThreadId | null,
  model: ComposerShownModel | null,
): void {
  const key = threadId === null ? null : keyOf(environmentId, threadId);
  const text = model === null ? null : JSON.stringify(model);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- publishes to the module store other parts of the chat read
  useLayoutEffect(() => {
    if (key === null || text === null || shownModels.get(key) === text) return;
    shownModels.set(key, text);
    for (const listener of listeners) listener();
  }, [key, text]);
}

export const readComposerShownModel = (environmentId: EnvironmentId, threadId: ThreadId) =>
  parse(shownModels.get(keyOf(environmentId, threadId)));

/** Follows the model the chat's composer shows; null until it knows. */
export function useComposerShownModel(environmentId: EnvironmentId, threadId: ThreadId) {
  const key = keyOf(environmentId, threadId);
  const text = useSyncExternalStore(
    subscribe,
    () => shownModels.get(key),
    () => undefined,
  );
  return parse(text);
}

import { useAtomValue } from "@effect/atom-react";
import { enabledEnvironmentIds } from "@t3tools/client-runtime/state/connections";
import type { ServerProvider } from "@t3tools/contracts/server";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Atom from "effect/reactivity/Atom";
import { msg, useGT, useMessages } from "gt-react";
import { ActivityIcon, CompassIcon, LightbulbIcon, type LucideIcon } from "lucide-react";

import {
  composerDraftHasUserContent,
  type DraftId,
  useComposerDraftStore,
} from "../composerDraftStore";
import { environmentCatalog } from "../connection/catalog";
import { getOnboardingProviderState } from "../onboarding/providerReadiness.logic";
import { orchestrationEnvironment } from "../state/orchestration";
import { allEnvironmentShellsBootstrappedAtom, environmentShell } from "../state/shell";
import { turnRequestedAtom } from "./FirstRunAgent";

/**
 * Sent as written, as the user's own message. Each works without a project,
 * changes no files and needs nothing an agent may lack beyond a shell.
 */
const STARTER_PROMPTS: ReadonlyArray<{ readonly icon: LucideIcon; readonly text: string }> = [
  { icon: ActivityIcon, text: msg("What is slowing down my computer right now?") },
  {
    icon: LightbulbIcon,
    text: msg("Give me three ideas for a small app I can build in a weekend"),
  },
  { icon: CompassIcon, text: msg("I'm new here. What are five useful things you can do for me?") },
];

/**
 * No chat on any of the user's computers holds a message. Archived chats and ones settled long ago
 * are not in the chat list, so it alone would take a returning user for a new one. Anything still
 * unknown, such as a computer that is offline, counts as used: nobody else may see a flash.
 */
const neverSentMessageAtom = Atom.make((get) => {
  if (!get(allEnvironmentShellsBootstrappedAtom) || get(turnRequestedAtom)) return false;
  return [...enabledEnvironmentIds(get(environmentCatalog.catalogValueAtom))].every(
    (environmentId) => {
      const shell = Option.getOrNull(get(environmentShell.stateValueAtom(environmentId)).snapshot);
      if (shell === null || shell.olderSettled?.counts.some(({ count }) => count > 0)) return false;
      const archived = Option.getOrNull(
        AsyncResult.value(
          get(orchestrationEnvironment.archivedShellSnapshot({ environmentId, input: {} })),
        ),
      );
      return archived?.threads.every((thread) => thread.latestUserMessageAt === null) === true;
    },
  );
}).pipe(Atom.withLabel("web-never-sent-message"));

/**
 * Three examples under the first empty chat's composer. They leave once the
 * user types, and for good after the first message in any chat.
 */
export function StarterPrompts({
  draftId,
  provider,
  onPick,
}: {
  readonly draftId: DraftId | null;
  readonly provider: ServerProvider | null;
  readonly onPick: (text: string) => void;
}) {
  const gt = useGT();
  const m = useMessages();
  const neverSentMessage = useAtomValue(neverSentMessageAtom);
  const draftIsEmpty = useComposerDraftStore(
    (store) => draftId !== null && !composerDraftHasUserContent(store.getComposerDraft(draftId)),
  );
  if (!neverSentMessage || !draftIsEmpty || provider === null) return null;
  if (getOnboardingProviderState(provider) !== "ready") return null;
  return (
    // Out of flow, like the headline, so the rows never move the centered composer.
    // Short windows keep them in flow so they can use the space above.
    <div className="absolute inset-x-0 top-full pt-3 [@media(max-height:34rem)]:static">
      <ul aria-label={gt`Examples to try`} data-starter-prompts className="flex flex-col px-px">
        {STARTER_PROMPTS.map(({ icon: Icon, text }) => (
          <li key={text}>
            <button
              type="button"
              data-track="starter_prompts.send"
              onClick={() => onPick(m(text))}
              className="flex min-h-10 w-full cursor-pointer items-center gap-2.5 rounded-xl px-4 py-2 text-start text-foreground/80 text-sm outline-none transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset pointer-coarse:min-h-11"
            >
              <Icon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
              <span className="min-w-0 text-pretty">{m(text)}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

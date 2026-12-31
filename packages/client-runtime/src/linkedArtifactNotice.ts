import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { PeerLinkName } from "@t3tools/contracts/peerLink";
import type { ServerConfig } from "@t3tools/contracts/server";
import * as Effect from "effect/Effect";
import type * as AsyncResult from "effect/reactivity/AsyncResult";
import type * as Atom from "effect/reactivity/Atom";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { msg, type Msg } from "gt-i18n";

import type { EnvironmentPresentation } from "./connection/presentation.ts";

interface Computer {
  readonly name: string;
  readonly config: Pick<ServerConfig, "environment"> | null;
}

export interface LinkedArtifactNotice {
  readonly title: string;
  readonly description: string | Msg;
}

/**
 * Why a chat's agent can't open or change an artifact of another computer yet, or null. The link
 * goes in the message either way: it works once the reason is gone, and only the chat's computer
 * knows for sure what it reaches.
 */
export function linkedArtifactNotice(input: {
  readonly chat: Computer;
  readonly holder: Computer & { readonly connected: boolean };
  /** Whether the chat's computer links to the holder; null when that could not be read. */
  readonly linked: boolean | null;
}): LinkedArtifactNotice | null {
  const { chat, holder, linked } = input;
  const handles = ({ config }: Computer) =>
    config === null || config.environment.capabilities.linkedArtifacts === true;
  const title = msg("This chat can't open the artifact yet");
  if (!handles(chat))
    return { title, description: msg`Update Up.computer on ${{ computer: chat.name }} first.` };
  if (linked === false)
    return {
      title,
      description: msg`${{ chat: chat.name }} isn't linked to ${{ computer: holder.name }}. Link them in Settings, Environments.`,
    };
  if (!holder.connected)
    return {
      title,
      description: msg`${{ computer: holder.name }} isn't connected. It has to be on for the chat to open the artifact.`,
    };
  if (!handles(holder))
    return {
      title: msg("This chat can read the artifact, but not change it yet"),
      description: msg`Update Up.computer on ${{ computer: holder.name }} first.`,
    };
  return null;
}

/**
 * Why this app can't show an artifact that it did not find, when the computer the link leads to is
 * out of its reach, or null while it is connected or still connecting.
 */
export function awayArtifactNotice(
  computer: Pick<EnvironmentPresentation, "entry" | "connection"> | null,
): LinkedArtifactNotice | null {
  const title = msg("This artifact can't be opened right now");
  if (computer === null)
    return {
      title,
      description: msg(
        "It is on a computer this app isn't connected to. Add that computer in Settings, Environments.",
      ),
    };
  const { phase } = computer.connection;
  return phase === "connected" || phase === "connecting"
    ? null
    : {
        title,
        description: msg`${{ computer: computer.entry.target.label }} isn't connected. It has to be on to open the artifact.`,
      };
}

/** `linkedArtifactNotice` from what this app knows, asking the chat's computer for its links. */
export const readLinkedArtifactNotice = Effect.fn("readLinkedArtifactNotice")(function* <E>(
  source: {
    readonly registry: AtomRegistry.AtomRegistry;
    readonly presentationAtom: (id: EnvironmentId) => Atom.Atom<EnvironmentPresentation | null>;
    readonly peerLinks: {
      readonly names: (target: {
        readonly environmentId: EnvironmentId;
        readonly input: Record<never, never>;
      }) => Atom.Atom<AsyncResult.AsyncResult<{ readonly links: ReadonlyArray<PeerLinkName> }, E>>;
      readonly refreshNamesLacking: (
        registry: AtomRegistry.AtomRegistry,
        environmentId: EnvironmentId,
        wanted: ReadonlyArray<EnvironmentId>,
      ) => void;
    };
  },
  target: { readonly chat: EnvironmentId; readonly holder: EnvironmentId },
) {
  const { registry, peerLinks } = source;
  const computer = (id: EnvironmentId) => {
    const presentation = registry.get(source.presentationAtom(id));
    return {
      name: presentation?.entry.target.label ?? id,
      config: presentation?.serverConfig ?? null,
      connected: presentation?.connection.phase === "connected",
    };
  };
  // An offline chat computer can't be asked, and its message waits for it anyway.
  if (!computer(target.chat).connected) return null;
  const names = peerLinks.names({ environmentId: target.chat, input: {} });
  const unmount = registry.mount(names);
  peerLinks.refreshNamesLacking(registry, target.chat, [target.holder]);
  const linked = yield* AtomRegistry.getResult(registry, names, { suspendOnWaiting: true }).pipe(
    Effect.map(({ links }) => links.some((link) => link.environmentId === target.holder)),
    Effect.timeout("10 seconds"),
    Effect.orElseSucceed(() => null),
    Effect.ensuring(Effect.sync(unmount)),
  );
  return linkedArtifactNotice({
    chat: computer(target.chat),
    holder: computer(target.holder),
    linked,
  });
});

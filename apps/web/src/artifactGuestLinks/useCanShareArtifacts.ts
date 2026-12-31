import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { canShareArtifacts } from "@t3tools/tasks-client/artifacts/guestLinks";
import * as Atom from "effect/reactivity/Atom";

import { environmentPresentations } from "~/state/presentation";
import { serverEnvironment } from "~/state/server";

const canShareArtifactsAtom = Atom.family((environmentId: EnvironmentId) =>
  Atom.make((get) =>
    canShareArtifacts(
      get(serverEnvironment.createGuestShare.permissionAtom(environmentId)),
      get(environmentPresentations.serverConfigsAtom).get(environmentId),
    ),
  ).pipe(Atom.withLabel(`artifact-guest-link:available:${environmentId}`)),
);

export const useCanShareArtifacts = (environmentId: EnvironmentId): boolean =>
  useAtomValue(canShareArtifactsAtom(environmentId));

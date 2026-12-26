import * as Atom from "effect/reactivity/Atom";

/*
 * The "Pull requests" switch as the product flag reader sees it. Upstream state
 * modules import that reader before client settings load, so it reads this
 * import-free copy, which `startPullRequestsOptIn` keeps in step with the setting.
 */

let optedIn = false;
const listeners = new Set<() => void>();

export function isPullRequestsOptedIn(): boolean {
  return optedIn;
}

export function setPullRequestsOptedIn(next: boolean): void {
  if (next === optedIn) return;
  optedIn = next;
  for (const listener of listeners) listener();
}

export function subscribePullRequestsOptIn(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The switch for atoms that filter by product flags, so they recompute when it flips. */
export const pullRequestsOptInAtom = Atom.make((get) => {
  get.addFinalizer(subscribePullRequestsOptIn(() => get.setSelf(optedIn)));
  return optedIn;
}).pipe(Atom.withLabel("web-pull-requests-opt-in"));

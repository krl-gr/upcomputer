import { describe, expect, it } from "@effect/vitest";
import { AuthRelayReadScope } from "@t3tools/contracts/auth";
import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ManagedPolicySummary } from "@t3tools/contracts/managedPolicy";
import { DEFAULT_SERVER_SETTINGS } from "@t3tools/contracts/settings";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Atom from "effect/reactivity/Atom";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { mSource } from "gt-i18n";

import {
  accessSettingTarget,
  type AccessSettingsEnvironment,
  createAccessSettingWriter,
  directConnectionsNote,
} from "./accessSettings.ts";
import { createRuntimeCommand } from "./state/runtime.ts";

const entry = (
  options: {
    readonly on?: boolean;
    readonly tunnel?: boolean;
    readonly supported?: boolean;
    readonly canWrite?: boolean;
    readonly policy?: ManagedPolicySummary;
  } = {},
): AccessSettingsEnvironment => ({
  environment: {
    environmentId: EnvironmentId.make("mini"),
    label: "mini",
    machine: "server",
    online: true,
    read: "ready",
    failure: null,
    retrying: false,
    canWrite: options.canWrite ?? true,
    canCreateLink: true,
    lists: null,
    approvalRequired: false,
    scopes: [AuthRelayReadScope],
  },
  config: {
    environment: {
      capabilities: options.supported === false ? {} : { directConnectionsSetting: true },
    },
    settings: { ...DEFAULT_SERVER_SETTINGS, allowDirectConnections: options.on ?? false },
    ...(options.policy === undefined ? {} : { managedPolicy: options.policy }),
  } as AccessSettingsEnvironment["config"],
  link: {
    linked: true,
    cloudUserId: "account",
    relayUrl: null,
    relayIssuer: null,
    managedTunnelActive: options.tunnel ?? true,
    publishAgentActivity: false,
  },
  linkPending: false,
  linkFailure: null,
  relayProviderKind: "cloudflare_tunnel",
  connection: { throughTunnel: false, needsTunnel: false },
});

describe("the direct connections switch", () => {
  it("shows the setting while the tunnel is on", () => {
    expect(accessSettingTarget("direct", entry())).toMatchObject({
      on: false,
      blocked: { on: null, off: null },
    });
    expect(accessSettingTarget("direct", entry({ on: true }))?.on).toBe(true);
    expect(directConnectionsNote([entry()])).not.toBeNull();
  });

  it("is hidden where it has no effect", () => {
    // An older server, or one whose host the user set.
    expect(accessSettingTarget("direct", entry({ supported: false }))).toBeNull();
    expect(accessSettingTarget("direct", entry({ tunnel: false }))).toBeNull();
    expect(directConnectionsNote([entry({ tunnel: false })])).toBeNull();
  });

  it("says why it can't be changed", () => {
    expect(accessSettingTarget("direct", entry({ canWrite: false }))?.blocked.on).toBe(
      "You don't have permission",
    );
    const policy = {
      organization: "Example Corp",
      lockedSettings: ["allowDirectConnections"],
    } as unknown as ManagedPolicySummary;
    const blocked = accessSettingTarget("direct", entry({ policy }))?.blocked.on;
    expect(mSource(blocked ?? "")).toBe("Managed by Example Corp.");
  });

  it.effect("saves only its own setting", () =>
    Effect.gen(function* () {
      const patches: Array<unknown> = [];
      const command = <W, A>(label: string, execute: (input: W) => A) =>
        createRuntimeCommand(Atom.runtime(Layer.empty), {
          label,
          execute: (input: W) => Effect.sync(() => execute(input)),
        });
      const unused = command("unused", (_: unknown): never => {
        throw new Error("Not a server setting");
      });
      const registry = AtomRegistry.make();
      const target = entry();
      const { save } = createAccessSettingWriter({
        registry,
        settingsAtom: Atom.make([target]),
        linkStateAtom: () => Atom.make(Effect.succeed(target.link!)),
        commands: { link: unused, unlink: unused, updatePreferences: unused },
        updateSettings: command("save", ({ input }: { readonly input: { patch: unknown } }) => {
          patches.push(input.patch);
        }),
        refreshRelayEnvironments: unused,
        onTunnelsChanged: () => undefined,
      });
      yield* Effect.promise(() => save("direct", [target.environment], true, mSource));
      expect(patches).toEqual([{ allowDirectConnections: true }]);
    }),
  );
});

import type { AccessSettingsEnvironment } from "@t3tools/client-runtime/access-settings";
import { AuthRelayReadScope } from "@t3tools/contracts/auth";
import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { DEFAULT_SERVER_SETTINGS } from "@t3tools/contracts/settings";
import { expect, it } from "vite-plus/test";

import { DirectConnectionsSwitch } from "../components/settings/DirectConnectionsRow";
import { captureUiStateSheet, type UiState } from "./uiStateSheet";

/*
 * The "Direct connections" switch in Settings > Sharing & access, next to the UpComputer Connect
 * rows: off (the default), on, and locked by missing permission or an organization's policy.
 */

const entry = (options: {
  readonly on: boolean;
  readonly canWrite?: boolean;
  readonly organization?: string;
}): AccessSettingsEnvironment => ({
  environment: {
    environmentId: EnvironmentId.make("primary"),
    label: "Studio",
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
    environment: { capabilities: { directConnectionsSetting: true } },
    settings: { ...DEFAULT_SERVER_SETTINGS, allowDirectConnections: options.on },
    ...(options.organization === undefined
      ? {}
      : {
          managedPolicy: {
            organization: options.organization,
            lockedSettings: ["allowDirectConnections"],
          },
        }),
  } as unknown as AccessSettingsEnvironment["config"],
  link: {
    linked: true,
    cloudUserId: "account",
    relayUrl: null,
    relayIssuer: null,
    managedTunnelActive: true,
    publishAgentActivity: false,
  },
  linkPending: false,
  linkFailure: null,
  relayProviderKind: "cloudflare_tunnel",
  connection: { throughTunnel: false, needsTunnel: false },
});

const state = (name: string, options: Parameters<typeof entry>[0]): UiState => ({
  name,
  render: () => <DirectConnectionsSwitch entry={entry(options)} />,
  settle: async (cell) => {
    const control = cell.querySelector<HTMLElement>("[role='switch']");
    await expect.poll(() => control?.getAttribute("aria-checked")).toBe(String(options.on));
  },
});

it("direct-connections", async () => {
  await captureUiStateSheet(
    "direct-connections",
    [
      {
        title: "Direct connections",
        states: [
          state("off (default)", { on: false }),
          state("on", { on: true }),
          state("no permission to manage access", { on: false, canWrite: false }),
          state("locked by a managed policy", { on: false, organization: "Example Corp" }),
        ],
      },
    ],
    { cellWidth: 640 },
  );
});

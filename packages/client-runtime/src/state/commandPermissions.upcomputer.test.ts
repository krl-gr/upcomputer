import { AuthOrchestrationOperateScope, AuthSettingsWriteScope } from "@t3tools/contracts/auth";
import { WS_METHODS } from "@t3tools/contracts/rpc";
import { describe, it } from "@effect/vitest";

import * as Story from "../../testkit/story/Story.ts";

const { Commands } = Story;

const BOT_MUTATIONS = [
  "save",
  "remove",
  "remember",
  "forget",
  "acceptProposal",
  "rejectProposal",
  "assign",
  "extract",
  "mention",
] as const;

const TELEMETRY_SETTINGS = [
  WS_METHODS.serverSetTelemetryInternalDevice,
  WS_METHODS.serverSetTelemetryPreference,
] as const;

describe("Up.computer command permissions", () => {
  it.effect("requires the destination orchestration grant for every bot mutation", () => {
    const target = Commands.host("target");
    const other = Commands.host("other");
    return Story.make({ name: "permissions-bot-mutations", hosts: [target, other] })(
      Commands.connect(target),
      Commands.connect(other),
      Commands.grant(other, []),
      ...BOT_MUTATIONS.flatMap((name) => {
        const method = `upcomputer.bots.v1.${name}`;
        return [
          Commands.grant(target, []),
          Commands.expectDenied(target, method, {
            requiredPermission: AuthOrchestrationOperateScope,
          }),
          Commands.grant(target, [AuthOrchestrationOperateScope]),
          Commands.expectAllowed(target, method),
          Commands.expectDenied(other, method),
        ];
      }),
    );
  });

  it.effect("requires the destination settings grant to change telemetry", () => {
    const target = Commands.host("target");
    return Story.make({ name: "permissions-telemetry-settings", hosts: [target] })(
      Commands.connect(target),
      ...TELEMETRY_SETTINGS.flatMap((method) => [
        Commands.grant(target, [AuthOrchestrationOperateScope]),
        Commands.expectDenied(target, method, { requiredPermission: AuthSettingsWriteScope }),
        Commands.grant(target, [AuthSettingsWriteScope]),
        Commands.expectAllowed(target, method),
      ]),
    );
  });
});

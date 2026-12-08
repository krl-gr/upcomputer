import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import * as Digest from "effect/crypto/Digest";
import * as Effect from "effect/Effect";
import * as Hex from "effect/encoding/Hex";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Logger from "effect/Logger";
import * as Path from "effect/Path";
import * as References from "effect/References";

import * as HostProcess from "@t3tools/shared/HostProcess";
import * as ServerSecretStore from "../auth/ServerSecretStore.ts";
import { CLOUD_LINKED_USER_ID } from "../cloud/config.ts";
import * as ServerConfig from "../config.ts";
import * as Identify from "./Identify.ts";

interface CapturedLog {
  readonly message: unknown;
  readonly annotations: Readonly<Record<string, unknown>>;
}

const sha256 = Effect.fn("test.sha256")(function* (value: string) {
  const digest = yield* Digest.Digest;
  return Hex.encode(
    yield* digest.digest(Digest.sha256, new TextEncoder().encode(value)).pipe(Effect.orDie),
  );
});

const makeCaptureLogger = (logs: CapturedLog[]) =>
  Logger.make(({ fiber, message }) => {
    logs.push({
      message,
      annotations: fiber.getRef(References.CurrentLogAnnotations),
    });
  });

const layerIdentity = (prefix: string, logs?: CapturedLog[]) =>
  Layer.provideMerge(
    ServerSecretStore.layer,
    ServerConfig.layerTest(process.cwd(), { prefix }),
  ).pipe(
    Layer.merge(
      logs === undefined
        ? Layer.empty
        : Logger.layer([makeCaptureLogger(logs)], { mergeWithExisting: false }),
    ),
  );

const writeHomeFile = Effect.fn("test.writeHomeFile")(function* (
  homeDirectory: string,
  relativePath: string,
  contents: string,
) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const filePath = path.join(homeDirectory, relativePath);
  yield* fileSystem.makeDirectory(path.dirname(filePath), { recursive: true });
  yield* fileSystem.writeFileString(filePath, contents);
  return filePath;
});

it.layer(Layer.mergeAll(NodeServices.layer, NodeCrypto.layer))("telemetry identity", (it) => {
  it.effect("uses the install id as distinct_id and ignores provider sign-in files", () =>
    Effect.gen(function* () {
      const config = yield* ServerConfig.ServerConfig;
      const fileSystem = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const homeDirectory = path.join(config.baseDir, "home");
      yield* fileSystem.writeFileString(config.anonymousIdPath, "persisted-anonymous-id");
      yield* writeHomeFile(homeDirectory, ".codex/auth.json", `{"tokens":{"account_id":"ws-1"}}`);
      yield* writeHomeFile(homeDirectory, ".claude.json", `{"userID":"claude-machine"}`);
      const installId = yield* sha256("persisted-anonymous-id");

      assert.deepEqual(
        yield* Identify.getTelemetryIdentity.pipe(
          Effect.provideService(HostProcess.HomeDirectory, homeDirectory),
        ),
        { distinctId: installId, installId },
      );
    }).pipe(Effect.provide(layerIdentity("t3-telemetry-identify-install-"))),
  );

  it.effect("never opens a provider sign-in file, for the identity or the owners", () =>
    Effect.gen(function* () {
      const config = yield* ServerConfig.ServerConfig;
      const fileSystem = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const secrets = yield* ServerSecretStore.ServerSecretStore;
      const homeDirectory = path.join(config.baseDir, "home");
      const unsignedJwt = (claims: Readonly<Record<string, unknown>>) =>
        ["e30", Buffer.from(JSON.stringify(claims)).toString("base64url"), "sig"].join(".");
      yield* writeHomeFile(
        homeDirectory,
        ".codex/auth.json",
        JSON.stringify({
          tokens: {
            account_id: "ws-1",
            id_token: unsignedJwt({ "https://api.openai.com/auth": { user_id: "user-openai" } }),
          },
        }),
      );
      yield* writeHomeFile(
        homeDirectory,
        ".claude.json",
        JSON.stringify({ userID: "claude-machine", oauthAccount: { accountUuid: "claude-acct" } }),
      );
      yield* secrets.set(CLOUD_LINKED_USER_ID, new TextEncoder().encode("user_connect"));
      const touched: Array<string> = [];
      const recording = FileSystem.FileSystem.of({
        ...fileSystem,
        readFile: (filePath) => {
          touched.push(filePath);
          return fileSystem.readFile(filePath);
        },
        readFileString: (filePath, encoding) => {
          touched.push(filePath);
          return fileSystem.readFileString(filePath, encoding);
        },
        open: (filePath, options) => {
          touched.push(filePath);
          return fileSystem.open(filePath, options);
        },
      });

      const identity = yield* Identify.getTelemetryIdentity.pipe(
        Effect.provideService(FileSystem.FileSystem, recording),
        Effect.provideService(HostProcess.HomeDirectory, homeDirectory),
      );
      const owners = yield* Identify.getServerOwners.pipe(
        Effect.provideService(FileSystem.FileSystem, recording),
        Effect.provideService(HostProcess.HomeDirectory, homeDirectory),
      );

      const installId = yield* sha256(yield* fileSystem.readFileString(config.anonymousIdPath));
      assert.deepEqual(identity, { distinctId: installId, installId });
      assert.deepEqual(owners, [{ source: "connect", ownerId: yield* sha256("user_connect") }]);
      assert.deepEqual(
        touched.filter((filePath) => filePath.startsWith(homeDirectory)),
        [],
      );
    }).pipe(Effect.provide(layerIdentity("t3-telemetry-identify-no-provider-files-"))),
  );

  it.effect("drops the id an earlier build pinned from a provider account", () =>
    Effect.gen(function* () {
      const config = yield* ServerConfig.ServerConfig;
      const fileSystem = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const pinnedPath = path.join(config.stateDir, "telemetry-id");
      yield* fileSystem.writeFileString(config.anonymousIdPath, "persisted-anonymous-id");
      yield* fileSystem.writeFileString(pinnedPath, yield* sha256("ws-1"));
      const installId = yield* sha256("persisted-anonymous-id");

      assert.deepEqual(yield* Identify.getTelemetryIdentity, { distinctId: installId, installId });
      assert.isFalse(yield* fileSystem.exists(pinnedPath));
    }).pipe(Effect.provide(layerIdentity("t3-telemetry-identify-legacy-pin-"))),
  );

});

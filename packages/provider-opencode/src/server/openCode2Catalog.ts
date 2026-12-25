import type { OpenCodeClient } from "@opencode/client/effect";
import * as Effect from "effect/Effect";

import * as OpenCodeRuntime from "./OpenCodeRuntime.ts";
import { openCodePrice, type OpenCode2Model } from "./status.ts";

// Cold catalogs take seconds; model reads already retry empty catalogs.
const PROVIDER_NAME_TIMEOUT = "3 seconds";
// A settled catalog needs two reads inside the probe's 5 second budget, so this must stay short.
const DEFAULT_MODEL_TIMEOUT = "1 second";

// UpComputer: OpenCode lists these whenever they run on this computer.
const DISCOVERED_PROVIDERS: ReadonlySet<string> = new Set(["ollama", "lmstudio"]);

const locationOf = (directory: string | undefined) =>
  directory === undefined ? {} : { location: { directory } };

const listProviders = (client: OpenCodeClient, directory: string | undefined) =>
  client.provider.list(locationOf(directory)).pipe(Effect.map((list) => list.data));

/** OpenCode's own pick (configured default, else its fallback); optional, so it cannot stall models. */
const readDefaultModel = (client: OpenCodeClient, directory: string | undefined) =>
  client.model.default(locationOf(directory)).pipe(
    Effect.map((result) => result.data),
    Effect.timeout(DEFAULT_MODEL_TIMEOUT),
    Effect.orElseSucceed(() => undefined),
  );

interface ListedProvider {
  readonly id: string;
  readonly name: string;
  readonly integrationID?: string | undefined;
}

/**
 * UpComputer: the listed model servers nobody connected with a key, defined in OpenCode's settings
 * or picked a model of there. None when the settings cannot be read, so a user's own keep their place.
 */
const readDiscovered = (
  client: OpenCodeClient,
  directory: string | undefined,
  providers: ReadonlyArray<ListedProvider>,
) => {
  const unconnected = providers.flatMap(({ id, integrationID }) =>
    DISCOVERED_PROVIDERS.has(id) && !integrationID ? [id] : [],
  );
  if (unconnected.length === 0) return Effect.succeed(new Set<string>());
  return client.config.get(locationOf(directory)).pipe(
    Effect.map((entries) => {
      const configured = new Set<string>(
        entries.flatMap((entry) => {
          if (entry.type !== "document") return [];
          const { providers: defined, model, agents } = entry.info;
          const chosen = [model, ...Object.values(agents ?? {}).map((agent) => agent.model)];
          return [
            ...Object.keys(defined ?? {}),
            ...chosen.flatMap((selection) => selection?.providerID ?? []),
          ];
        }),
      );
      return new Set(unconnected.filter((id) => !configured.has(id)));
    }),
    Effect.timeout(DEFAULT_MODEL_TIMEOUT),
    Effect.orElseSucceed(() => new Set<string>()),
  );
};

const readCatalog = <E>(
  client: OpenCodeClient,
  directory: string | undefined,
  providers: Effect.Effect<ReadonlyArray<ListedProvider>, E>,
): Effect.Effect<ReadonlyArray<OpenCode2Model>, OpenCodeRuntime.OpenCodeRuntimeError> =>
  Effect.all(
    {
      // Callers bound the read: a busy host can hold it past OpenCode's own activation wait.
      models: client.model.list(locationOf(directory)).pipe(Effect.map((list) => list.data)),
      providers: providers.pipe(
        Effect.flatMap((list) =>
          Effect.map(readDiscovered(client, directory, list), (discovered) => ({
            list,
            discovered,
          })),
        ),
      ),
      defaultModel: readDefaultModel(client, directory),
    },
    { concurrency: "unbounded" },
  ).pipe(
    Effect.map(({ models, providers: { list, discovered }, defaultModel }) => {
      const providerNames = new Map(list.map((provider) => [provider.id, provider.name]));
      return models.map((model) => {
        const providerName = providerNames.get(model.providerID);
        const baseCost = model.cost.find((cost) => cost.tier === undefined);
        return {
          providerID: model.providerID,
          id: model.id,
          name: model.name,
          ...(providerName ? { providerName } : {}),
          variants: model.variants.map((variant) => ({ id: variant.id })),
          family: model.family,
          released: model.time.released,
          deprecated: model.status === "deprecated",
          ...(baseCost ? { price: openCodePrice(baseCost) } : {}),
          ...(model.providerID === defaultModel?.providerID && model.id === defaultModel.id
            ? { isDefault: true }
            : {}),
          ...(discovered.has(model.providerID) ? { discovered: true } : {}),
        };
      });
    }),
    Effect.mapError(
      (cause) =>
        new OpenCodeRuntime.OpenCodeRuntimeError({
          operation: "model.list",
          detail: "The OpenCode server could not list its models.",
          cause,
        }),
    ),
  );

/** Provider names are optional decoration; bound their read so models cannot stall. */
export const loadOpenCode2Catalog = (client: OpenCodeClient, directory: string | undefined) =>
  readCatalog(
    client,
    directory,
    listProviders(client, directory).pipe(
      Effect.timeout(PROVIDER_NAME_TIMEOUT),
      Effect.orElseSucceed(() => []),
    ),
  );

/**
 * Missing provider names would relabel every model, so a read nothing settles needs them. A cold
 * location can take longer than the name timeout, so they share the caller's bound with the models.
 */
export const loadOpenCode2DirectoryCatalog = Effect.fn(
  "OpenCodeRuntime.loadOpenCode2DirectoryCatalog",
)((client: OpenCodeClient, directory: string | undefined) =>
  readCatalog(client, directory, listProviders(client, directory)),
);

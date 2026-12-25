import type { OpenCodeClient } from "@opencode/client/effect";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";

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

/**
 * OpenCode's own pick (configured default, else the last session's model from 2.4.5 on, else its
 * fallback). None when it does not say in time, so it cannot stall models.
 */
const readDefaultModel = (client: OpenCodeClient, directory: string | undefined) =>
  client.model.default(locationOf(directory)).pipe(
    Effect.map((result) => result.data),
    Effect.timeout(DEFAULT_MODEL_TIMEOUT),
    Effect.option,
  );

interface ListedProvider {
  readonly id: string;
  readonly name: string;
  readonly integrationID?: string | undefined;
}

const unconnectedServers = (providers: ReadonlyArray<ListedProvider>) =>
  providers.flatMap(({ id, integrationID }) =>
    DISCOVERED_PROVIDERS.has(id) && !integrationID ? [id] : [],
  );

/**
 * UpComputer: the providers OpenCode's settings define or pick a model of. The config leaves out
 * agents kept in Markdown files, so the agents are read too. None when either cannot be read.
 */
const readChosenProviders = (client: OpenCodeClient, directory: string | undefined) =>
  Effect.all([client.config.get(locationOf(directory)), client.agent.list(locationOf(directory))], {
    concurrency: "unbounded",
  }).pipe(
    Effect.map(([entries, agents]) => {
      const settings = entries.flatMap((entry) => (entry.type === "document" ? [entry.info] : []));
      const models = [
        ...agents.data.map((agent) => agent.model),
        ...settings.flatMap((info) => [
          info.model,
          ...Object.values(info.agents ?? {}).map((agent) => agent.model),
          ...Object.values(info.commands ?? {}).map((command) => command.model),
        ]),
      ];
      return new Set<string>([
        ...settings.flatMap((info) => Object.keys(info.providers ?? {})),
        ...models.flatMap((model) => model?.providerID ?? []),
      ]);
    }),
    Effect.timeout(DEFAULT_MODEL_TIMEOUT),
    Effect.option,
  );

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
          Effect.map(
            unconnectedServers(list).length > 0
              ? readChosenProviders(client, directory)
              : Effect.succeedNone,
            (chosen) => ({ list, chosen }),
          ),
        ),
      ),
      defaultModel: readDefaultModel(client, directory),
    },
    { concurrency: "unbounded" },
  ).pipe(
    Effect.map(({ models, providers: { list, chosen }, defaultModel: named }) => {
      const defaultModel = Option.getOrUndefined(named);
      // Unless every read answered, a server may be the user's own choice and keeps its place.
      const discovered = new Set(
        Option.isSome(chosen) && Option.isSome(named)
          ? unconnectedServers(list).filter(
              (id) => !chosen.value.has(id) && id !== defaultModel?.providerID,
            )
          : [],
      );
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

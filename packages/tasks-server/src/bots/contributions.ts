import { AuthOrchestrationOperateScope, AuthOrchestrationReadScope } from "@t3tools/contracts/auth";
import {
  BOTS_RPC_METHODS as M,
  BOTS_RPC_NAMESPACE,
  BotsRpcGroup,
  TaskError,
} from "@t3tools/tasks-contracts/v1";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import {
  defineNamespacedRpcContribution,
  forkParked,
  registerThreadProjectMoveGate,
  registerTurnContextResolver,
} from "../../../../apps/server/src/extensionApi.ts";
import type { TurnContextInput } from "../../../../apps/server/src/orchestration-v2/TurnContext.ts";
import { retryOperational } from "../retryOperational.ts";
import { BotMentions, withMentionNote } from "./BotMentions.ts";
import { BotService } from "./BotService.ts";
import { BotSharing } from "./BotSharing.ts";
import { LinkedActivity, overviewNote } from "./LinkedActivity.ts";
import { splitMarker, withTurnNotes } from "./turnNotes.ts";

export const BotContextLive = Layer.effectDiscard(
  Effect.gen(function* () {
    const bots = yield* BotService;
    const mentions = yield* BotMentions;
    const activity = yield* LinkedActivity;
    const sharing = yield* BotSharing;
    /** What a turn in a bot's own chat hears of the other computers, always in this order. */
    const notes = Effect.fn("BotContextLive.notes")(
      function* ({ threadId }: TurnContextInput) {
        const bot = yield* bots.forThread(threadId);
        if (bot?.threadId !== threadId) return [];
        const work = Effect.map(activity.overview("turn"), (computers) =>
          overviewNote(computers, threadId),
        );
        return yield* Effect.all(
          [
            Effect.flatMap(activity.hasLinks, (linked) => (linked ? work : Effect.succeed(null))),
            sharing.note(bot),
          ],
          { concurrency: "unbounded" },
        );
      },
      Effect.catch((cause) =>
        Effect.logWarning("Could not add the other computers to a bot's turn", { cause }).pipe(
          Effect.as([]),
        ),
      ),
    );
    yield* registerTurnContextResolver((input) => {
      const { own, seen } = splitMarker(input.deliveredMarker);
      const { deliveredMarker: _all, ...turn } = input;
      // The notes first: what other computers send may change the bot's own context.
      return Effect.flatMap(notes(input), (added) =>
        Effect.zipWith(
          bots.context(own === undefined ? turn : { ...turn, deliveredMarker: own }),
          mentions.note(input),
          (context, note) => withTurnNotes(withMentionNote(context, note), added, seen),
        ),
      );
    });
    yield* registerThreadProjectMoveGate(bots.projectMoveRefusal);
    yield* forkParked(
      bots.recover.pipe(
        Effect.catch((cause) => Effect.logError("Bot chat recovery failed", { cause })),
        Effect.andThen(retryOperational(bots.followChats, { operation: "bot-chats" })),
      ),
    );
    yield* forkParked(sharing.follow);
    // A reply's command id names the mention and run, so both posting one records it once.
    yield* forkParked(retryOperational(mentions.relay, { operation: "bot-mention-replies" }));
    yield* forkParked(
      mentions.recover.pipe(
        Effect.catch((cause) => Effect.logError("Bot mention recovery failed", { cause })),
      ),
    );
  }),
);

export const BOTS_RPC_CONTRIBUTION = defineNamespacedRpcContribution({
  id: "bots-rpc-v1",
  ownerId: "upcomputer.tasks",
  version: 1,
  namespace: BOTS_RPC_NAMESPACE,
  group: BotsRpcGroup,
  requiredScopes: {
    [M.list]: AuthOrchestrationReadScope,
    [M.memory]: AuthOrchestrationReadScope,
    [M.save]: AuthOrchestrationOperateScope,
    [M.remove]: AuthOrchestrationOperateScope,
    [M.setArchived]: AuthOrchestrationOperateScope,
    [M.setOrder]: AuthOrchestrationOperateScope,
    [M.remember]: AuthOrchestrationOperateScope,
    [M.forget]: AuthOrchestrationOperateScope,
    [M.proposals]: AuthOrchestrationReadScope,
    [M.acceptProposal]: AuthOrchestrationOperateScope,
    [M.rejectProposal]: AuthOrchestrationOperateScope,
    [M.assign]: AuthOrchestrationOperateScope,
    [M.extract]: AuthOrchestrationOperateScope,
    [M.mention]: AuthOrchestrationOperateScope,
  },
  handlers: () =>
    BotsRpcGroup.toLayer(
      BotsRpcGroup.of({
        [M.list]: () =>
          Effect.flatMap(BotSharing, (sharing) =>
            Effect.flatMap(BotService, (bots) => Effect.flatMap(bots.list, sharing.withSharing)),
          ),
        [M.save]: (input) => Effect.flatMap(BotService, (bots) => bots.save(input)),
        [M.remove]: (input) => Effect.flatMap(BotService, (bots) => bots.remove(input.agentId)),
        [M.setArchived]: (input) =>
          Effect.flatMap(BotService, (bots) => bots.setArchived(input.agentId, input.archived)),
        [M.setOrder]: (input) => Effect.flatMap(BotService, (bots) => bots.setOrder(input)),
        [M.memory]: (input) => Effect.flatMap(BotService, (bots) => bots.memory(input.agentId)),
        [M.remember]: (input) =>
          Effect.flatMap(BotService, (bots) =>
            bots.remember(input, "user").pipe(
              Effect.filterOrFail(
                (entry) => entry !== null,
                () => new TaskError({ message: "This entry was deleted. Create a new memory." }),
              ),
            ),
          ),
        [M.forget]: (input) =>
          Effect.flatMap(BotService, (bots) => bots.forget(input.agentId, input.id, "user")),
        [M.proposals]: (input) =>
          Effect.flatMap(BotService, (bots) => bots.proposals(input.agentId)),
        [M.acceptProposal]: (input) =>
          Effect.flatMap(BotService, (bots) => bots.acceptProposal(input.agentId, input.id)),
        [M.rejectProposal]: (input) =>
          Effect.flatMap(BotService, (bots) => bots.rejectProposal(input.agentId, input.id)),
        [M.assign]: (input) => Effect.flatMap(BotService, (bots) => bots.assign(input)),
        [M.extract]: (input) =>
          Effect.flatMap(BotService, (bots) => bots.extract(input.agentId, input.requestId)),
        [M.mention]: (input) => Effect.flatMap(BotMentions, (mentions) => mentions.mention(input)),
      }),
    ),
});

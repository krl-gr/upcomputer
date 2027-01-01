import "../adaptiveSidebar/adaptiveSidebar.css";

import type { Bot, BotAppearance, BotLastMessage } from "@t3tools/tasks-contracts/v1";
import { BotRow } from "@t3tools/tasks-web/bots";
import { expect, it, vi } from "vite-plus/test";

import { SIDEBAR_COMPACT_WIDTH } from "../adaptiveSidebar/sidebarWidthMode";
import { SidebarMenu, SidebarMenuItem, SidebarProvider } from "../components/ui/sidebar";
import { BOT_MESSAGE_PREVIEWS_KEY, BOT_STATUS_WORDS_KEY } from "../product/botRowLayout";
import { SIDEBAR_MENU_SCOPE } from "../sidebarMetrics/sidebarMetrics";
import { ENVIRONMENT_ID, HOUR, MINUTE, bot, iso } from "./sidebarRowFixtures";
import { noop, waitForImages } from "./sidebarRowStates";
import { captureUiStateSheet, type UiState } from "./uiStateSheet";

/* The sidebar's bot rows with message previews and status words on and off, full and as the icon column. */

// Data sources, not UI: bot chat shells and the Tasks server's run counts, as in bots-order.
vi.mock("../state/entities", async (importOriginal) => {
  const fixtures = await import("./sidebarRowFixtures");
  return {
    ...(await importOriginal<Record<string, unknown>>()),
    useThreadShell: (ref: { readonly threadId: string } | null) => {
      const wire = ref ? fixtures.BOT_CHAT_WIRE[ref.threadId] : undefined;
      return ref && wire ? fixtures.threadShell(ref.threadId, "Chat", wire) : null;
    },
  };
});
vi.mock("../../../../packages/tasks-web/src/environmentApi.ts", async (importOriginal) => {
  const fixtures = await import("./sidebarRowFixtures");
  const { resolveTasksWebAccess } = await import("@t3tools/tasks-web/rpc");
  const client = {
    tasks: {
      subscribe: () => () => undefined,
      threadRunCounts: async (input: { readonly threadIds: ReadonlyArray<string> }) => ({
        threads: input.threadIds.flatMap((threadId) => {
          const runCounts = fixtures.RUN_COUNTS[threadId];
          return runCounts ? [{ threadId, runCounts }] : [];
        }),
      }),
      markThreadsSeen: async () => undefined,
    },
  };
  return {
    ...(await importOriginal<Record<string, unknown>>()),
    readTasksWebAccess: () => resolveTasksWebAccess({ availability: "enabled" }),
    readTasksWebClient: () => client,
    useTasksWebAccessRevision: () => 0,
  };
});
vi.mock("../product/FeatureRpc", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useExperimentalFeatureRpcPermission: () => true,
}));

const wearing = (accessory: BotAppearance["accessory"]): BotAppearance => ({
  style: "character",
  shape: "circle",
  color: "purple",
  accessory,
});
const said = (role: BotLastMessage["role"], text: string, minutesAgo: number): BotLastMessage => ({
  role,
  text,
  at: iso(-minutesAgo * MINUTE),
});

const PLANNER: Bot = {
  ...bot("bot-runs", "Planner"),
  lastMessage: said("assistant", "Done. I split the **release** work into three tasks.", 2),
};
const BOTS: ReadonlyArray<Bot> = [
  PLANNER,
  {
    ...bot("bot-working", "Wizard"),
    appearance: wearing("wizard"),
    lastMessage: said("user", "Can you check the build?", 12),
  },
  {
    ...bot("bot-attention", "Chef"),
    appearance: wearing("chef"),
    lastMessage: said("assistant", "Which of the two should I keep?", 55),
  },
  {
    ...bot("bot-long", "A bot whose name is far too long for the sidebar"),
    lastMessage: said("assistant", "And a last message that does not fit on its line either.", 90),
  },
  { ...bot("bot-files", "Only files"), lastMessage: said("user", "", (26 * HOUR) / MINUTE) },
  { ...bot("bot-empty", "Empty chat"), lastMessage: null },
  bot("bot-older", "Older computer"),
];

function Rows(props: { readonly compact: boolean; readonly active?: Bot }) {
  return (
    <SidebarProvider className="min-h-0" data-sidebar-compact={props.compact ? "true" : "false"}>
      <div
        data-app-sidebar=""
        className="w-64"
        style={props.compact ? { width: SIDEBAR_COMPACT_WIDTH } : undefined}
      >
        <div data-sidebar="sidebar" className="bg-sidebar py-2">
          <div className={SIDEBAR_MENU_SCOPE}>
            <SidebarMenu>
              {BOTS.map((shown) => (
                <SidebarMenuItem key={shown.agent.id}>
                  <BotRow
                    environmentId={ENVIRONMENT_ID}
                    bot={shown}
                    active={shown === props.active}
                    onOpen={noop}
                    onSettings={noop}
                    onArchive={noop}
                  />
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </div>
        </div>
      </div>
    </SidebarProvider>
  );
}

const states = (previews: boolean, statusWords: boolean): ReadonlyArray<UiState> =>
  [
    { name: "at rest", compact: false },
    { name: "Planner open", compact: false, active: PLANNER },
    { name: "icon column, Planner open", compact: true, active: PLANNER },
  ].map(({ name, ...rows }) => ({
    name,
    setup: () => {
      localStorage.setItem(BOT_MESSAGE_PREVIEWS_KEY, JSON.stringify(previews));
      localStorage.setItem(BOT_STATUS_WORDS_KEY, JSON.stringify(statusWords));
      return () => {
        localStorage.removeItem(BOT_MESSAGE_PREVIEWS_KEY);
        localStorage.removeItem(BOT_STATUS_WORDS_KEY);
      };
    },
    render: () => <Rows {...rows} />,
    settle: async (cell) => {
      await vi.waitFor(() =>
        expect(cell.querySelector(`[data-task-run-counts="${PLANNER.threadId}"]`)).not.toBeNull(),
      );
      await waitForImages(cell);
    },
  }));

it("bot-previews", async () => {
  await captureUiStateSheet("bot-previews", [
    { title: "Message previews on", states: states(true, true) },
    { title: "Message previews off", states: states(false, true) },
    { title: "Message previews on, status words off", states: states(true, false).slice(0, 1) },
    { title: "Message previews off, status words off", states: states(false, false).slice(0, 1) },
  ]);
});

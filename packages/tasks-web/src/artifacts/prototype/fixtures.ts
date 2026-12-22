// Sample artifacts for the design round. Every number, name and title here is made up.
import type { Artifact, ArtifactAuthor, ArtifactVersion } from "../model.ts";
import base from "./documents/base.css?raw";
import bento from "./documents/bento.html?raw";
import channels from "./documents/channels.html?raw";
import checklist from "./documents/launch-checklist.md?raw";
import releaseFlow from "./documents/release-flow.html?raw";

const bot = (
  id: string,
  name: string,
  appearance: NonNullable<ArtifactAuthor["appearance"]>,
): ArtifactAuthor => ({ kind: "bot", id: `bot:${id}`, name, appearance });

export const GROWTH = bot("growth", "Growth", {
  style: "character",
  shape: "dome",
  color: "teal",
  accessory: "none",
});
export const DESIGNER = bot("designer", "Designer", {
  style: "character",
  shape: "triangle",
  color: "coral",
  accessory: "artist",
});
export const RELEASES = bot("releases", "Releases", {
  style: "character",
  shape: "cloud",
  color: "orange",
  accessory: "builder",
});
const ANALYST: ArtifactAuthor = { kind: "worker", id: "worker:analyst", name: "Analyst" };
const SITE_WORKER: ArtifactAuthor = { kind: "worker", id: "worker:site", name: "Site builder" };
export const YOU: ArtifactAuthor = { kind: "user", id: "you", name: "You" };

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const ago = (ms: number) => new Date(Date.now() - ms).toISOString();

const page = (body: string) => `<style>${base}</style>${body}`;

type Entry = readonly [author: ArtifactAuthor, elapsed: number, summary: string, data?: unknown];

const versions = (
  entries: ReadonlyArray<Entry>,
  content: string,
  first = 1,
): ReadonlyArray<ArtifactVersion> =>
  entries.map(([author, elapsed, summary, data], index) => ({
    number: first + index,
    content,
    ...(data === undefined ? {} : { data }),
    author,
    summary,
    createdAt: ago(elapsed),
  }));

const CHANNELS = [
  ["search", "Search: comparison pages", "Add two pages for the top queries", "Running", 1184, 0],
  ["creators", "Creator demos", "Brief three more creators", "Won", 742, 6200],
  ["launch", "Launch directories", "Reuse the page for the phone app", "Won", 415, 0],
  ["social", "Short clips on social", "Test the planner clip", "Running", 308, 1450],
  ["newsletters", "Developer newsletters", "Ask for the February slot", "Running", 211, 3100],
  ["ads", "Search ads", "Paused, cost was too high", "Lost", 104, 2900],
  ["referral", "Invite a teammate", "Write the first prompt", "Idea", 0, 0],
  ["templates", "Public bot templates", "Pick five templates", "Idea", 0, 0],
].map(([id, name, next, status, signups, cost]) => ({ id, name, next, status, signups, cost }));

const channelData = {
  period: "28 days",
  trend: {
    signups: { delta: "+18%", good: true, text: "vs the 28 days before" },
    spend: { delta: "", good: true, text: "of a $15,000 budget" },
    cac: { delta: "-$0.90", good: true, text: "vs the 28 days before" },
  },
  done: ["launch"],
  channels: CHANNELS,
};
const yesterdayChannelData = {
  ...channelData,
  trend: {
    ...channelData.trend,
    signups: { ...channelData.trend.signups, delta: "+9%" },
    cac: { ...channelData.trend.cac, delta: "-$1.30" },
  },
  channels: CHANNELS.map((channel) =>
    channel.id === "creators"
      ? {
          ...channel,
          next: "Collect the last two videos",
          status: "Running",
          signups: 520,
          cost: 4100,
        }
      : channel,
  ),
};
const earlierChannelData = {
  ...yesterdayChannelData,
  channels: yesterdayChannelData.channels.map((channel) =>
    channel.id === "ads"
      ? { ...channel, status: "Running", next: "Lower the daily budget" }
      : channel,
  ),
};

const CARD_HEIGHTS = {
  plain: { bots: 448, planner: 913, search: 1025, agents: 1023, phone: 1025 },
  meadow: { bots: 477, planner: 973, search: 1025, agents: 1023, phone: 1025 },
} as const;
const bentoData = (
  look: "plain" | "meadow",
  note: string,
  notes: Readonly<Record<"bots" | "planner" | "search" | "agents" | "phone", string>>,
  approved: ReadonlyArray<string>,
) => ({
  note,
  approved,
  cards: (
    [
      ["bots", "Bots"],
      ["planner", "Planner"],
      ["search", "Search"],
      ["agents", "Agents"],
      ["phone", "Phone"],
    ] as const
  ).map(([id, name]) => ({
    id,
    name,
    note: notes[id],
    image: `${look}-${id}`,
    height: CARD_HEIGHTS[look][id],
    wide: id === "bots",
  })),
});

const FLOW = {
  nodes: [
    {
      id: "merge",
      kind: "trigger",
      title: "Merge to next",
      text: "Every merged change",
      x: 30,
      y: 30,
    },
    {
      id: "build",
      kind: "worker",
      title: "Nightly build",
      text: "Mac, Windows and Linux",
      meta: "22 min",
      x: 30,
      y: 176,
    },
    {
      id: "smoke",
      kind: "worker",
      title: "Smoke tests",
      text: "Install, open an old chat, pair",
      meta: "9 min",
      x: 30,
      y: 322,
    },
    {
      id: "fix",
      kind: "worker",
      title: "Fix and retry",
      text: "Opens a task with the log",
      x: 30,
      y: 484,
    },
    {
      id: "notes",
      kind: "worker",
      title: "Draft the notes",
      text: "From merged titles",
      meta: "2 min",
      x: 300,
      y: 176,
    },
    {
      id: "approve",
      kind: "you",
      title: "Approve the release",
      text: "Read the notes, press ship",
      x: 300,
      y: 322,
    },
    {
      id: "publish",
      kind: "end",
      title: "Publish",
      text: "Site, updater and stores",
      x: 300,
      y: 484,
    },
  ],
  edges: [
    { from: "merge", to: "build" },
    { from: "build", to: "smoke" },
    { from: "smoke", to: "fix", label: "fails", dashed: true },
    { from: "smoke", to: "approve", label: "passes" },
    { from: "notes", to: "approve" },
    { from: "approve", to: "publish" },
  ],
};

const note = (title: string, text: string) => `## ${title}\n\n${text}`;

export const FIXTURE_ARTIFACTS: ReadonlyArray<Artifact> = [
  {
    id: "acquisition-channels",
    title: "Acquisition channels and experiments",
    projectName: "Marketing site",
    tags: ["growth", "experiments"],
    kind: "html",
    archivedAt: null,
    versions: versions(
      [
        [GROWTH, 19 * DAY, "First table with eight channels", earlierChannelData],
        [GROWTH, 12 * DAY, "Added cost per sign-up", earlierChannelData],
        [ANALYST, 8 * DAY, "Filled in sign-ups for the last 28 days", earlierChannelData],
        [GROWTH, 5 * DAY, "Added status filters", earlierChannelData],
        [YOU, 2 * DAY, "Restored v3", earlierChannelData],
        [GROWTH, 26 * HOUR, "Paused search ads", yesterdayChannelData],
        [GROWTH, 4 * MINUTE, "Moved creator demos to Won and updated costs", channelData],
      ],
      page(channels),
    ),
  },
  {
    id: "homepage-bento",
    title: "Homepage bento cards",
    projectName: "Marketing site",
    tags: ["design", "site"],
    kind: "html",
    archivedAt: null,
    versions: versions(
      [
        [
          DESIGNER,
          3 * HOUR,
          "Plain cards on a warm grey",
          bentoData(
            "plain",
            "Quiet surfaces, the product does the talking.",
            {
              bots: "Four bots in a row, one line of speech each",
              planner: "A real day, cut at the card edge",
              search: "Floating result list",
              agents: "The model picker as it is",
              phone: "Phone cut at the bottom",
            },
            [],
          ),
        ],
        [
          DESIGNER,
          18 * MINUTE,
          "Meadow photo behind every card, bots stand in the grass",
          bentoData(
            "meadow",
            "One photo runs behind all five cards. Copy and screens did not change.",
            {
              bots: "Bots stand in the grass, softer speech cards",
              planner: "Grass overlaps the calendar's bottom edge",
              search: "Result list turns to frosted glass",
              agents: "Picker fades into the field",
              phone: "Flower in front of the phone",
            },
            ["bots", "phone"],
          ),
        ],
      ],
      page(bento),
    ),
  },
  {
    id: "release-flow",
    title: "Release flow",
    projectName: "UpComputer",
    tags: ["release", "workflow"],
    kind: "html",
    archivedAt: null,
    versions: versions(
      [
        [RELEASES, 9 * DAY, "First map of the release", FLOW],
        [RELEASES, 6 * DAY, "Split the smoke tests from the build", FLOW],
        [RELEASES, 4 * DAY, "Added the retry path", FLOW],
        [RELEASES, 2 * DAY, "Notes are drafted before approval", FLOW],
        [RELEASES, 71 * MINUTE, "Added how long each step takes", FLOW],
      ],
      page(releaseFlow),
    ),
  },
  {
    id: "launch-checklist",
    title: "0.0.47 launch checklist",
    projectName: "UpComputer",
    tags: ["release"],
    kind: "markdown",
    archivedAt: null,
    versions: versions(
      [
        [RELEASES, 2 * DAY, "First list"],
        [RELEASES, 22 * HOUR, "Added the phone pairing check"],
        [RELEASES, 3 * HOUR, "Marked the upstream sync as done"],
      ],
      checklist,
    ),
  },
  {
    id: "onboarding-funnel",
    title: "Onboarding funnel, first week",
    projectName: "iOS app",
    tags: ["analytics"],
    kind: "html",
    archivedAt: null,
    versions: versions([[ANALYST, 21 * HOUR, "Refreshed with last week"]], page(channels), 4).map(
      (version) => ({ ...version, data: channelData }),
    ),
  },
  {
    id: "provider-matrix",
    title: "Which provider supports what: images, plans, approvals and side chats",
    projectName: "UpComputer",
    tags: ["research", "providers", "docs"],
    kind: "html",
    archivedAt: null,
    versions: versions([[ANALYST, 2 * DAY, "Added two providers"]], page(channels), 11).map(
      (version) => ({ ...version, data: channelData }),
    ),
  },
  {
    id: "reply-guide",
    title: "Support reply guide",
    projectName: "Marketing site",
    tags: ["copy"],
    kind: "markdown",
    archivedAt: null,
    versions: versions(
      [[SITE_WORKER, 3 * DAY, "Shorter openings"]],
      note("Support reply guide", "Answer the question in the first line. Then say what changed."),
      2,
    ),
  },
  {
    id: "pairing-states",
    title: "Pairing screen states",
    projectName: "iOS app",
    tags: ["design"],
    kind: "html",
    archivedAt: null,
    versions: versions([[DESIGNER, 5 * DAY, "Added the expired code"]], page(bento), 6).map(
      (version) => ({
        ...version,
        data: bentoData(
          "plain",
          "",
          { bots: "", planner: "", search: "", agents: "", phone: "" },
          [],
        ),
      }),
    ),
  },
  {
    id: "weekly-metrics",
    title: "Weekly metrics board",
    projectName: "UpComputer",
    tags: ["growth", "analytics"],
    kind: "html",
    archivedAt: null,
    versions: versions([[GROWTH, 8 * DAY, "Week 50"]], page(channels), 23).map((version) => ({
      ...version,
      data: channelData,
    })),
  },
  {
    id: "pricing-variants",
    title: "Pricing page variants",
    projectName: "Marketing site",
    tags: ["design", "site"],
    kind: "html",
    archivedAt: ago(20 * DAY),
    versions: versions([[DESIGNER, 24 * DAY, "Three plan layouts"]], page(bento), 3).map(
      (version) => ({
        ...version,
        data: bentoData(
          "plain",
          "",
          { bots: "", planner: "", search: "", agents: "", phone: "" },
          [],
        ),
      }),
    ),
  },
];

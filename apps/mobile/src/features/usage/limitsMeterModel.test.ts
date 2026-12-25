import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { ProviderDriverKind } from "@t3tools/contracts/providerInstance";
import { collectLimitPools, type LimitAccount } from "@t3tools/shared/usageLimits";
import { mSource } from "gt-react-native";
import { describe, expect, it } from "vite-plus/test";

import {
  LIMITS_METER_HEIGHT,
  limitsMeterBarHeight,
  limitsMeterGroups,
  limitsMeterSummary,
} from "./limitsMeterModel";

const now = Date.parse("2026-09-03T12:00:00.000Z");
const session = {
  id: "five_hour",
  kind: "session",
  label: "Session",
  windowDurationMins: 300,
  resetsAt: "2026-09-03T14:00:00.000Z",
} as const;
const weekly = {
  id: "seven_day",
  kind: "weekly",
  label: "Weekly",
  windowDurationMins: 7 * 24 * 60,
  resetsAt: "2026-09-06T12:00:00.000Z",
} as const;

function account(
  key: string,
  driver: string,
  used: { readonly session?: number; readonly weekly?: number },
  accentColor?: string,
): LimitAccount {
  return {
    key,
    driver: ProviderDriverKind.make(driver),
    displayName: null,
    email: `${key}@example.com`,
    plan: undefined,
    accentColor,
    environments: [{ environmentId: EnvironmentId.make("env"), label: "Mac" }],
    sourceLabel: null,
    redeem: null,
    limits: {
      checkedAt: "2026-09-03T11:00:00.000Z",
      windows: [
        ...(used.weekly === undefined ? [] : [{ ...weekly, usedPercent: used.weekly }]),
        ...(used.session === undefined ? [] : [{ ...session, usedPercent: used.session }]),
      ],
    },
  };
}

const providerColor = (driver: string) => `color:${driver}`;

describe("limits meter groups", () => {
  it("draws one group per subscription and one bar per window, session before weekly", () => {
    const groups = limitsMeterGroups(
      collectLimitPools(
        [
          account("a", "claudeAgent", { session: 3, weekly: 40 }),
          account("b", "codex", { session: 60 }),
        ],
        now,
      ),
      providerColor,
    );
    expect(
      groups.map((group) => ({
        key: group.key,
        bars: group.bars.map((bar) => [bar.label, bar.remainingPercent]),
      })),
    ).toEqual([
      {
        key: "claudeAgent",
        bars: [
          ["Session", 97],
          ["Weekly", 60],
        ],
      },
      { key: "codex", bars: [["Session", 40]] },
    ]);
  });

  it("colours a one-account pool by its account and a shared pool by its provider", () => {
    const [single] = limitsMeterGroups(
      collectLimitPools([account("a", "codex", { session: 10 }, "#ff0000")], now),
      providerColor,
    );
    expect(single?.color).toBe("#ff0000");
    const [shared] = limitsMeterGroups(
      collectLimitPools(
        [
          account("a", "codex", { session: 10 }, "#ff0000"),
          account("b", "codex", { session: 20 }, "#00ff00"),
        ],
        now,
      ),
      providerColor,
    );
    expect(shared?.color).toBe("color:codex");
    const [plain] = limitsMeterGroups(
      collectLimitPools([account("a", "codex", { session: 10 })], now),
      providerColor,
    );
    expect(plain?.color).toBe("color:codex");
  });

  it("leaves out a subscription with no windows", () => {
    expect(
      limitsMeterGroups(collectLimitPools([account("a", "codex", {})], now), providerColor),
    ).toEqual([]);
  });
});

describe("limits meter bars", () => {
  it("fills the box at 100% and keeps a spent or nearly spent window a dot", () => {
    expect(limitsMeterBarHeight(100, false)).toBe(LIMITS_METER_HEIGHT);
    expect(limitsMeterBarHeight(0, false)).toBe(5);
    expect(limitsMeterBarHeight(4, false)).toBe(5);
    expect(limitsMeterBarHeight(50, false)).toBe(11);
  });

  it("shows the share used when the setting asks for it", () => {
    expect(limitsMeterBarHeight(100, true)).toBe(5);
    expect(limitsMeterBarHeight(0, true)).toBe(LIMITS_METER_HEIGHT);
    expect(limitsMeterBarHeight(75, true)).toBe(6);
  });

  it("stays inside the box for out of range percentages", () => {
    expect(limitsMeterBarHeight(140, false)).toBe(LIMITS_METER_HEIGHT);
    expect(limitsMeterBarHeight(-20, false)).toBe(5);
  });
});

describe("limits meter summary", () => {
  const groups = [
    {
      key: "claudeAgent",
      label: "Claude",
      color: "#000",
      bars: [
        { key: "session:five_hour", label: "Session", remainingPercent: 97 },
        { key: "weekly:seven_day", label: "Weekly", remainingPercent: 60 },
      ],
    },
    {
      key: "codex",
      label: "Codex",
      color: "#000",
      bars: [{ key: "session:five_hour", label: "Session", remainingPercent: 40 }],
    },
  ];

  it("reads each subscription's windows as share left", () => {
    expect(limitsMeterSummary(groups, false, mSource)).toBe(
      "Claude: Session 97% left, Weekly 60% left. Codex: Session 40% left",
    );
  });

  it("reads share used when the setting asks for it", () => {
    expect(limitsMeterSummary(groups, true, mSource)).toBe(
      "Claude: Session 3% used, Weekly 40% used. Codex: Session 60% used",
    );
  });

  it("says nothing while no subscription reports limits", () => {
    expect(limitsMeterSummary([], false, mSource)).toBeNull();
  });
});

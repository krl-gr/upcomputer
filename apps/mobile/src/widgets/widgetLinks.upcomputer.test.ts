import { isValidElement, type ReactNode } from "react";
import { describe, expect, it, vi } from "vite-plus/test";

import { shouldHandleAppLink } from "../lib/appLinking";
import { UPCOMPUTER_APP_LINK_PREFIXES, UPCOMPUTER_APP_SCHEMES } from "../lib/upcomputerAppSchemes";
import type { AgentActivityProps } from "./AgentActivity";

vi.mock("expo-widgets", () => ({
  createLiveActivity: (_name: string, layout: unknown) => layout,
  createWidget: (_name: string, layout: unknown) => layout,
}));
vi.mock("@expo/ui/swift-ui", () => {
  const view = (name: string) => Object.assign(() => null, { displayName: name });
  return {
    HStack: view("HStack"),
    Image: view("Image"),
    Link: view("Link"),
    Spacer: view("Spacer"),
    Text: view("Text"),
    VStack: view("VStack"),
    ZStack: view("ZStack"),
  };
});
vi.mock("@expo/ui/swift-ui/modifiers", () => {
  const names = [
    "accessibilityElement",
    "accessibilityLabel",
    "activityBackgroundTint",
    "buttonStyle",
    "containerBackground",
    "font",
    "foregroundStyle",
    "frame",
    "layoutPriority",
    "lineLimit",
    "minimumScaleFactor",
    "padding",
    "resizable",
    "widgetURL",
  ];
  return Object.fromEntries(names.map((name) => [name, (...args: unknown[]) => ({ name, args })]));
});

const { default: liveActivity } = await import("./AgentActivity");
const { AgentActivityWidget } = await import("./AgentActivityWidget");

const props: AgentActivityProps = {
  title: "Up.computer",
  subtitle: "",
  activeCount: 1,
  updatedAt: "2026-12-16T00:00:00.000Z",
  activities: [
    {
      environmentId: "env-1",
      threadId: "thread-1",
      projectTitle: "Project",
      threadTitle: "Thread",
      modelTitle: "Model",
      phase: "waiting_for_approval",
      status: "Needs approval",
      updatedAt: "2026-12-16T00:00:00.000Z",
      deepLink: "/threads/env-1/thread-1",
    },
  ],
};

function widgetUrls(node: unknown): string[] {
  if (node === null || typeof node !== "object") return [];
  if (Array.isArray(node)) return node.flatMap(widgetUrls);
  if (Object.values(node).some(isValidElement)) return Object.values(node).flatMap(widgetUrls);
  if (!isValidElement<{ destination?: string; modifiers?: unknown[]; children?: ReactNode }>(node))
    return [];
  const own = (node.props.modifiers ?? []).flatMap((modifier) => {
    const { name, args } = modifier as { name: string; args: unknown[] };
    return name === "widgetURL" ? [String(args[0])] : [];
  });
  const link = node.props.destination;
  return [...(link ? [link] : []), ...own, ...widgetUrls(node.props.children)];
}

function layoutUrls(): string[] {
  const render = liveActivity as unknown as (
    props: AgentActivityProps,
    environment: { colorScheme: "dark" },
  ) => unknown;
  return [
    ...widgetUrls(render(props, { colorScheme: "dark" })),
    ...widgetUrls(
      AgentActivityWidget(props, { widgetFamily: "systemMedium", configuration: undefined }),
    ),
  ];
}

describe("widget and Live Activity tap links", () => {
  it("open the thread through the production upcomputer scheme", () => {
    const urls = layoutUrls();
    expect(urls.length).toBeGreaterThan(0);
    for (const url of urls) {
      expect(url).toBe(`${UPCOMPUTER_APP_SCHEMES.production}://threads/env-1/thread-1`);
    }
  });

  it.each(Object.entries(UPCOMPUTER_APP_SCHEMES))(
    "route in the %s build, which registers %s",
    (_variant, scheme) => {
      expect(UPCOMPUTER_APP_LINK_PREFIXES).toContain(`${scheme}://`);
      for (const url of layoutUrls()) {
        expect(UPCOMPUTER_APP_LINK_PREFIXES.some((prefix) => url.startsWith(prefix))).toBe(true);
        expect(shouldHandleAppLink(url, true)).toBe(true);
      }
      expect(shouldHandleAppLink(`${scheme}://`, true)).toBe(false);
    },
  );
});

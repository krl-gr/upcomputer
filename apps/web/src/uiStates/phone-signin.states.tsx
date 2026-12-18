import "../index.css";

import { ProviderDriverKind } from "@t3tools/contracts";
import {
  BarChart3Icon,
  BellIcon,
  BotIcon,
  ChevronDownIcon,
  ListChecksIcon,
  LockIcon,
  MicIcon,
  PanelRightIcon,
  PaperclipIcon,
  PlusIcon,
  SearchIcon,
  SettingsIcon,
  ArrowUpIcon,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { it } from "vite-plus/test";
import { commands } from "vite-plus/test/browser";

import { render } from "../../test/render";
import { ProviderPackageIcon } from "../components/chat/ProviderPackageIcon";
import { AntigravityIcon, ClaudeAI, OpenAI } from "../components/Icons";
import { providerClients } from "../components/settings/providerDriverMeta";
import { Button, InlineButton } from "../components/ui/button";
import { COMPOSER_CARD_CLASS } from "../composerFooter/composerLookStyles";
import { cn } from "../lib/utils";
import { PhoneSignInCard } from "../phoneSignIn/PhoneSignInCard";
import { PhoneSignInRow } from "../phoneSignIn/PhoneSignInRow";
import { PhoneSignInStep } from "../phoneSignIn/PhoneSignInStep";
import type { PhoneSignInMethod, PhoneSignInView } from "../phoneSignIn/phoneSignIn.logic";
import { DEFAULT_THEME_PREFERENCE, applyThemePalette } from "../themePalette";
import "./uiStateSheet";

/*
 * The phone sign-in offer in its three placements, every state of each. Each frame is
 * an iframe, so media queries see the window's size. The pages around the sidebar card
 * and the setup row are stand-ins drawn here. Writes a PNG per frame and per variant.
 */

const METHODS: ReadonlyArray<PhoneSignInMethod> = ["github", "google", "email", "passkey"];
const OFFER: PhoneSignInView = { kind: "offer", methods: METHODS };
const LOADING: PhoneSignInView = { kind: "offer", methods: undefined };
const WAITING: PhoneSignInView = { kind: "waiting", methods: METHODS, method: "google" };
const FAILED: PhoneSignInView = { kind: "failed", methods: METHODS };
const DONE: PhoneSignInView = { kind: "done" };

const noop = () => undefined;

type WindowSize = "wide" | "narrow";
// The dev window, and the smallest window the desktop app allows.
const WINDOW: Record<WindowSize, { readonly width: number; readonly height: number }> = {
  wide: { width: 1100, height: 780 },
  narrow: { width: 400, height: 360 },
};

/** A window of the app: an iframe with the sheet's styles and theme. */
function AppWindow({
  size,
  scale = 1,
  children,
}: {
  readonly size: WindowSize;
  readonly scale?: number;
  readonly children: ReactNode;
}) {
  const [body, setBody] = useState<HTMLElement | null>(null);
  const { width, height } = WINDOW[size];
  return (
    <div
      className="shrink-0 overflow-hidden rounded-lg border border-border"
      style={{ width: width * scale + 2, height: height * scale + 2 }}
    >
      <iframe
        title={size}
        sandbox="allow-same-origin"
        style={{
          width,
          height,
          border: 0,
          display: "block",
          transform: `scale(${scale})`,
          transformOrigin: "top left",
        }}
        ref={(frame) => {
          const frameDocument = frame?.contentDocument;
          if (!frameDocument || frameDocument.body.dataset.ready !== undefined) return;
          frameDocument.body.dataset.ready = "";
          for (const style of document.head.querySelectorAll("style, link[rel='stylesheet']")) {
            frameDocument.head.append(style.cloneNode(true));
          }
          const root = document.documentElement;
          for (const attribute of root.attributes) {
            frameDocument.documentElement.setAttribute(attribute.name, attribute.value);
          }
          frameDocument.body.className = document.body.className;
          setBody(frameDocument.body);
        }}
      />
      {body ? createPortal(children, body) : null}
    </div>
  );
}

const openCodeIcon = providerClients.get(ProviderDriverKind.make("opencode"))?.icon;
const grokIcon = providerClients.get(ProviderDriverKind.make("cursor"))?.icon;

function SetupAgentRow({
  icon,
  name,
  primary = false,
}: {
  readonly icon: ReactNode;
  readonly name: string;
  readonly primary?: boolean;
}) {
  return (
    <div className="flex min-h-10 items-center gap-3 py-1">
      <span className="flex size-5 shrink-0 items-center justify-center text-muted-foreground">
        {icon}
      </span>
      <div className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium text-foreground">{name}</span>
        <div className="text-xs leading-relaxed text-muted-foreground">Not set up</div>
      </div>
      <Button size="sm" variant={primary ? "default" : "outline"}>
        Set up
      </Button>
    </div>
  );
}

/** A stand-in for the agent setup page (`WelcomePage`) with no agent ready. */
function AgentSetupPage({ phone }: { readonly phone?: ReactNode }) {
  return (
    <div className="flex h-dvh min-h-0 min-w-0 flex-col bg-background text-foreground">
      <div className="min-h-0 flex-1 overflow-y-auto scrollbar-gutter-both">
        <div className="mx-auto flex min-h-full w-full max-w-3xl flex-col px-6 pt-12 pb-8 sm:pt-20">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h1 className="text-2xl font-semibold tracking-tight text-foreground">
              Set up your agents.{" "}
              <span className="text-muted-foreground">Install, sign in, paste a code.</span>
            </h1>
            <Button size="sm" variant="outline">
              Set up all
            </Button>
          </div>
          <div className="mt-10 border-t border-border/60">
            <section className="grid gap-x-10 border-b border-border/60 py-4 sm:grid-cols-[6rem_minmax(0,1fr)]">
              <h2 className="text-sm leading-10 text-muted-foreground">Agents</h2>
              <div className="min-w-0">
                <SetupAgentRow icon={<ClaudeAI className="size-[18px]" />} name="Claude" primary />
                <SetupAgentRow
                  icon={<OpenAI className="size-[18px] text-muted-foreground" />}
                  name="Codex"
                />
                <SetupAgentRow
                  icon={<AntigravityIcon className="size-[18px]" />}
                  name="Antigravity"
                />
                <div className="flex min-h-10 w-full items-center gap-3">
                  <span className="flex size-5 shrink-0 items-center justify-center text-muted-foreground">
                    <PlusIcon className="size-4" />
                  </span>
                  <span className="text-sm text-muted-foreground">Add more agents</span>
                  <span className="flex items-center gap-2 opacity-60 grayscale" aria-hidden>
                    {grokIcon ? <ProviderPackageIcon icon={grokIcon} className="size-3.5" /> : null}
                    {openCodeIcon ? (
                      <ProviderPackageIcon icon={openCodeIcon} className="h-3.5 w-auto" />
                    ) : null}
                  </span>
                  <ChevronDownIcon className="ml-auto size-4 text-muted-foreground" />
                </div>
              </div>
            </section>
            {phone}
          </div>
          <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
            <span className="text-sm text-muted-foreground/60">
              Projects · after your first agent is ready
            </span>
            <div className="flex items-center gap-3">
              <InlineButton tone="muted">Start without an agent</InlineButton>
              <Button disabled>Start</Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function SidebarRow({
  icon,
  label,
  selected = false,
}: {
  readonly icon: ReactNode;
  readonly label: string;
  readonly selected?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex h-8 items-center gap-2.5 rounded-lg px-2 text-sm text-sidebar-foreground",
        selected && "bg-foreground/6",
      )}
    >
      <span className="flex size-[18px] shrink-0 items-center justify-center text-muted-foreground [&_svg]:size-[18px]">
        {icon}
      </span>
      <span className="truncate">{label}</span>
    </div>
  );
}

function SidebarHeading({ label }: { readonly label: string }) {
  return (
    <div className="mt-4 flex h-8 items-center gap-1 px-2 text-sm text-muted-foreground">
      {label}
      <ChevronDownIcon className="size-3.5" />
    </div>
  );
}

const TILE = <span className="size-4 rounded-sm bg-foreground/10" />;

/** A stand-in for the app after setup: sidebar, and a chat whose agent has answered. */
function AppPage({
  card,
  sidebarOnly = false,
}: {
  readonly card?: ReactNode;
  readonly sidebarOnly?: boolean;
}) {
  return (
    <div className="flex h-dvh min-h-0 bg-background text-foreground">
      <div
        className={cn(
          "flex min-h-0 shrink-0 flex-col border-r border-sidebar-border bg-sidebar px-2 pt-13 pb-2",
          sidebarOnly ? "w-full" : "w-64",
        )}
      >
        <div className="min-h-0 flex-1 overflow-hidden">
          <SidebarRow icon={<SearchIcon />} label="Search" />
          <SidebarRow icon={<ListChecksIcon />} label="Tasks" />
          <SidebarHeading label="Projects" />
          <SidebarRow icon={TILE} label="All projects" selected />
          <SidebarRow icon={TILE} label="No project" />
          <SidebarRow icon={<PlusIcon />} label="New project" />
          <SidebarHeading label="Bots" />
          <SidebarRow icon={<PlusIcon />} label="New bot" />
          <SidebarHeading label="Threads" />
          <SidebarRow icon={<PlusIcon />} label="New thread" />
          <SidebarRow icon={TILE} label="Set up your agents" selected />
        </div>
        {card ? <div className="pb-2">{card}</div> : null}
        <div className="flex h-9 items-center justify-between px-2 text-muted-foreground [&_svg]:size-[18px]">
          <SettingsIcon />
          <BotIcon />
          <BarChart3Icon />
          <BellIcon />
        </div>
      </div>
      {sidebarOnly ? null : (
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex h-13 shrink-0 items-center gap-2.5 px-5 text-sm">
            {TILE}
            <span className="text-muted-foreground">/</span>
            <span className="font-medium">Set up your agents</span>
            <PanelRightIcon className="ml-auto size-[18px] text-muted-foreground" />
          </div>
          <div className="mx-auto flex min-h-0 w-full max-w-3xl flex-1 flex-col gap-5 px-8 pt-4 text-sm leading-relaxed">
            <p>
              I&apos;m ready to help you set up your agents. Which one do you want to start with?
            </p>
            <p className="max-w-[75%] self-end rounded-2xl bg-secondary px-3.5 py-2">Claude Code</p>
            <p>
              Claude Code is installed and signed in with your Claude subscription. You can pick it
              in the model menu under the message box.
            </p>
          </div>
          <div className="mx-auto w-full max-w-3xl px-6 pb-4">
            <div className={COMPOSER_CARD_CLASS}>
              <div className="px-4 pt-4 text-sm text-muted-foreground/35">
                Ask anything, @tag files/folders, $use skills, or / for commands
              </div>
              <div className="flex items-center gap-3 px-3.5 pt-5 pb-3 text-sm text-(--composer-muted)">
                <PaperclipIcon className="size-4" />
                <span className="h-3 w-px bg-(--composer-separator)" />
                <span>Claude · Opus 5.5</span>
                <span>Default</span>
                <LockIcon className="size-3.5" />
                <MicIcon className="ml-auto size-4" />
                <span className="flex size-8 items-center justify-center rounded-full bg-(--composer-send-idle) text-(--composer-send-foreground)">
                  <ArrowUpIcon className="size-4" />
                </span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

interface Shot {
  readonly id: string;
  readonly caption: string;
  readonly size: WindowSize;
  readonly render: () => ReactNode;
}

const step = (view: PhoneSignInView) => () => (
  <PhoneSignInStep
    view={view}
    place="mac"
    onSignIn={noop}
    onCancel={noop}
    onSkip={noop}
    onContinue={noop}
  />
);

const card = (view: PhoneSignInView, choosing = false) => (
  <PhoneSignInCard
    view={view}
    place="mac"
    defaultChoosing={choosing}
    onSignIn={noop}
    onCancel={noop}
    onDismiss={noop}
  />
);

const row = (view: PhoneSignInView, open = false) => (
  <PhoneSignInRow view={view} place="mac" defaultOpen={open} onSignIn={noop} onCancel={noop} />
);

const VARIANTS: ReadonlyArray<{
  readonly id: string;
  readonly title: string;
  readonly shots: ReadonlyArray<Shot>;
}> = [
  {
    id: "a",
    title: "A · A step before agent setup",
    shots: [
      { id: "1-default", caption: "Default", size: "wide", render: step(OFFER) },
      {
        id: "2-loading",
        caption: "Loading: sign-in service not ready, skip works",
        size: "wide",
        render: step(LOADING),
      },
      {
        id: "3-waiting",
        caption: "Waiting for the browser sign-in",
        size: "wide",
        render: step(WAITING),
      },
      { id: "4-error", caption: "Error", size: "wide", render: step(FAILED) },
      { id: "5-done", caption: "Signed in", size: "wide", render: step(DONE) },
      {
        id: "6-skipped",
        caption: "Skipped, or after Continue: agent setup as today",
        size: "wide",
        render: () => <AgentSetupPage />,
      },
      {
        id: "7-narrow-default",
        caption: "Smallest window: default",
        size: "narrow",
        render: step(OFFER),
      },
      {
        id: "8-narrow-error",
        caption: "Smallest window: error",
        size: "narrow",
        render: step(FAILED),
      },
      {
        id: "9-narrow-done",
        caption: "Smallest window: signed in",
        size: "narrow",
        render: step(DONE),
      },
    ],
  },
  {
    id: "b",
    title: "B · A sidebar card after the first agent answers",
    shots: [
      {
        id: "1-default",
        caption: "Default",
        size: "wide",
        render: () => <AppPage card={card(OFFER)} />,
      },
      {
        id: "2-methods",
        caption: "After Sign in: pick a method",
        size: "wide",
        render: () => <AppPage card={card(OFFER, true)} />,
      },
      {
        id: "3-loading",
        caption: "Loading: sign-in service not ready",
        size: "wide",
        render: () => <AppPage card={card(LOADING, true)} />,
      },
      {
        id: "4-waiting",
        caption: "Waiting for the browser sign-in",
        size: "wide",
        render: () => <AppPage card={card(WAITING, true)} />,
      },
      {
        id: "5-error",
        caption: "Error",
        size: "wide",
        render: () => <AppPage card={card(FAILED)} />,
      },
      {
        id: "6-done",
        caption: "Signed in",
        size: "wide",
        render: () => <AppPage card={card(DONE)} />,
      },
      {
        id: "7-skipped",
        caption: "Not now, or Done: the card is gone",
        size: "wide",
        render: () => <AppPage />,
      },
      {
        id: "8-narrow-default",
        caption: "Smallest window: the sidebar, opened",
        size: "narrow",
        render: () => <AppPage sidebarOnly card={card(OFFER)} />,
      },
      {
        id: "9-narrow-done",
        caption: "Smallest window: signed in",
        size: "narrow",
        render: () => <AppPage sidebarOnly card={card(DONE)} />,
      },
    ],
  },
  {
    id: "c",
    title: "C · A row on the agent setup page",
    shots: [
      {
        id: "1-default",
        caption: "Default",
        size: "wide",
        render: () => <AgentSetupPage phone={row(OFFER)} />,
      },
      {
        id: "2-methods",
        caption: "After Sign in: pick a method",
        size: "wide",
        render: () => <AgentSetupPage phone={row(OFFER, true)} />,
      },
      {
        id: "3-loading",
        caption: "Loading: sign-in service not ready",
        size: "wide",
        render: () => <AgentSetupPage phone={row(LOADING, true)} />,
      },
      {
        id: "4-waiting",
        caption: "Waiting for the browser sign-in",
        size: "wide",
        render: () => <AgentSetupPage phone={row(WAITING)} />,
      },
      {
        id: "5-error",
        caption: "Error",
        size: "wide",
        render: () => <AgentSetupPage phone={row(FAILED)} />,
      },
      {
        id: "6-done",
        caption: "Signed in",
        size: "wide",
        render: () => <AgentSetupPage phone={row(DONE)} />,
      },
      {
        id: "7-done-app",
        caption: "Signed in, Get the app opened",
        size: "wide",
        render: () => <AgentSetupPage phone={row(DONE, true)} />,
      },
      {
        id: "8-narrow-default",
        caption: "Smallest window: default (scrolled to the row)",
        size: "narrow",
        render: () => <AgentSetupPage phone={row(OFFER)} />,
      },
      {
        id: "9-narrow-methods",
        caption: "Smallest window: pick a method",
        size: "narrow",
        render: () => <AgentSetupPage phone={row(OFFER, true)} />,
      },
    ],
  },
];

const THEMES = ["light", "dark"] as const;
const WIDE_SCALE = 0.45;
const NARROW_SCALE = 0.75;

async function settle(host: HTMLElement) {
  await new Promise((resolve) => setTimeout(resolve, 120));
  await document.fonts.ready;
  for (const frame of host.querySelectorAll("iframe")) {
    await frame.contentDocument?.fonts.ready;
    // The narrow setup page is taller than its window: show the offer, not the headline.
    frame.contentDocument
      ?.querySelector("[data-phone-sign-in-row]")
      ?.scrollIntoView({ block: "end" });
  }
  await new Promise((resolve) => setTimeout(resolve, 80));
}

async function capture(fileName: string, ui: ReactNode) {
  const host = document.createElement("div");
  host.className = "inline-block bg-background text-foreground";
  host.dataset.uiStatesSheet = "";
  document.body.append(host);
  await using _screen = await render(ui, { container: host });
  await settle(host);
  await commands.writeUiStatesSheet(fileName);
}

function Overview({
  title,
  shots,
}: {
  readonly title: string;
  readonly shots: ReadonlyArray<Shot>;
}) {
  const cell = (shot: Shot, scale: number) => (
    <figure key={shot.id} className="flex flex-col gap-2">
      <AppWindow size={shot.size} scale={scale}>
        {shot.render()}
      </AppWindow>
      <figcaption className="text-sm text-muted-foreground">{shot.caption}</figcaption>
    </figure>
  );
  return (
    <div className="flex flex-col gap-6 p-6">
      <h1 className="text-lg font-semibold">{title}</h1>
      <div className="grid grid-cols-2 gap-x-5 gap-y-6">
        {shots.filter((shot) => shot.size === "wide").map((shot) => cell(shot, WIDE_SCALE))}
      </div>
      <div className="flex gap-5">
        {shots.filter((shot) => shot.size === "narrow").map((shot) => cell(shot, NARROW_SCALE))}
      </div>
    </div>
  );
}

it("phone-signin", { timeout: 600_000 }, async () => {
  for (const theme of THEMES) {
    applyThemePalette(DEFAULT_THEME_PREFERENCE, theme);
    document.documentElement.classList.toggle("dark", theme === "dark");
    for (const variant of VARIANTS) {
      for (const shot of variant.shots) {
        await capture(
          `phone-signin-${variant.id}-${shot.id}-${theme}`,
          <AppWindow size={shot.size}>{shot.render()}</AppWindow>,
        );
      }
      await capture(
        `phone-signin-${variant.id}-overview-${theme}`,
        <Overview title={variant.title} shots={variant.shots} />,
      );
    }
  }
});

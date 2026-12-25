import "../index.css";

import { ProviderDriverKind } from "@t3tools/contracts/providerInstance";
import { ChevronDownIcon, PlusIcon } from "lucide-react";
import { useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { it } from "vite-plus/test";
import { commands } from "vite-plus/test/browser";

import { render } from "../../test/render";
import { ProviderPackageIcon } from "../components/chat/ProviderPackageIcon";
import { AntigravityIcon, ClaudeAI, OpenAI } from "../components/Icons";
import { providerClients } from "../components/settings/providerDriverMeta";
import { Button, InlineButton } from "../components/ui/button";
import { PhoneSignInStep } from "../phoneSignIn/PhoneSignInStep";
import type {
  PhoneSignInMethod,
  PhoneSignInPlace,
  PhoneSignInView,
} from "../phoneSignIn/phoneSignIn.logic";
import { DEFAULT_THEME_PREFERENCE, applyThemePalette } from "../themePalette";
import "./uiStateSheet";

/*
 * The phone sign-in step of first-run setup, every state. Each frame is an iframe, so
 * media queries see the window's size. The agent setup page behind "skipped" is a
 * stand-in drawn here. Writes a PNG per frame and an overview.
 */

const METHODS: ReadonlyArray<PhoneSignInMethod> = ["github", "google", "email", "passkey"];
const OFFER: PhoneSignInView = { kind: "offer", methods: METHODS };
const LOADING: PhoneSignInView = { kind: "loading", methods: METHODS };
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
function AgentSetupPage() {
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

interface Shot {
  readonly id: string;
  readonly caption: string;
  readonly size: WindowSize;
  readonly render: () => ReactNode;
}

const step =
  (view: PhoneSignInView, place: PhoneSignInPlace = "mac") =>
  () => (
    <PhoneSignInStep
      view={view}
      place={place}
      onSignIn={noop}
      onCancel={noop}
      onSkip={noop}
      onContinue={noop}
    />
  );

const VARIANTS: ReadonlyArray<{
  readonly id: string;
  readonly title: string;
  readonly shots: ReadonlyArray<Shot>;
}> = [
  {
    id: "a",
    title: "The phone sign-in step before agent setup",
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
        caption: "Skipped, or after Continue: agent setup (stand-in)",
        size: "wide",
        render: () => <AgentSetupPage />,
      },
      {
        id: "7-windows-linux",
        caption: "Windows and Linux: this computer",
        size: "wide",
        render: step(OFFER, "computer"),
      },
      {
        id: "8-narrow-default",
        caption: "Smallest window: default",
        size: "narrow",
        render: step(OFFER),
      },
      {
        id: "9-narrow-error",
        caption: "Smallest window: error",
        size: "narrow",
        render: step(FAILED),
      },
      {
        id: "10-narrow-done",
        caption: "Smallest window: signed in",
        size: "narrow",
        render: step(DONE),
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

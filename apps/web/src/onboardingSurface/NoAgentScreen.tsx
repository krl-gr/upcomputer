import type { ExecutionEnvironmentPlatformOs } from "@t3tools/contracts/environment";
import { ProviderDriverKind } from "@t3tools/contracts/providerInstance";
import { useGT, useMessages } from "gt-react";
import { CheckIcon, ChevronRightIcon, CopyIcon, PlugIcon } from "lucide-react";
import { useState, type CSSProperties, type ReactNode } from "react";

import { AntigravityIcon, ClaudeAI, OpenAI } from "../components/Icons";
import { ProviderPackageIcon } from "../components/chat/ProviderPackageIcon";
import hermesLogo from "../components/mcp/logos/hermes.png";
import { providerClients } from "../components/settings/providerDriverMeta";
import { Spinner } from "../components/ui/spinner";
import { isElectron } from "../env";
import { useCopyToClipboard } from "../hooks/useCopyToClipboard";
import { cn } from "../lib/utils";
import { NO_AGENT_COPY } from "./noAgentScreenCopy";
import type { NoAgentScreenPlace } from "./upComputerOnboarding.logic";
import { noAgentSetupPrompt } from "./noAgentSetupPrompt";

const COPIED_NOTE_MS = 4_000;

const openCodeIcon = providerClients.get(ProviderDriverKind.make("opencode"))?.icon;
// Grok runs as Grok Build, on the cursor driver.
const grokIcon = providerClients.get(ProviderDriverKind.make("cursor"))?.icon;

/**
 * A new user's first screen when no coding agent is on the Mac: three ways to
 * get one, and nothing installs before they pick. Presentational: the caller owns
 * the install, which the chat shows, and its events.
 */
export function NoAgentScreen(props: OfferProps) {
  const m = useMessages();
  return (
    <main
      className="fixed inset-0 z-50 flex flex-col bg-background text-foreground"
      data-no-agent-screen
    >
      {/* The desktop window only moves where CSS opts in, so keep a titlebar strip. */}
      {isElectron ? (
        <div className="drag-region h-(--workspace-topbar-height) shrink-0" aria-hidden />
      ) : null}
      <div className="flex min-h-0 flex-1 items-center-safe justify-center overflow-y-auto scrollbar-gutter-both px-4 py-8 [@media(max-height:34rem)]:py-2 sm:px-6">
        <section className="w-full max-w-lg text-center" aria-labelledby="no-agent-screen-title">
          {/* A short window drops the picture so the three cards stay in view. */}
          <div className="mb-8 [@media(max-height:42rem)]:hidden">
            <AgentIconStack />
          </div>

          <h1
            id="no-agent-screen-title"
            className="text-2xl font-semibold tracking-tight text-foreground [@media(max-height:34rem)]:text-xl"
          >
            {m(NO_AGENT_COPY.offer.title)}
          </h1>
          <Offer {...props} />
        </section>
      </div>
    </main>
  );
}

interface OfferProps {
  readonly place: NoAgentScreenPlace;
  /** The system the agent gets installed on, for the prompt the second card copies. */
  readonly os: ExecutionEnvironmentPlatformOs | null;
  /** OpenCode works already: the install card offers it as ready to use. */
  readonly freeAgentReady: boolean;
  readonly onInstall: () => void;
  readonly onSetUpMyself: () => void;
  readonly onCopyPrompt: () => void;
}

function Offer({ place, os, freeAgentReady, onInstall, onSetUpMyself, onCopyPrompt }: OfferProps) {
  const m = useMessages();
  const { copyToClipboard, isCopied: copied } = useCopyToClipboard<void>({
    timeout: COPIED_NOTE_MS,
    onCopy: onCopyPrompt,
  });
  const copy = NO_AGENT_COPY.offer;
  // A click that leaves the screen shows its spinner first: the app behind it can take seconds to draw.
  const [leaving, setLeaving] = useState<"install" | "setup-myself" | null>(null);
  const leave = (action: "install" | "setup-myself", run: () => void) => {
    if (leaving !== null) return;
    setLeaving(action);
    requestAnimationFrame(() => window.setTimeout(run, 0));
  };
  return (
    <>
      {/* The smallest window drops the intro, so all three cards fit at a readable size. */}
      <p className="mt-3 text-base leading-relaxed text-muted-foreground [@media(max-height:28rem)]:hidden [@media(max-height:34rem)]:mt-1.5 [@media(max-height:34rem)]:text-sm [@media(max-height:34rem)]:leading-snug">
        {m(place.kind === "remote" ? copy.intro.remote(place.name) : copy.intro[place.kind])}
      </p>

      {/* Equal rows: the cards keep one shape, and a state change never moves the block. */}
      <div className="mt-7 grid auto-rows-fr gap-2.5 text-left [@media(max-height:34rem)]:mt-3 [@media(max-height:34rem)]:gap-2">
        <OptionCard
          action="install"
          track="onboarding.no_agent.install"
          onClick={() => leave("install", onInstall)}
          pending={leaving === "install"}
          icon={
            openCodeIcon ? <ProviderPackageIcon icon={openCodeIcon} className="h-5 w-auto" /> : null
          }
          title={m(freeAgentReady ? copy.readyTitle : copy.installTitle)}
          tag={m(freeAgentReady ? copy.readyTag : copy.installTag)}
          tagTone={freeAgentReady ? "success" : "muted"}
          description={m(freeAgentReady ? copy.readyDescription : copy.installDescription)}
        />
        <OptionCard
          action="copy-prompt"
          track="onboarding.no_agent.copy_prompt"
          onClick={() => copyToClipboard(noAgentSetupPrompt(os), undefined)}
          icon={
            copied ? (
              <CheckIcon className="size-5 text-success-foreground" />
            ) : (
              <CopyIcon className="size-4.5 text-muted-foreground" />
            )
          }
          title={m(copy.askTitle)}
          description={
            copied ? <span role="status">{m(copy.askCopied)}</span> : m(copy.askDescription)
          }
        />
        <OptionCard
          action="setup-myself"
          track="onboarding.no_agent.setup_myself"
          onClick={() => leave("setup-myself", onSetUpMyself)}
          pending={leaving === "setup-myself"}
          icon={<PlugIcon className="size-4.5 text-muted-foreground" />}
          title={m(copy.setupTitle)}
          description={m(copy.setupDescription)}
        />
      </div>
    </>
  );
}

/** One choice: the whole card is the button. */
function OptionCard({
  action,
  track,
  onClick,
  pending = false,
  icon,
  title,
  tag,
  tagTone = "muted",
  description,
}: {
  readonly action: string;
  readonly track: string;
  readonly onClick: () => void;
  /** The click is on its way: a spinner replaces the arrow. */
  readonly pending?: boolean;
  readonly icon: ReactNode;
  readonly title: string;
  readonly tag?: string;
  readonly tagTone?: "muted" | "success";
  readonly description: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-busy={pending || undefined}
      className="group flex w-full cursor-pointer items-center gap-3.5 rounded-xl border border-border px-4 py-3.5 text-left text-foreground outline-none hover:border-foreground/25 hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset [@media(max-height:34rem)]:gap-3 [@media(max-height:34rem)]:px-3 [@media(max-height:34rem)]:py-2"
      onClick={onClick}
      data-no-agent-action={action}
      data-track={track}
    >
      <span className="flex size-5 shrink-0 items-center justify-center" aria-hidden>
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-base leading-snug [@media(max-height:34rem)]:text-sm">
          <span className="font-medium">{title}</span>
          {tag ? (
            <span
              className={cn(
                "ml-2",
                tagTone === "success" ? "text-success-foreground" : "text-muted-foreground",
              )}
            >
              {tag}
            </span>
          ) : null}
        </span>
        {/* The smallest text on the screen: nothing here goes under it. */}
        <span className="mt-0.5 block text-sm leading-snug text-muted-foreground [@media(max-height:34rem)]:mt-0">
          {description}
        </span>
      </span>
      {pending ? (
        <Spinner size="md" tone="muted" className="shrink-0" />
      ) : (
        <ChevronRightIcon
          className="size-4.5 shrink-0 text-muted-foreground opacity-70 transition-transform group-hover:translate-x-0.5"
          aria-hidden
        />
      )}
    </button>
  );
}

/*
 * The agents Up.computer works with, as a loose stack of app tiles: each tile
 * leans a little and overlaps the next, so it reads as one picture, not a row
 * of icons. Static: nothing here repaints.
 */
const TILES: ReadonlyArray<{
  readonly name: string;
  readonly rotate: number;
  readonly lift: number;
  readonly mark: ReactNode;
}> = [
  { name: "Claude Code", rotate: -9, lift: 5, mark: <ClaudeAI className="size-7" /> },
  {
    name: "Codex",
    rotate: 5,
    lift: -4,
    mark: <OpenAI className="size-[29px] text-black dark:text-white" />,
  },
  { name: "Antigravity", rotate: -4, lift: 3, mark: <AntigravityIcon className="size-8" /> },
  {
    name: "Grok Build",
    rotate: 7,
    lift: -5,
    mark: grokIcon ? <ProviderPackageIcon icon={grokIcon} className="size-[29px]" /> : null,
  },
  {
    name: "OpenCode",
    rotate: -6,
    lift: 2,
    mark: openCodeIcon ? <ProviderPackageIcon icon={openCodeIcon} className="h-7 w-auto" /> : null,
  },
  {
    name: "Hermes",
    rotate: 8,
    lift: -3,
    mark: <img src={hermesLogo} alt="" className="size-full rounded-[inherit] object-cover" />,
  },
];

function AgentIconStack() {
  const gt = useGT();
  return (
    <div
      className="flex h-[4.5rem] items-center justify-center"
      role="img"
      aria-label={gt`Claude Code, Codex, Antigravity, Grok Build, OpenCode and Hermes`}
    >
      {TILES.map((tile, index) => (
        <span
          key={tile.name}
          className="flex size-14 shrink-0 rotate-(--tile-rotate) translate-y-(--tile-lift) items-center justify-center rounded-2xl border border-black/8 bg-white shadow-lg shadow-black/8 not-first:-ml-2.5 dark:border-white/10 dark:bg-secondary dark:shadow-black/40"
          style={
            {
              "--tile-rotate": `${tile.rotate}deg`,
              "--tile-lift": `${tile.lift}px`,
              zIndex: index,
            } as CSSProperties
          }
        >
          {tile.mark}
        </span>
      ))}
    </div>
  );
}

import { useEffect, useEffectEvent, useRef, useState } from "react";

import { AssistantMessageMarkdown } from "../../../../../apps/web/src/components/chat/AssistantMessageMarkdown.tsx";
import { useHtmlRenderTheme } from "../../../../../apps/web/src/hooks/useHtmlRenderTheme.ts";
import { FLOATING_ACTIONS_CLEARANCE_CLASS } from "../../ui/FloatingActions.tsx";
import type { Artifact, ArtifactVersion } from "../model.ts";
import bridge from "../prototype/documents/bridge.js?raw";
import { readPageState, savePageState } from "../prototype/store.ts";

const ASSETS = Object.fromEntries(
  Object.entries(
    import.meta.glob<string>("../prototype/assets/*.webp", {
      eager: true,
      query: "?url",
      import: "default",
    }),
  ).map(([path, url]) => [
    path.replace(/^.*\/|\.webp$/g, ""),
    // The frame has an origin of its own, so a path alone would not resolve there.
    new URL(url, window.location.origin).href,
  ]),
);

/** What the person clicked in the page while annotating, in the frame's own coordinates. */
export interface ArtifactPick {
  readonly label: string;
  readonly text: string;
  readonly html: string;
  readonly tag: string;
  readonly rect: {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
  };
}

export interface ArtifactFrameProps {
  readonly artifact: Artifact;
  readonly version: ArtifactVersion;
  readonly annotating?: boolean;
  readonly onPick?: (pick: ArtifactPick) => void;
  /** Compare keeps both sides at the same place: the shared offset and who moved it. */
  readonly scrollTop?: number;
  readonly onScroll?: (top: number) => void;
  readonly onEscape?: () => void;
  /** Height the app's floating controls cover along the whole bottom edge, not just its corner. */
  readonly insetBottom?: number;
}

/** The menu button's 40px and a gap: the page leaves this free after its last line. */
const CORNER_INSET = "52px";

/** One version of an artifact: its page in a sandboxed frame, or its Markdown. */
export function ArtifactFrame(props: ArtifactFrameProps) {
  if (props.artifact.kind === "markdown") {
    return (
      <div className="min-h-0 flex-1 overflow-y-auto scrollbar-gutter-both">
        <AssistantMessageMarkdown
          text={props.version.content}
          cwd={undefined}
          className={`mx-auto max-w-3xl px-5 pt-5 text-sm leading-relaxed text-foreground ${FLOATING_ACTIONS_CLEARANCE_CLASS}`}
        />
      </div>
    );
  }
  return <HtmlFrame key={`${props.artifact.id}@${props.version.number}`} {...props} />;
}

function HtmlFrame(props: ArtifactFrameProps) {
  const { artifact, version, annotating = false, scrollTop } = props;
  const frame = useRef<HTMLIFrameElement>(null);
  const appTheme = useHtmlRenderTheme();
  const theme = {
    ...appTheme,
    variables: {
      ...appTheme.variables,
      "--inset-bottom": `${props.insetBottom ?? 0}px`,
      "--inset-corner": CORNER_INSET,
    },
  };
  const send = useEffectEvent((message: Record<string, unknown>) =>
    frame.current?.contentWindow?.postMessage(message, "*"),
  );
  // Built once per version: a new theme or state reaches the running page as a message.
  const [document] = useState(() => {
    const boot = JSON.stringify({
      version: version.number,
      data: version.data ?? null,
      state: readPageState(`${artifact.id}@${version.number}`) ?? {},
      assets: ASSETS,
      theme,
    }).replaceAll("<", "\\u003c");
    return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><script>${bridge.replace("__ARTIFACT__", () => boot)}</script></head><body>${version.content}</body></html>`;
  });
  const onMessage = useEffectEvent((event: MessageEvent) => {
    if (event.source !== frame.current?.contentWindow) return;
    const message = event.data as { upArtifact?: string } & Record<string, unknown>;
    if (message.upArtifact === "ready") {
      send({ upArtifact: "theme", theme });
      send({ upArtifact: "annotate", on: annotating });
    }
    if (message.upArtifact === "state") {
      savePageState(`${artifact.id}@${version.number}`, message.state as Record<string, unknown>);
    }
    if (message.upArtifact === "pick") props.onPick?.(message as unknown as ArtifactPick);
    if (message.upArtifact === "escape") props.onEscape?.();
    if (message.upArtifact === "scroll") props.onScroll?.(message.top as number);
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the frame talks to the app through window messages
  useEffect(() => {
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the running page takes the theme as a message
  useEffect(() => send({ upArtifact: "theme", theme }), [theme]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the running page draws its own outlines
  useEffect(() => send({ upArtifact: "annotate", on: annotating }), [annotating]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the running page owns its scroll position
  useEffect(() => {
    if (scrollTop !== undefined) send({ upArtifact: "scroll", top: scrollTop });
  }, [scrollTop]);
  return (
    <iframe
      ref={frame}
      title={`${artifact.title} v${version.number}`}
      sandbox="allow-scripts"
      srcDoc={document}
      className="block min-h-0 w-full flex-1 border-0 bg-background"
    />
  );
}

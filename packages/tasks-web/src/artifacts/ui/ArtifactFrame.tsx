import { useEffect, useEffectEvent, useRef, useState } from "react";
import { artifactDocument, inlineArtifactAssets } from "@t3tools/tasks-contracts/artifactDocument";
import type { ArtifactPage } from "@t3tools/tasks-client/artifacts/artifactStore";
import { type ArtifactKind, ArtifactStateInput } from "@t3tools/tasks-contracts/v1";
import * as Schema from "effect/Schema";

import { AssistantMessageMarkdown } from "../../../../../apps/web/src/components/chat/AssistantMessageMarkdown.tsx";
import { useHtmlRenderTheme } from "../../../../../apps/web/src/hooks/useHtmlRenderTheme.ts";
import { FLOATING_ACTIONS_CLEARANCE_CLASS } from "../../ui/FloatingActions.tsx";

/** What the person clicked in the page while annotating, in the frame's own coordinates. */
export interface ArtifactPick {
  readonly label: string;
  readonly selector: string;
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
  readonly title: string;
  readonly kind: ArtifactKind;
  readonly page: ArtifactPage;
  readonly annotating: boolean;
  readonly onState: (patch: ArtifactStateInput["patch"]) => void;
  /** The person followed a link in the page. */
  readonly onLink: (href: string) => void;
  readonly onPick: (pick: ArtifactPick) => void;
  readonly onEscape: () => void;
}

/** The menu button's 40px and a gap: the page leaves this free after its last line. */
const CORNER_INSET = "52px";

/** One version of an artifact: its page in a sandboxed frame, or its Markdown. */
export function ArtifactFrame(props: ArtifactFrameProps) {
  const { page } = props;
  if (props.kind === "markdown") {
    return (
      <div className="min-h-0 flex-1 overflow-y-auto scrollbar-gutter-both">
        <AssistantMessageMarkdown
          text={inlineArtifactAssets(page.version.content, page.assets)}
          cwd={undefined}
          className={`mx-auto max-w-3xl px-5 pt-5 text-sm leading-relaxed text-foreground ${FLOATING_ACTIONS_CLEARANCE_CLASS}`}
        />
      </div>
    );
  }
  // A running page keeps its own state, so only another version makes another frame.
  return <HtmlFrame key={page.version.version} {...props} />;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isPatch = Schema.is(ArtifactStateInput.fields.patch);

const text = (value: unknown, limit: number) =>
  typeof value === "string" ? value.slice(0, limit) : "";
const number = (value: unknown) =>
  typeof value === "number" && Number.isFinite(value) ? value : 0;

/** Reads a pick as data from the page, which may send anything. */
function readPick(message: Record<string, unknown>): ArtifactPick {
  const rect = isRecord(message.rect) ? message.rect : {};
  return {
    label: text(message.label, 200),
    selector: text(message.selector, 500),
    html: text(message.html, 600),
    tag: text(message.tag, 40) || "element",
    rect: {
      x: number(rect.x),
      y: number(rect.y),
      width: number(rect.width),
      height: number(rect.height),
    },
  };
}

function HtmlFrame(props: ArtifactFrameProps) {
  const { page, annotating } = props;
  const frame = useRef<HTMLIFrameElement>(null);
  const appTheme = useHtmlRenderTheme();
  const theme = {
    ...appTheme,
    variables: { ...appTheme.variables, "--inset-corner": CORNER_INSET },
  };
  // Built once per version: a new theme reaches the running page as a message.
  const [document] = useState(() =>
    artifactDocument({
      version: page.version.version,
      content: page.version.content,
      data: page.version.data,
      state: page.version.state,
      assets: page.assets,
      theme,
    }),
  );
  /** The page itself: the outer document only holds the policy it runs under. */
  const pageWindow = () => {
    const outer = frame.current?.contentWindow;
    // Another origin's window throws for a frame it does not have yet.
    return outer && outer.length > 0 ? outer.frames[0] : undefined;
  };
  const send = useEffectEvent((message: Record<string, unknown>) =>
    pageWindow()?.postMessage(message, "*"),
  );
  const onMessage = useEffectEvent((event: MessageEvent<unknown>) => {
    if (event.source === null || event.source !== pageWindow() || !isRecord(event.data)) return;
    const message = event.data;
    switch (message.upArtifact) {
      case "ready":
        send({ upArtifact: "theme", theme });
        send({ upArtifact: "annotate", on: annotating });
        return;
      case "state":
        if (isPatch(message.patch)) props.onState(message.patch);
        return;
      case "pick":
        if (annotating) props.onPick(readPick(message));
        return;
      case "escape":
        props.onEscape();
        return;
      case "link":
        // A script could ask for this on its own; a person's click leaves the focus in the page.
        if (
          typeof message.href === "string" &&
          window.document.activeElement === frame.current &&
          navigator.userActivation.isActive
        )
          props.onLink(message.href);
    }
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the frame talks to the app through window messages
  useEffect(() => {
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);
  const themeJson = JSON.stringify(theme);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the running page takes the theme as a message
  useEffect(() => send({ upArtifact: "theme", theme: JSON.parse(themeJson) }), [themeJson]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the running page draws its own outlines
  useEffect(() => send({ upArtifact: "annotate", on: annotating }), [annotating]);
  return (
    <iframe
      ref={frame}
      title={props.title}
      // Never `allow-same-origin`: the page must stay a stranger to the app.
      sandbox="allow-scripts"
      referrerPolicy="no-referrer"
      srcDoc={document}
      className="block min-h-0 w-full flex-1 border-0 bg-background"
    />
  );
}

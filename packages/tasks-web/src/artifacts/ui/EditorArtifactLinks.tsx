import { type ReactNode, useRef, useState } from "react";
import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { parseTaskLinkHref } from "@t3tools/shared/taskLinks";
import { type ArtifactLink, parseArtifactHref } from "@t3tools/tasks-contracts/v1";

import { ThreadHoverCardPopup } from "../../../../../apps/web/src/components/ThreadHoverCard.tsx";
import { Tooltip } from "../../../../../apps/web/src/components/ui/tooltip.tsx";
import { useArtifact } from "../artifactData.ts";
import { ArtifactHoverCard } from "./ArtifactLinkChip.tsx";
import { useOpenTask } from "../../ui/openTask.ts";
import { useOpenArtifact } from "./openArtifact.ts";

const HOVER_DELAY_MS = 350;

interface LinkAt {
  readonly anchor: HTMLElement;
  readonly link: ArtifactLink;
}

const anchorAt = (target: EventTarget) =>
  target instanceof Element ? target.closest<HTMLElement>("a[href]") : null;

function linkAt(target: EventTarget): LinkAt | null {
  const anchor = anchorAt(target);
  const link = anchor && parseArtifactHref(anchor.getAttribute("href") ?? "");
  return anchor && link ? { anchor, link } : null;
}

/**
 * Artifact links in an editor's text, which draws its own `<a>`: a click opens the artifact, as
 * the chip in a reply does, and hovering shows the same card. A task link opens its task.
 */
export function EditorArtifactLinks(props: {
  readonly environmentId: EnvironmentId | undefined;
  readonly children: ReactNode;
}) {
  const { environmentId } = props;
  const { open } = useOpenArtifact();
  const openTask = useOpenTask();
  const [hovered, setHovered] = useState<LinkAt | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const hover = (next: LinkAt | null) => {
    clearTimeout(timer.current);
    if (next === null) setHovered(null);
    else timer.current = setTimeout(() => setHovered(next), HOVER_DELAY_MS);
  };
  if (environmentId === undefined) return <div>{props.children}</div>;
  return (
    <div
      ref={() => () => clearTimeout(timer.current)}
      onClick={(event) => {
        // The end of a drag over the link selects its text.
        if (window.getSelection()?.isCollapsed === false) return;
        const task = parseTaskLinkHref(anchorAt(event.target)?.getAttribute("href") ?? "");
        if (task) return openTask.open(EnvironmentId.make(task.environmentId), task.taskId);
        const found = linkAt(event.target);
        if (!found) return;
        hover(null);
        open({ environmentId, ...found.link });
      }}
      onMouseOver={(event) => {
        const found = linkAt(event.target);
        if (found?.anchor !== hovered?.anchor) hover(found);
      }}
      onMouseLeave={() => hover(null)}
    >
      {props.children}
      {hovered ? <HoverCard environmentId={environmentId} at={hovered} /> : null}
    </div>
  );
}

function HoverCard(props: { readonly environmentId: EnvironmentId; readonly at: LinkAt }) {
  const { anchor, link } = props.at;
  const { artifact } = useArtifact({ environmentId: props.environmentId, ...link });
  return artifact ? (
    <Tooltip open>
      <ThreadHoverCardPopup side="top" anchor={anchor}>
        <ArtifactHoverCard artifact={artifact} version={link.version} />
      </ThreadHoverCardPopup>
    </Tooltip>
  ) : null;
}

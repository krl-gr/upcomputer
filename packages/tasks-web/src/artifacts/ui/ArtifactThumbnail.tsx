import { useState } from "react";
import { FileTextIcon, ShapesIcon } from "lucide-react";
import { inlineArtifactAssets } from "@t3tools/tasks-contracts/artifactDocument";

import { AssistantMessageMarkdown } from "../../../../../apps/web/src/components/chat/AssistantMessageMarkdown.tsx";
import { useTheme } from "../../../../../apps/web/src/hooks/useTheme.ts";
import {
  type ScopedArtifact,
  useArtifactPage,
  useArtifactPicture,
  useLastValue,
} from "../artifactData.ts";

/** What a thumbnail shows: the top of the page as it looks 480px wide. */
const PAGE_WIDTH = 480;
const PAGE_HEIGHT = 640;
/** More text than fits the card is never seen, so it is not rendered. */
const MARKDOWN_LIMIT = 900;

/**
 * A still picture of the artifact's latest version, never a live page. It loads once the card
 * comes near the screen; the picture of the version before stays until the new one is there.
 */
export function ArtifactThumbnail(props: { readonly artifact: ScopedArtifact }) {
  const [near, setNear] = useState(false);
  return (
    <span
      className="block size-full"
      ref={(element) => {
        if (!element || near) return;
        const observer = new IntersectionObserver(
          (entries) => {
            if (entries.some((entry) => entry.isIntersecting)) setNear(true);
          },
          { rootMargin: "240px" },
        );
        observer.observe(element);
        return () => observer.disconnect();
      }}
    >
      {!near ? null : props.artifact.kind === "markdown" ? (
        <MarkdownPicture artifact={props.artifact} />
      ) : (
        <PagePicture artifact={props.artifact} />
      )}
    </span>
  );
}

function PagePicture({ artifact }: { readonly artifact: ScopedArtifact }) {
  const { resolvedTheme } = useTheme();
  const loaded = useArtifactPicture({
    environmentId: artifact.environmentId,
    id: artifact.id,
    version: artifact.currentVersion,
    theme: resolvedTheme,
  });
  const picture = useLastValue(loaded?.value);
  if (picture === undefined) return loaded?.failed ? <Placeholder icon={ShapesIcon} /> : null;
  return (
    <img
      src={picture}
      alt=""
      width={PAGE_WIDTH}
      height={PAGE_HEIGHT}
      decoding="async"
      draggable={false}
      className="block h-auto w-full"
    />
  );
}

function MarkdownPicture({ artifact }: { readonly artifact: ScopedArtifact }) {
  const loaded = useArtifactPage({
    environmentId: artifact.environmentId,
    id: artifact.id,
    version: artifact.currentVersion,
  });
  const page = useLastValue(loaded?.value);
  if (page === undefined) return loaded?.failed ? <Placeholder icon={FileTextIcon} /> : null;
  return (
    <svg viewBox={`0 0 ${PAGE_WIDTH} ${PAGE_HEIGHT}`} className="block w-full" aria-hidden>
      <foreignObject width={PAGE_WIDTH} height={PAGE_HEIGHT}>
        {/* Links and checkboxes in the miniature are part of the picture. */}
        <div className="px-9 pt-8 text-foreground [&_button]:hidden" inert>
          <p className="mb-4 text-2xl leading-8 font-semibold tracking-tight">{artifact.title}</p>
          <AssistantMessageMarkdown
            text={inlineArtifactAssets(page.version.content.slice(0, MARKDOWN_LIMIT), page.assets)}
            cwd={undefined}
            className="text-base leading-relaxed"
          />
        </div>
      </foreignObject>
    </svg>
  );
}

/** When the picture could not be made, as while the server has no browser yet. */
function Placeholder(props: { readonly icon: typeof ShapesIcon }) {
  return (
    <span className="grid aspect-[4/3] place-items-center text-muted-foreground/50">
      <props.icon aria-hidden className="size-6" strokeWidth={1.5} />
    </span>
  );
}

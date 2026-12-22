import { FileTextIcon, ShapesIcon } from "lucide-react";

import { AssistantMessageMarkdown } from "../../../../../apps/web/src/components/chat/AssistantMessageMarkdown.tsx";
import { useTheme } from "../../../../../apps/web/src/hooks/useTheme.ts";
import { type Artifact, currentVersion } from "../model.ts";

/** What a thumbnail shows: the top of the page as it looks 480px wide. */
const PAGE_WIDTH = 480;
const PAGE_HEIGHT = 640;
/** More text than fits the card is never seen, so it is not rendered. */
const MARKDOWN_LIMIT = 900;

// The real feature captures one picture per version and theme when the version is written, and
// serves it from the cache. The prototype ships the pictures `thumbnails.mjs` took the same way.
const PICTURES = Object.fromEntries(
  Object.entries(
    import.meta.glob<string>("../prototype/thumbnails/*.webp", {
      eager: true,
      query: "?url",
      import: "default",
    }),
  ).map(([path, url]) => [path.replace(/^.*\/|\.webp$/g, ""), url]),
);

/** A still picture of the artifact's latest version, never a live page. */
export function ArtifactThumbnail(props: { readonly artifact: Artifact }) {
  const { resolvedTheme } = useTheme();
  const { artifact } = props;
  if (artifact.kind === "markdown") {
    return (
      <svg viewBox={`0 0 ${PAGE_WIDTH} ${PAGE_HEIGHT}`} className="block w-full" aria-hidden>
        <foreignObject width={PAGE_WIDTH} height={PAGE_HEIGHT}>
          {/* Links and checkboxes in the miniature are part of the picture. */}
          <div className="px-9 pt-8 text-foreground" inert>
            <p className="mb-4 text-2xl leading-8 font-semibold tracking-tight">{artifact.title}</p>
            <AssistantMessageMarkdown
              text={currentVersion(artifact).content.slice(0, MARKDOWN_LIMIT)}
              cwd={undefined}
              className="text-base leading-relaxed"
            />
          </div>
        </foreignObject>
      </svg>
    );
  }
  const picture = PICTURES[`${artifact.id}-${resolvedTheme}`];
  return picture ? (
    <img
      src={picture}
      alt=""
      width={PAGE_WIDTH}
      height={PAGE_HEIGHT}
      loading="lazy"
      decoding="async"
      draggable={false}
      className="block h-auto w-full"
    />
  ) : (
    <ArtifactThumbnailPlaceholder kind={artifact.kind} />
  );
}

/** Before the first capture is ready, or when it failed. */
export function ArtifactThumbnailPlaceholder(props: { readonly kind: Artifact["kind"] }) {
  const Icon = props.kind === "markdown" ? FileTextIcon : ShapesIcon;
  return (
    <span className="grid aspect-[4/3] place-items-center text-muted-foreground/50">
      <Icon aria-hidden className="size-6" strokeWidth={1.5} />
    </span>
  );
}

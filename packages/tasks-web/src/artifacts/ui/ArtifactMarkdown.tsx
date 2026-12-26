import type { ArtifactPage } from "@t3tools/tasks-client/artifacts/artifactStore";
import { inlineArtifactAssets } from "@t3tools/tasks-contracts/artifactDocument";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";

import { AssistantMessageMarkdown } from "../../../../../apps/web/src/components/chat/AssistantMessageMarkdown.tsx";
import { HostImageUrlContext } from "../../../../../apps/web/src/components/chat/hostImageUrl.ts";

/** Stands for the version's own files in its Markdown; nothing is read from this path. */
const FILES_ROOT = "/artifact-files/";

/**
 * A Markdown artifact, as a reply shows it. Chat Markdown takes no `data:` image from its text, so
 * a bundled image is a path there, and its bytes come from here. Other host paths show no image.
 */
export function ArtifactMarkdown(props: {
  readonly environmentId: EnvironmentId;
  readonly page: ArtifactPage;
  /** Shows only the start, as in a picture of the document. */
  readonly limit?: number;
  readonly className: string;
}) {
  const { assets, version } = props.page;
  const paths = Object.fromEntries(
    Object.entries(assets).flatMap(([name, url]) =>
      url.startsWith("data:image/") ? [[name, FILES_ROOT + name]] : [],
    ),
  );
  return (
    <HostImageUrlContext
      value={(path) =>
        (path.startsWith(FILES_ROOT) ? assets[path.slice(FILES_ROOT.length)] : undefined) ??
        "data:,"
      }
    >
      <AssistantMessageMarkdown
        text={inlineArtifactAssets(version.content.slice(0, props.limit), paths)}
        cwd={undefined}
        environmentId={props.environmentId}
        className={props.className}
      />
    </HostImageUrlContext>
  );
}

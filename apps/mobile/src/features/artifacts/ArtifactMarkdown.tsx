import type { ArtifactPage } from "@t3tools/tasks-client/artifacts/artifactStore";
import { inlineArtifactAssets } from "@t3tools/tasks-contracts/artifactDocument";
import { useState } from "react";

import { FilePreviewModal, type FilePreviewSource } from "../../components/ui/FilePreviewModal";
import {
  SelectableMarkdownText,
  type NativeMarkdownTextStyle,
} from "../../native/SelectableMarkdownText";
import {
  ThreadMarkdownImageUnavailable,
  ThreadMarkdownImageView,
} from "../threads/ThreadMarkdownImage";

/** Stands for the version's own files in its Markdown; nothing is read from this path. */
const FILES_ROOT = "/artifact-files/";

/** A Markdown artifact's text, with its bundled images as paths `artifactImage` knows. */
export function artifactMarkdown({ version, assets }: ArtifactPage, limit?: number): string {
  const paths = Object.fromEntries(
    Object.entries(assets).flatMap(([name, url]) =>
      url.startsWith("data:image/") ? [[name, FILES_ROOT + name]] : [],
    ),
  );
  return inlineArtifactAssets(version.content.slice(0, limit), paths);
}

/** The bytes of a bundled image. An artifact shows no other image: loading one would tell its host. */
export const artifactImage = (assets: ArtifactPage["assets"], href: string): string | null =>
  href.startsWith(FILES_ROOT) ? (assets[href.slice(FILES_ROOT.length)] ?? null) : null;

/** Artifact text as a reply shows it. */
export function ArtifactMarkdown(props: {
  readonly markdown: string;
  readonly assets: ArtifactPage["assets"];
  readonly textStyle: NativeMarkdownTextStyle;
  readonly onLinkPress?: (href: string) => void;
}) {
  const { assets } = props;
  const [preview, setPreview] = useState<FilePreviewSource | null>(null);
  return (
    <>
      <SelectableMarkdownText
        markdown={props.markdown}
        textStyle={props.textStyle}
        onLinkPress={props.onLinkPress}
        resolveImageSource={({ href }) => ({ uri: artifactImage(assets, href) ?? "data:," })}
        renderImage={({ href, alt }) => {
          const uri = artifactImage(assets, href);
          return uri === null ? (
            <ThreadMarkdownImageUnavailable alt={alt} />
          ) : (
            <ThreadMarkdownImageView
              uri={uri}
              sourceKey={href}
              unavailable={false}
              alt={alt}
              format={uri.startsWith("data:image/svg+xml") ? "svg" : undefined}
              onPressPreview={setPreview}
            />
          );
        }}
      />
      <FilePreviewModal source={preview} onRequestClose={() => setPreview(null)} />
    </>
  );
}

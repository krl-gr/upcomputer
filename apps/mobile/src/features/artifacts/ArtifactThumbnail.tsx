import type { ScopedArtifact } from "@t3tools/tasks-client/artifacts/artifactLists";
import { Image } from "expo-image";
import { useState, type ReactNode } from "react";
import { View } from "react-native";

import { AppText as Text } from "../../components/ui/AppText";
import { UpIcon } from "../../components/up-icons/UpIcon";
import { useMarkdownPreviewStyles } from "../files/FileMarkdownPreview";
import { useAppearancePreferences } from "../settings/appearance/AppearancePreferencesProvider";
import { useArtifactPage, useArtifactPicture, useLastValue } from "./artifactData";
import { artifactKindIcon } from "./ArtifactAuthor";
import { artifactMarkdown, ArtifactMarkdown } from "./ArtifactMarkdown";

/** A picture is the top of the page as it looks 480 points wide. */
const PAGE_WIDTH = 480;
const PAGE_HEIGHT = 640;
/** More text than fits the card is never seen, so it is not rendered. */
const MARKDOWN_LIMIT = 900;

/**
 * A still picture of the artifact's latest version on a sheet that reaches past the card's bottom
 * edge, never a live page. The version before stays until the new picture is there.
 */
export function ArtifactThumbnail(props: { readonly artifact: ScopedArtifact }) {
  const { artifact } = props;
  return (
    <View
      className="w-full overflow-hidden bg-foreground/5"
      style={{ aspectRatio: 3 / 2, borderRadius: 24, borderCurve: "continuous" }}
      // Links and text in the miniature are part of the picture.
      pointerEvents="none"
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <View
        className="absolute bottom-0 overflow-hidden border border-b-0 border-border-subtle bg-screen"
        style={{
          left: "9%",
          right: "9%",
          top: "11%",
          borderTopLeftRadius: 12,
          borderTopRightRadius: 12,
        }}
      >
        {artifact.kind === "markdown" ? (
          <MarkdownPicture artifact={artifact} />
        ) : (
          <PagePicture artifact={artifact} />
        )}
      </View>
    </View>
  );
}

function PagePicture({ artifact }: { readonly artifact: ScopedArtifact }) {
  const { themeAppearance } = useAppearancePreferences();
  const loaded = useArtifactPicture({
    environmentId: artifact.environmentId,
    id: artifact.id,
    version: artifact.currentVersion,
    theme: themeAppearance,
  });
  const picture = useLastValue(loaded?.value);
  if (picture === undefined) return loaded?.failed ? <Placeholder artifact={artifact} /> : null;
  return (
    <Image
      source={{ uri: picture }}
      contentFit="cover"
      contentPosition="top"
      // Another version's picture takes this one's place without a blank between them.
      recyclingKey={artifact.id}
      style={{ width: "100%", aspectRatio: PAGE_WIDTH / PAGE_HEIGHT }}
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
  const { nativeTextStyle } = useMarkdownPreviewStyles();
  if (page === undefined) return loaded?.failed ? <Placeholder artifact={artifact} /> : null;
  return (
    <Miniature>
      <Text className="mb-4 text-[26px] leading-8 font-t3-bold text-foreground">
        {artifact.title}
      </Text>
      <ArtifactMarkdown
        markdown={artifactMarkdown(page, MARKDOWN_LIMIT)}
        assets={page.assets}
        textStyle={nativeTextStyle}
      />
    </Miniature>
  );
}

/** Lays its children out as a page 480 points wide, drawn as small as the card. */
function Miniature(props: { readonly children: ReactNode }) {
  const [width, setWidth] = useState(0);
  return (
    <View className="flex-1" onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
      {width > 0 ? (
        <View
          className="px-9 pt-8"
          style={{
            width: PAGE_WIDTH,
            height: PAGE_HEIGHT,
            transformOrigin: "top left",
            transform: [{ scale: width / PAGE_WIDTH }],
          }}
        >
          {props.children}
        </View>
      ) : null}
    </View>
  );
}

/** When the picture could not be made, as while the computer has no browser for it yet. */
function Placeholder({ artifact }: { readonly artifact: ScopedArtifact }) {
  return (
    <View className="flex-1 items-center justify-center pb-6 opacity-50">
      <UpIcon
        name={artifactKindIcon(artifact.kind)}
        size={28}
        tintColorClassName="accent-icon-muted"
      />
    </View>
  );
}

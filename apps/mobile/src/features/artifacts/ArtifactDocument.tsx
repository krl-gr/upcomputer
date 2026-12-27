import { LegendList } from "@legendapp/list/react-native";
import type { ArtifactPage } from "@t3tools/tasks-client/artifacts/artifactStore";
import {
  LARGE_MARKDOWN_CHUNK_MAX_CHARS,
  splitMarkdown,
  withMarkdownDefinitions,
} from "@t3tools/shared/markdownChunks";
import { use } from "react";
import { Platform, View } from "react-native";

import { NativeScrollView } from "../../native/NativeScrollViewMarker";
import { BotChatPanelContext } from "../bots/chat/botChatPanelContext";
import { useMarkdownPreviewStyles } from "../files/FileMarkdownPreview";
import { SourceFileSurface } from "../files/SourceFileSurface";
import { ArtifactMarkdown } from "./ArtifactMarkdown";
import type { ArtifactPageInsets } from "./ArtifactPageView";

/** A Markdown artifact, or a version's data, edge to edge under the app's floating controls. */
export function ArtifactDocument(props: {
  readonly markdown: string;
  readonly assets: ArtifactPage["assets"];
  readonly insets: ArtifactPageInsets;
  readonly onLinkPress: (href: string) => void;
}) {
  const { insets } = props;
  const leaveComposer = use(BotChatPanelContext)?.leaveComposer;
  const styles = useMarkdownPreviewStyles();
  // Only chunks near the viewport mount, so only they pay for the native parse.
  const { chunks, definitions } = splitMarkdown(props.markdown);
  if (chunks.some((chunk) => chunk.text.length > LARGE_MARKDOWN_CHUNK_MAX_CHARS))
    return (
      <View className="flex-1" style={{ paddingTop: insets.top, paddingBottom: insets.bottom }}>
        <SourceFileSurface contents={props.markdown} path="artifact.md" headerInsetTop={0} />
      </View>
    );
  const top = 16;
  const bottom = 16 + Math.max(0, insets.corner - insets.bottom);
  // Android has no content inset: the text pads clear of the controls instead.
  const android = Platform.OS === "android";
  return (
    <LegendList
      renderScrollComponent={NativeScrollView}
      onScrollBeginDrag={leaveComposer}
      style={{ flex: 1 }}
      contentInsetAdjustmentBehavior="never"
      contentInset={android ? undefined : { top: insets.top, bottom: insets.bottom }}
      scrollIndicatorInsets={{ top: insets.top, bottom: insets.bottom }}
      automaticallyAdjustsScrollIndicatorInsets={false}
      alwaysBounceVertical
      data={chunks}
      keyExtractor={(_chunk, index) => String(index)}
      estimatedItemSize={
        (styles.nativeTextStyle.lineHeight *
          chunks.reduce((lines, chunk) => lines + chunk.lines, 0)) /
        Math.max(1, chunks.length)
      }
      recycleItems={false}
      contentContainerStyle={{
        paddingHorizontal: 18,
        paddingTop: top + (android ? insets.top : 0),
        paddingBottom: bottom + (android ? insets.bottom : 0),
      }}
      ItemSeparatorComponent={ChunkSeparator}
      renderItem={({ item }) => (
        <View className="mx-auto w-full max-w-[760px]">
          <ArtifactMarkdown
            markdown={withMarkdownDefinitions(item.text, definitions)}
            assets={props.assets}
            textStyle={styles.nativeTextStyle}
            onLinkPress={props.onLinkPress}
          />
        </View>
      )}
    />
  );
}

function ChunkSeparator() {
  return <View className="h-5" />;
}

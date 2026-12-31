import { LegendList } from "@legendapp/list/react-native";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { Image } from "expo-image";
import { T, useGT } from "gt-react-native";
import { useRef, useState } from "react";
import { Platform, View, type TextInputInstance } from "react-native";

import { PierreEntryIcon } from "../../components/PierreEntryIcon";
import { AppActivityIndicator } from "../../components/ui/AppActivityIndicator";
import { AppText as Text } from "../../components/ui/AppText";
import { Button } from "../../components/ui/Button";
import { SearchField } from "../../components/ui/SearchField";
import { SelectionRow } from "../../components/ui/SelectionRow";
import { Sheet } from "../../components/ui/Sheet";
import { useSheetContentBottomInset } from "../../components/ui/useBarInset";
import { NativeScrollView } from "../../native/NativeScrollViewMarker";
import { useImageAssetUrlState } from "../../state/assets";
import { useProjectImageFileSearch } from "../../state/queries";

const THUMBNAIL_SIZE = 32;

/** Picks an image file of the checkout as the project's icon. Mount it per opening. */
export function ProjectFaviconPickerSheet(props: {
  readonly environmentId: EnvironmentId;
  readonly cwd: string;
  /** The image the project uses now. */
  readonly selectedPath: string | null;
  readonly open: boolean;
  readonly onSelect: (path: string) => void;
  /** Runs once the sheet has finished leaving. */
  readonly onClose: () => void;
}) {
  const gt = useGT();
  return (
    <Sheet
      title={gt`Choose project icon`}
      closeIcon="xmark"
      fullHeight
      open={props.open}
      onClose={props.onClose}
    >
      <ImageFileList
        environmentId={props.environmentId}
        cwd={props.cwd}
        selectedPath={props.selectedPath}
        onSelect={props.onSelect}
      />
    </Sheet>
  );
}

function ImageFileList(props: {
  readonly environmentId: EnvironmentId;
  readonly cwd: string;
  readonly selectedPath: string | null;
  readonly onSelect: (path: string) => void;
}) {
  const gt = useGT();
  const { environmentId, cwd, selectedPath } = props;
  const inputRef = useRef<TextInputInstance>(null);
  const [query, setQuery] = useState("");
  const paddingBottom = useSheetContentBottomInset();
  // Stays enabled while the sheet leaves, so its rows do not vanish on the way out.
  const search = useProjectImageFileSearch({ environmentId, cwd, query, enabled: true });
  return (
    <LegendList
      renderScrollComponent={Platform.OS === "ios" ? NativeScrollView : undefined}
      data={search.entries}
      keyExtractor={(entry) => entry.path}
      extraData={selectedPath}
      estimatedItemSize={64}
      recycleItems
      style={{ flex: 1 }}
      // Starts below the sheet's translucent header, which otherwise covers the search field.
      contentInsetAdjustmentBehavior="automatic"
      automaticallyAdjustKeyboardInsets={Platform.OS === "ios"}
      keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"}
      keyboardShouldPersistTaps={Platform.OS === "ios" ? "always" : "handled"}
      contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 8, paddingBottom }}
      ListHeaderComponent={
        <View className="flex-row pb-4">
          <SearchField
            inputRef={inputRef}
            autoFocus={false}
            accessibilityLabel={gt`Search image files`}
            clearAccessibilityLabel={gt`Clear search`}
            placeholder={gt`Search image files…`}
            value={query}
            onChangeText={setQuery}
          />
        </View>
      }
      renderItem={({ item, index }) => (
        <SelectionRow
          title={item.path.slice(item.path.lastIndexOf("/") + 1)}
          subtitle={item.path}
          leading={<ImageFileThumbnail environmentId={environmentId} cwd={cwd} path={item.path} />}
          selected={item.path === selectedPath}
          isFirst={index === 0}
          isLast={index === search.entries.length - 1}
          onPress={() => props.onSelect(item.path)}
        />
      )}
      ListEmptyComponent={
        <ImageFilesEmpty
          searching={query.trim() !== ""}
          pending={search.isPending}
          error={search.error}
          onRetry={search.refresh}
        />
      }
    />
  );
}

function ImageFilesEmpty(props: {
  readonly searching: boolean;
  readonly pending: boolean;
  readonly error: string | null;
  readonly onRetry: () => void;
}) {
  const gt = useGT();
  if (props.error !== null) {
    return (
      <View className="items-center gap-4 px-4 py-10">
        <Text
          textRole="footnote"
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
          className="text-center text-danger-foreground"
        >
          {props.error}
        </Text>
        <View>
          <Button size="compact" label={gt`Retry`} onPress={props.onRetry} />
        </View>
      </View>
    );
  }
  return (
    <View className="items-center gap-3 px-4 py-10">
      {props.pending ? <AppActivityIndicator colorClassName="accent-foreground-muted" /> : null}
      <Text
        textRole="footnote"
        accessibilityLiveRegion="polite"
        className="text-center text-foreground-muted"
      >
        {props.pending ? (
          props.searching ? (
            <T>Searching project files…</T>
          ) : (
            <T>Indexing project files…</T>
          )
        ) : props.searching ? (
          <T>No matching image files.</T>
        ) : (
          <T>No image files found.</T>
        )}
      </Text>
    </View>
  );
}

/**
 * Loads the file itself, as desktop does. The project icon cache keeps few images, so previews
 * read through it would push out the icons of real projects.
 */
function ImageFileThumbnail(props: {
  readonly environmentId: EnvironmentId;
  readonly cwd: string;
  readonly path: string;
}) {
  const state = useImageAssetUrlState(props.environmentId, {
    _tag: "draft-workspace-file",
    cwd: props.cwd,
    path: props.path,
  });
  const url = state._tag === "Success" ? state.url : null;
  // Compared by URL, so a recycled row never shows the last file's result.
  const [loadedUrl, setLoadedUrl] = useState<string | null>(null);
  const loaded = url !== null && loadedUrl === url;
  return (
    <View
      className="items-center justify-center"
      style={{ width: THUMBNAIL_SIZE, height: THUMBNAIL_SIZE }}
    >
      {loaded ? null : <PierreEntryIcon path={props.path} kind="file" size={20} />}
      {url === null ? null : (
        <Image
          key={url}
          source={{ uri: url }}
          recyclingKey={url}
          cachePolicy="memory"
          contentFit="contain"
          accessible={false}
          style={{
            position: "absolute",
            width: THUMBNAIL_SIZE,
            height: THUMBNAIL_SIZE,
            borderRadius: 6,
            opacity: loaded ? 1 : 0,
          }}
          onLoad={() => setLoadedUrl(url)}
          onError={() => setLoadedUrl((current) => (current === url ? null : current))}
        />
      )}
    </View>
  );
}

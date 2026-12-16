import { useGT } from "gt-react-native";
import { Platform, View } from "react-native";

import { AppText as Text } from "../../components/ui/AppText";
import { Button } from "../../components/ui/Button";
import { rootNavigationRef } from "../../lib/rootNavigation";
import {
  cancelAndroidUpdateDownload,
  downloadedMb,
  installAndroidUpdate,
  postponeAndroidUpdate,
  startAndroidUpdateDownload,
  useAndroidUpdate,
} from "./android-update-store";
import { UpdateAppIcon } from "./UpdateAppIcon";
import { UpdateProgressBar } from "./UpdateProgressBar";

/**
 * The calm way to say there is an update: a card at the top of the chats list. The whole
 * download happens inside it, so nothing covers the chats.
 */
export function AndroidUpdateCard() {
  const gt = useGT();
  const update = useAndroidUpdate();
  const release = update.release;
  if (
    Platform.OS !== "android" ||
    !update.enabled ||
    update.launchSurface !== "card" ||
    update.postponed ||
    release === null
  ) {
    return null;
  }
  const phase = update.phase === "permission" ? "ready" : update.phase;
  if (
    phase !== "available" &&
    phase !== "downloading" &&
    phase !== "ready" &&
    phase !== "offline" &&
    phase !== "failed"
  ) {
    return null;
  }

  const percent = Math.round(update.progress * 100);
  const title =
    phase === "available"
      ? gt`Update available`
      : phase === "downloading"
        ? gt`Downloading update`
        : phase === "ready"
          ? gt`Ready to install`
          : phase === "offline"
            ? gt`You're offline`
            : gt`Download didn't finish`;
  const detail =
    phase === "available"
      ? (release.notes[0] ?? gt`Version ${{ version: release.version }} is ready to download.`)
      : phase === "downloading"
        ? gt`${{ percent }}% · ${{ done: downloadedMb(update) }} of ${{ total: release.sizeMb }} MB`
        : phase === "ready"
          ? gt`Android will ask you to confirm.`
          : phase === "offline"
            ? gt`Connect to the internet, then try again.`
            : gt`Something interrupted it. Try again.`;

  function install() {
    installAndroidUpdate();
    // The one-time permission explanation is a sheet of its own.
    if (!update.canInstallPackages && rootNavigationRef.isReady()) {
      rootNavigationRef.navigate("AndroidUpdate");
    }
  }

  return (
    <View
      accessibilityRole="summary"
      className="mx-2 mt-3 mb-1 gap-3 bg-update p-4"
      style={{ borderRadius: 28 }}
    >
      <View className="flex-row items-center gap-3.5">
        <UpdateAppIcon
          size={44}
          progress={phase === "downloading" ? update.progress : undefined}
          badge={
            phase === "ready"
              ? "ready"
              : phase === "offline"
                ? "offline"
                : phase === "failed"
                  ? "problem"
                  : undefined
          }
          surface="update"
        />
        <View className="min-w-0 flex-1 gap-0.5">
          <View className="flex-row items-center gap-2">
            <Text
              textRole="headline"
              numberOfLines={1}
              className="shrink font-t3-bold text-update-foreground"
            >
              {title}
            </Text>
            {phase === "downloading" ? null : (
              <View className="rounded-full bg-update-foreground/10 px-2.5 py-0.5">
                <Text
                  textRole="label"
                  className="font-t3-bold text-update-foreground"
                  style={{ fontVariant: ["tabular-nums"] }}
                >
                  {release.version}
                </Text>
              </View>
            )}
          </View>
          <Text
            textRole="footnote"
            numberOfLines={2}
            className="text-update-foreground/80"
            style={{ fontVariant: ["tabular-nums"] }}
          >
            {detail}
          </Text>
        </View>
        {phase === "downloading" ? (
          <Button label={gt`Cancel`} tone="text" onPress={cancelAndroidUpdateDownload} />
        ) : null}
      </View>

      {phase === "downloading" ? (
        <View className="px-1 pb-1">
          <UpdateProgressBar progress={update.progress} label={gt`Downloading update`} />
        </View>
      ) : (
        <View className="flex-row items-center justify-end gap-1">
          <Button label={gt`Later`} tone="text" onPress={postponeAndroidUpdate} />
          <Button
            label={
              phase === "available"
                ? gt({ context: "verb, install an update" })`Update`
                : phase === "ready"
                  ? gt`Install`
                  : gt`Try again`
            }
            tone="primary"
            onPress={phase === "ready" ? install : startAndroidUpdateDownload}
          />
        </View>
      )}
    </View>
  );
}

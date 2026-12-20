import { useGT } from "gt-react-native";
import type { ReactNode } from "react";
import { Pressable, View } from "react-native";

import { SymbolView } from "../../components/ui/AppSymbol";
import { AppText as Text } from "../../components/ui/AppText";
import { Button } from "../../components/ui/Button";
import { MOBILE_SHAPE } from "../../lib/designTokens";
import {
  cancelAndroidUpdateDownload,
  checkForAndroidUpdate,
  downloadedMb,
  startAndroidUpdateDownload,
  useAndroidUpdate,
} from "./android-update-store";
import { isSamsungDevice } from "./apk-updater";
import { UpdateAppIcon } from "./UpdateAppIcon";
import { DownloadInBrowserButton } from "./UpdatePromptParts";
import { UpdateProgressBar } from "./UpdateProgressBar";

/**
 * Settings > About on Android: which version is installed, a way to check for a newer one, and
 * the same update flow the launch prompt offers.
 */
export function AndroidUpdateAboutSection(props: {
  /** The installed version as About shows it, such as "0.0.42". */
  readonly versionLabel: string;
  readonly onVersionPress?: () => void;
}) {
  const gt = useGT();
  const update = useAndroidUpdate();
  const release = update.release;
  const phase = update.phase;
  const percent = Math.round(update.progress * 100);
  const installed = update.installedVersion ?? props.versionLabel;

  let status: ReactNode;
  if (phase === "available" && release) {
    status = (
      <>
        <StatusLine
          title={gt`Version ${{ version: release.version }} is available`}
          trailing={gt`${{ size: release.sizeMb }} MB`}
        />
        <Button
          label={gt({ context: "verb, install an update" })`Update`}
          tone="primary"
          fullWidth
          onPress={startAndroidUpdateDownload}
        />
      </>
    );
  } else if (phase === "downloading" && release) {
    status = (
      <>
        <StatusLine
          title={gt`Downloading ${{ version: release.version }}`}
          trailing={gt`${{ percent }}%`}
        />
        <UpdateProgressBar progress={update.progress} label={gt`Downloading update`} />
        <View className="flex-row items-center justify-between">
          <Text
            textRole="footnote"
            className="text-foreground-muted"
            style={{ fontVariant: ["tabular-nums"] }}
          >
            {gt`${{ done: downloadedMb(update) }} of ${{ total: release.sizeMb }} MB`}
          </Text>
          <Button
            label={gt`Cancel`}
            tone="text"
            size="compact"
            onPress={cancelAndroidUpdateDownload}
          />
        </View>
      </>
    );
  } else if (phase === "installing" && release) {
    status = (
      <>
        <StatusLine title={gt`Installing ${{ version: release.version }}`} />
        <UpdateProgressBar progress={1} label={gt`Installing update`} />
        <View className="min-h-10 justify-center">
          <Text textRole="footnote" className="text-foreground-muted">
            {gt`${{ product: "Up.computer" }} will restart when it's done.`}
          </Text>
        </View>
      </>
    );
  } else if (phase === "offline" || phase === "failed" || phase === "blocked") {
    let title = gt`Download didn't finish`;
    let detail = gt`Something interrupted the download. Try again.`;
    if (phase === "offline") {
      title = gt`Couldn't check for updates`;
      detail = gt`You're offline. Connect to the internet, then try again.`;
    } else if (phase === "blocked") {
      title = gt`Android stopped the update`;
      detail = isSamsungDevice()
        ? gt`If you didn't cancel it, turn off Auto Blocker in Settings, Security and privacy, then try again.`
        : gt`It was cancelled or blocked. Try again, or download it in your browser.`;
    }
    status = (
      <>
        <View className="flex-row items-start gap-3">
          <View className="pt-0.5">
            <SymbolView
              name={phase === "offline" ? "wifi.slash" : "exclamationmark.triangle"}
              size={20}
              tintColorClassName="accent-danger-foreground"
            />
          </View>
          <View className="min-w-0 flex-1 gap-0.5">
            <Text
              textRole="body"
              accessibilityRole="alert"
              className="font-t3-bold text-foreground"
            >
              {title}
            </Text>
            <Text textRole="footnote" className="text-foreground-muted">
              {detail}
            </Text>
          </View>
        </View>
        <Button
          label={gt`Try again`}
          tone="secondary"
          fullWidth
          onPress={
            phase !== "offline" && release ? startAndroidUpdateDownload : checkForAndroidUpdate
          }
        />
        {phase === "blocked" ? <DownloadInBrowserButton update={update} /> : null}
      </>
    );
  } else {
    status = (
      <>
        {phase === "current" ? (
          <View className="flex-row items-center gap-3">
            <SymbolView
              name="checkmark.circle"
              size={20}
              tintColorClassName="accent-primary-text"
            />
            <Text textRole="body" className="min-w-0 flex-1 font-t3-bold text-foreground">
              {gt`You're up to date`}
            </Text>
          </View>
        ) : null}
        <Button
          label={phase === "checking" ? gt`Checking…` : gt`Check for updates`}
          tone="secondary"
          fullWidth
          loading={phase === "checking"}
          onPress={checkForAndroidUpdate}
        />
      </>
    );
  }

  return (
    <View
      className="gap-4 bg-grouped-card p-4"
      style={{ borderRadius: MOBILE_SHAPE.group.android }}
    >
      <View className="flex-row items-center gap-4 px-1 pt-1">
        <UpdateAppIcon size={56} />
        <Pressable
          accessibilityRole="text"
          accessibilityLabel={gt`${{ product: "Up.computer" }}, version ${{ installed }}`}
          disabled={props.onVersionPress === undefined}
          onPress={props.onVersionPress}
          className="min-w-0 flex-1"
        >
          <Text textRole="title" className="font-t3-bold tracking-[-0.3px] text-foreground">
            Up.computer
          </Text>
          <Text textRole="body" className="text-foreground-muted">
            {gt`Version ${{ installed }}`}
          </Text>
        </Pressable>
      </View>
      <View className="gap-3 px-1 pb-1">{status}</View>
    </View>
  );
}

function StatusLine(props: { readonly title: string; readonly trailing?: string }) {
  return (
    <View className="flex-row items-center gap-3">
      <Text textRole="body" className="min-w-0 flex-1 font-t3-bold text-foreground">
        {props.title}
      </Text>
      {props.trailing ? (
        <Text
          textRole="footnote"
          className="font-t3-medium text-foreground-muted"
          style={{ fontVariant: ["tabular-nums"] }}
        >
          {props.trailing}
        </Text>
      ) : null}
    </View>
  );
}

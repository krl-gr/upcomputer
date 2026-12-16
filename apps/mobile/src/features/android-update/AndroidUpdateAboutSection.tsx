import { useGT } from "gt-react-native";
import type { ReactNode } from "react";
import { Pressable, View } from "react-native";

import { SymbolView } from "../../components/ui/AppSymbol";
import { AppText as Text } from "../../components/ui/AppText";
import { Button } from "../../components/ui/Button";
import { MOBILE_SHAPE } from "../../lib/designTokens";
import { rootNavigationRef } from "../../lib/rootNavigation";
import {
  cancelAndroidUpdateDownload,
  checkForAndroidUpdate,
  downloadedMb,
  installAndroidUpdate,
  startAndroidUpdateDownload,
  useAndroidUpdate,
} from "./android-update-store";
import { UpdateAppIcon } from "./UpdateAppIcon";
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
  const phase = update.phase === "permission" ? "ready" : update.phase;
  const percent = Math.round(update.progress * 100);
  const installed = update.installedVersion ?? props.versionLabel;

  function install() {
    installAndroidUpdate();
    if (!update.canInstallPackages && rootNavigationRef.isReady()) {
      rootNavigationRef.navigate("AndroidUpdate");
    }
  }

  let status: ReactNode;
  if (phase === "available" && release) {
    status = (
      <Panel>
        <PanelTitle
          title={gt`Version ${{ version: release.version }} is available`}
          trailing={gt`${{ size: release.sizeMb }} MB`}
        />
        {release.notes.map((note) => (
          <View key={note} className="flex-row items-start gap-2.5">
            <View className="mt-2 size-1.5 rounded-full bg-update-foreground/60" />
            <Text textRole="footnote" className="min-w-0 flex-1 text-update-foreground/85">
              {note}
            </Text>
          </View>
        ))}
        <View className="pt-1">
          <Button
            label={gt({ context: "verb, install an update" })`Update`}
            tone="primary"
            fullWidth
            onPress={startAndroidUpdateDownload}
          />
        </View>
      </Panel>
    );
  } else if (phase === "downloading" && release) {
    status = (
      <Panel>
        <PanelTitle
          title={gt`Downloading ${{ version: release.version }}`}
          trailing={gt`${{ percent }}%`}
        />
        <UpdateProgressBar progress={update.progress} label={gt`Downloading update`} />
        <View className="flex-row items-center justify-between">
          <Text textRole="footnote" className="text-update-foreground/85">
            {gt`${{ done: downloadedMb(update) }} of ${{ total: release.sizeMb }} MB`}
          </Text>
          <Button label={gt`Cancel`} tone="text" onPress={cancelAndroidUpdateDownload} />
        </View>
      </Panel>
    );
  } else if (phase === "ready" && release) {
    status = (
      <Panel>
        <PanelTitle title={gt`Version ${{ version: release.version }} is ready to install`} />
        <Text textRole="footnote" className="text-update-foreground/85">
          {gt`Android will ask you to confirm. Your chats stay as you left them.`}
        </Text>
        <View className="pt-1">
          <Button label={gt`Install`} tone="primary" fullWidth onPress={install} />
        </View>
      </Panel>
    );
  } else if (phase === "offline" || phase === "failed") {
    status = (
      <>
        <View className="flex-row items-start gap-3 rounded-[20px] bg-danger p-4">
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
              className="font-t3-bold text-danger-foreground"
            >
              {phase === "offline" ? gt`Couldn't check for updates` : gt`Download didn't finish`}
            </Text>
            <Text textRole="footnote" className="text-danger-foreground/85">
              {phase === "offline"
                ? gt`You're offline. Connect to the internet, then try again.`
                : gt`Something interrupted the download. Nothing on your phone changed.`}
            </Text>
          </View>
        </View>
        <Button
          label={gt`Try again`}
          icon="arrow.clockwise"
          tone="secondary"
          fullWidth
          onPress={
            phase === "failed" && release ? startAndroidUpdateDownload : checkForAndroidUpdate
          }
        />
      </>
    );
  } else {
    status = (
      <>
        {phase === "current" ? (
          <View className="flex-row items-center gap-3 rounded-[20px] bg-update p-4">
            <SymbolView
              name="checkmark.circle"
              size={22}
              tintColorClassName="accent-update-foreground"
            />
            <View className="min-w-0 flex-1">
              <Text textRole="body" className="font-t3-bold text-update-foreground">
                {gt`You're up to date`}
              </Text>
              <Text textRole="footnote" className="text-update-foreground/85">
                {gt`${{ installed }} is the latest version.`}
              </Text>
            </View>
          </View>
        ) : null}
        <Button
          label={phase === "checking" ? gt`Checking…` : gt`Check for updates`}
          icon="arrow.clockwise"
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
        <UpdateAppIcon
          size={56}
          progress={phase === "downloading" ? update.progress : undefined}
          badge={phase === "ready" ? "ready" : undefined}
          surface="card"
        />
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
      {status}
    </View>
  );
}

function Panel(props: { readonly children: ReactNode }) {
  return <View className="gap-3 rounded-[20px] bg-update p-4">{props.children}</View>;
}

function PanelTitle(props: { readonly title: string; readonly trailing?: string }) {
  return (
    <View className="flex-row items-center gap-3">
      <Text textRole="body" className="min-w-0 flex-1 font-t3-bold text-update-foreground">
        {props.title}
      </Text>
      {props.trailing ? (
        <Text
          textRole="footnote"
          className="font-t3-medium text-update-foreground/80"
          style={{ fontVariant: ["tabular-nums"] }}
        >
          {props.trailing}
        </Text>
      ) : null}
    </View>
  );
}

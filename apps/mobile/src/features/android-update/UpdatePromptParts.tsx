import { useGT } from "gt-react-native";
import { Linking, View } from "react-native";

import { AppText as Text } from "../../components/ui/AppText";
import { Button } from "../../components/ui/Button";
import { cn } from "../../lib/cn";
import {
  type AndroidUpdateState,
  downloadedMb,
  startAndroidUpdateDownload,
} from "./android-update-store";
import { isSamsungDevice } from "./apk-updater";
import { UpdateAppIcon } from "./UpdateAppIcon";
import { UpdateProgressBar } from "./UpdateProgressBar";

/** The icon, one title and one line: all the blocking screen and the sheet say. */
export function UpdateLead(props: {
  readonly update: AndroidUpdateState;
  readonly iconSize: number;
  /** Keeps room for a second line of detail, so the icon and title hold still between states. */
  readonly twoLineDetail?: boolean;
}) {
  const gt = useGT();
  const { update } = props;
  const version = update.release?.version ?? "";
  const size = update.release?.sizeMb ?? 0;
  const release = gt`Version ${{ version }} · ${{ size }} MB`;
  const restarts = gt`${{ product: "Up.computer" }} will restart when it's done.`;

  let title: string;
  let detail: string;
  if (update.phase === "downloading") {
    title = gt`Downloading update`;
    detail = update.required ? restarts : release;
  } else if (update.phase === "installing") {
    title = gt`Installing update`;
    detail = restarts;
  } else if (update.phase === "offline") {
    title = gt`You're offline`;
    detail = gt`Connect to the internet, then try again.`;
  } else if (update.phase === "failed") {
    title = gt`Download didn't finish`;
    detail = gt`Something interrupted the download. Try again.`;
  } else if (update.phase === "blocked") {
    title = gt`Android stopped the update`;
    detail = isSamsungDevice()
      ? gt`If you didn't cancel it, turn off Auto Blocker in Settings, Security and privacy, then try again.`
      : gt`It was cancelled or blocked. Try again, or download it in your browser.`;
  } else if (update.required) {
    title = gt`Update required`;
    detail = gt`Your computer is running a newer version of ${{ product: "Up.computer" }}. Update this app to keep using it.`;
  } else {
    title = gt`Update available`;
    detail = release;
  }

  return (
    <View className="items-center gap-5">
      <UpdateAppIcon size={props.iconSize} />
      <View className="items-center gap-2 px-2">
        <Text
          textRole="largeTitle"
          accessibilityRole="header"
          className="text-center font-t3-bold tracking-[-0.3px] text-foreground"
        >
          {title}
        </Text>
        <Text
          textRole="body"
          className={cn("text-center text-foreground-muted", props.twoLineDetail && "min-h-[48px]")}
          style={{ fontVariant: ["tabular-nums"] }}
        >
          {detail}
        </Text>
      </View>
    </View>
  );
}

/**
 * The one thing to do next. While the update downloads and installs, a plain progress bar takes
 * the button's place and its height, so nothing around it moves.
 */
export function UpdatePrimaryAction(props: { readonly update: AndroidUpdateState }) {
  const gt = useGT();
  const { update } = props;
  if (update.phase === "downloading" || update.phase === "installing") {
    const installing = update.phase === "installing";
    const percent = Math.round(update.progress * 100);
    return (
      <View className="min-h-[48px] justify-center gap-2.5 px-1">
        <View className="flex-row items-center justify-between">
          <Text
            textRole="footnote"
            className="font-t3-medium text-foreground"
            style={{ fontVariant: ["tabular-nums"] }}
          >
            {installing
              ? gt`Installing…`
              : gt`${{ done: downloadedMb(update) }} of ${{ total: update.release?.sizeMb ?? 0 }} MB`}
          </Text>
          {installing ? null : (
            <Text
              textRole="footnote"
              className="font-t3-medium text-foreground-muted"
              style={{ fontVariant: ["tabular-nums"] }}
            >
              {gt`${{ percent }}%`}
            </Text>
          )}
        </View>
        <UpdateProgressBar
          progress={update.progress}
          label={installing ? gt`Installing update` : gt`Downloading update`}
        />
      </View>
    );
  }
  const retry =
    update.phase === "offline" || update.phase === "failed" || update.phase === "blocked";
  const button = (
    <Button
      label={retry ? gt`Try again` : gt({ context: "verb, install an update" })`Update`}
      tone="primary"
      fullWidth
      onPress={startAndroidUpdateDownload}
    />
  );
  if (update.phase !== "blocked") return button;
  return (
    <View className="gap-3">
      {button}
      <DownloadInBrowserButton update={update} />
    </View>
  );
}

/** After Android stopped the install: the same APK in the browser, to install it by hand. */
export function DownloadInBrowserButton(props: { readonly update: AndroidUpdateState }) {
  const gt = useGT();
  // The dev preview has no APK, so there the button only shows.
  const url = props.update.release?.apk?.url;
  return (
    <Button
      label={gt`Download in browser`}
      tone="secondary"
      fullWidth
      onPress={() => {
        if (url) void Linking.openURL(url).catch(() => undefined);
      }}
    />
  );
}

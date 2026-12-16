import { useNavigation } from "@react-navigation/native";
import { useGT } from "gt-react-native";
import type { ReactNode } from "react";
import { View } from "react-native";

import { AppText as Text } from "../../components/ui/AppText";
import { Button } from "../../components/ui/Button";
import { FitSheet } from "../../components/ui/FitSheet";
import {
  cancelAndroidUpdateDownload,
  continueAndroidUpdatePermission,
  downloadedMb,
  installAndroidUpdate,
  postponeAndroidUpdate,
  setAndroidUpdate,
  startAndroidUpdateDownload,
  useAndroidUpdate,
} from "./android-update-store";
import { UpdateAppIcon, UpdateHero } from "./UpdateAppIcon";

/**
 * The update as a bottom sheet: the launch prompt in its sheet form, and the one-time permission
 * explanation for both forms. It never blocks the app; swiping it away means "Later".
 */
export function AndroidUpdateSheet() {
  const gt = useGT();
  const navigation = useNavigation();
  const update = useAndroidUpdate();
  const release = update.release;
  const version = release?.version ?? "";
  const installed = update.installedVersion;
  const percent = Math.round(update.progress * 100);
  const close = () => navigation.goBack();
  const later = () => {
    postponeAndroidUpdate();
    close();
  };
  // A hidden download carries on in the chats list card, which also says when it is ready.
  const hide = () => {
    setAndroidUpdate({ launchSurface: "card" });
    close();
  };

  let body: ReactNode;
  if (update.phase === "permission") {
    body = (
      <>
        <PermissionPreview />
        <Lead
          title={gt`One quick permission`}
          detail={gt`${{ product: "Up.computer" }} installs its own updates, so Android asks you to allow it. You only do this once.`}
        />
        <View className="gap-2.5 rounded-[24px] bg-card p-4">
          <Step index={1} text={gt`Turn on “Allow from this source.”`} />
          <Step index={2} text={gt`Go back to finish installing.`} />
        </View>
        <Actions>
          <Button
            label={gt`Continue`}
            tone="primary"
            fullWidth
            onPress={continueAndroidUpdatePermission}
          />
          <Button label={gt`Not now`} tone="text" fullWidth onPress={later} />
        </Actions>
      </>
    );
  } else if (update.phase === "downloading") {
    body = (
      <>
        <UpdateHero tag={gt`${{ percent }}%`} progress={update.progress} />
        <Lead
          title={gt`Downloading update`}
          detail={gt`${{ done: downloadedMb(update) }} of ${{ total: release?.sizeMb ?? 0 }} MB. You can keep using the app while it downloads.`}
        />
        <Actions>
          <Button label={gt`Hide`} tone="secondary" fullWidth onPress={hide} />
          <Button
            label={gt`Cancel download`}
            tone="text"
            fullWidth
            onPress={cancelAndroidUpdateDownload}
          />
        </Actions>
      </>
    );
  } else if (update.phase === "ready") {
    body = (
      <>
        <UpdateHero tag={version} badge="ready" />
        <Lead
          title={gt`Ready to install`}
          detail={gt`Android will ask you to confirm. ${{ product: "Up.computer" }} then restarts on the new version, with your chats as you left them.`}
        />
        <Actions>
          <Button label={gt`Install`} tone="primary" fullWidth onPress={installAndroidUpdate} />
          <Button label={gt`Later`} tone="text" fullWidth onPress={later} />
        </Actions>
      </>
    );
  } else if (update.phase === "offline" || update.phase === "failed") {
    const offline = update.phase === "offline";
    body = (
      <>
        <UpdateHero tag={version} badge={offline ? "offline" : "problem"} />
        <Lead
          title={offline ? gt`You're offline` : gt`Download didn't finish`}
          detail={
            offline
              ? gt`Connect to the internet, then try again. The update will wait for you.`
              : gt`Something interrupted the download. Nothing on your phone changed.`
          }
        />
        <Actions>
          <Button
            label={gt`Try again`}
            tone="primary"
            fullWidth
            onPress={startAndroidUpdateDownload}
          />
          <Button label={gt`Later`} tone="text" fullWidth onPress={later} />
        </Actions>
      </>
    );
  } else {
    body = (
      <>
        <UpdateHero tag={version} />
        <Lead
          title={gt`Update available`}
          detail={
            installed
              ? gt`You have ${{ installed }}. The update is ${{ size: release?.sizeMb ?? 0 }} MB.`
              : gt`The update is ${{ size: release?.sizeMb ?? 0 }} MB.`
          }
        />
        {release && release.notes.length > 0 ? (
          <View className="gap-3 rounded-[24px] bg-card p-4">
            <Text textRole="footnote" className="font-t3-bold text-primary-text">
              {gt`What's new`}
            </Text>
            {release.notes.map((note) => (
              <View key={note} className="flex-row items-start gap-3">
                <View className="mt-2 size-1.5 rounded-full bg-primary" />
                <Text textRole="body" className="min-w-0 flex-1 text-foreground">
                  {note}
                </Text>
              </View>
            ))}
          </View>
        ) : null}
        <Actions>
          <Button
            label={gt({ context: "verb, install an update" })`Update`}
            tone="primary"
            fullWidth
            onPress={startAndroidUpdateDownload}
          />
          <Button label={gt`Later`} tone="text" fullWidth onPress={later} />
        </Actions>
      </>
    );
  }

  return (
    <FitSheet
      header={null}
      showsVerticalScrollIndicator={false}
      contentContainerClassName="gap-5 px-6 pt-3"
    >
      <View className="mb-1 h-1 w-8 self-center rounded-full bg-foreground/20" />
      {body}
    </FitSheet>
  );
}

function Lead(props: { readonly title: string; readonly detail: string }) {
  return (
    <View className="items-center gap-2 px-2">
      <Text
        textRole="largeTitle"
        accessibilityRole="header"
        className="text-center font-t3-bold tracking-[-0.3px] text-foreground"
      >
        {props.title}
      </Text>
      <Text textRole="body" className="text-center text-foreground-muted">
        {props.detail}
      </Text>
    </View>
  );
}

function Actions(props: { readonly children: ReactNode }) {
  return <View className="gap-1 pt-1">{props.children}</View>;
}

function Step(props: { readonly index: number; readonly text: string }) {
  return (
    <View className="flex-row items-center gap-3">
      <View className="size-7 items-center justify-center rounded-full bg-update">
        <Text textRole="label" className="font-t3-bold text-update-foreground">
          {props.index}
        </Text>
      </View>
      <Text textRole="body" className="min-w-0 flex-1 text-foreground">
        {props.text}
      </Text>
    </View>
  );
}

/** A small picture of the Android settings row the user is about to see, switch already on. */
function PermissionPreview() {
  const gt = useGT();
  return (
    <View className="items-center">
      <View
        accessible={false}
        importantForAccessibility="no-hide-descendants"
        className="w-full gap-4 bg-update p-5"
        style={{ borderRadius: 32 }}
      >
        <View className="flex-row items-center gap-3">
          <UpdateAppIcon size={40} surface="update" flush />
          <View className="min-w-0 flex-1">
            <Text textRole="headline" className="font-t3-bold text-update-foreground">
              Up.computer
            </Text>
            <Text textRole="label" className="text-update-foreground/70">
              {gt`Install unknown apps`}
            </Text>
          </View>
        </View>
        <View className="flex-row items-center gap-3 rounded-[20px] bg-sheet-solid px-4 py-3.5">
          <Text textRole="body" className="min-w-0 flex-1 font-t3-medium text-foreground">
            {gt`Allow from this source`}
          </Text>
          <View
            className="items-end justify-center rounded-full bg-primary px-1"
            style={{ width: 52, height: 32 }}
          >
            <View className="size-6 rounded-full bg-primary-foreground" />
          </View>
        </View>
      </View>
    </View>
  );
}

import { useAtomValue } from "@effect/atom-react";
import { appCommitUrl, COMMIT_TAP_COUNT } from "@t3tools/client-runtime/app-commit";
import { storeReviewUrl } from "@t3tools/client-runtime/app-store";
import { UPCOMPUTER_PRODUCT_FLAGS } from "@t3tools/shared/productFlags";
import { T, useGT } from "gt-react-native";
import * as Dialog from "../../components/ui/Dialog";
import { ScreenScrollView as ScrollView } from "../../components/ui/ScreenScrollView";
import * as Application from "expo-application";
import Constants from "expo-constants";
import { settlePromise } from "@t3tools/client-runtime/state/runtime";
import { commit } from "@t3tools/mobile-build-info";
import { useRef, useState } from "react";
import { Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AppText as Text } from "../../components/ui/AppText";
import { SymbolView } from "../../components/ui/AppSymbol";
import { tryOpenExternalUrl } from "../../lib/openExternalUrl";
import { useDeadlinePassed } from "../../lib/clock";
import { openStorePage, storePlatform, storeUpdateAtom } from "../app-store/storeUpdate";
import {
  type AppUpdateCheckState,
  registerHiddenUpdateTap,
  runAppUpdateCheck,
} from "../updates/app-updates";
import { AndroidUpdateAboutSection } from "../android-update/AndroidUpdateAboutSection";
import { useAndroidUpdate } from "../android-update/android-update-store";
import { SettingsRow } from "./components/SettingsRow";
import { SettingsSection } from "./components/SettingsSection";
import { SettingsScreen } from "./components/SettingsScreen";

export function SettingsAboutRouteScreen() {
  const gt = useGT();
  const insets = useSafeAreaInsets();

  return (
    <SettingsScreen title={gt`About`}>
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        showsVerticalScrollIndicator={false}
        className="flex-1"
        contentContainerClassName="gap-6 px-5 pt-4"
        contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 18) + 18 }}
      >
        <AppSettingsSection />
      </ScrollView>
    </SettingsScreen>
  );
}

function AppSettingsSection() {
  const gt = useGT();
  const [checkState, setCheckState] = useState<{
    readonly state: AppUpdateCheckState;
    // "Up to date" is a confirmation that fades back to idle.
    readonly settledUntil: number | null;
  }>({ state: "idle", settledUntil: null });
  const confirmationExpired = useDeadlinePassed(checkState.settledUntil);
  const updateState =
    checkState.state === "current" && confirmationExpired ? "idle" : checkState.state;
  const androidUpdate = useAndroidUpdate();
  const storeUpdate = useAtomValue(storeUpdateAtom);
  const updateInFlight = useRef(false);
  const hiddenUpdateTapCount = useRef(0);
  const [commitShown, setCommitShown] = useState(false);

  const version = Constants.expoConfig?.version ?? "0.0.0";
  // Match app.config.ts's production fallback to avoid mislabeling builds as development.
  const variant = (Constants.expoConfig?.extra?.appVariant as string | undefined) ?? "production";
  const variantLabel = variant === "production" ? "" : capitalize(variant);
  // EAS assigns build numbers remotely; only the installed binary knows its own.
  const build = Application.nativeBuildVersion;
  const versionWithBuild = build ? `${version} (${build})` : version;
  const versionLabel = variantLabel ? `${versionWithBuild} · ${variantLabel}` : versionWithBuild;
  const busy =
    updateState === "checking" || updateState === "downloading" || updateState === "restarting";

  async function checkForUpdate() {
    // disabled updates next render; the ref blocks same-frame double taps.
    if (updateInFlight.current) return;
    updateInFlight.current = true;
    // Failures arrive through onFailure; the settled result only matters for unlocking.
    await settlePromise(() =>
      runAppUpdateCheck({
        applyMode: "immediate",
        onFailure: (message) => Dialog.alert(gt`Update failed`, message),
        onStateChange: (state) =>
          setCheckState({
            state,
            settledUntil: state === "current" ? Date.now() + 3000 : null,
          }),
      }),
    );
    updateInFlight.current = false;
  }

  function handleVersionPress() {
    if (updateInFlight.current) return;
    const tap = registerHiddenUpdateTap(hiddenUpdateTapCount.current);
    hiddenUpdateTapCount.current = tap.nextCount;
    if (tap.nextCount === COMMIT_TAP_COUNT) setCommitShown(true);
    if (tap.shouldCheck) {
      void checkForUpdate();
    }
  }

  const statusLabel =
    updateState === "checking"
      ? gt`Checking…`
      : updateState === "downloading"
        ? gt`Downloading…`
        : updateState === "ready"
          ? gt`Update ready`
          : updateState === "restarting"
            ? gt`Restarting…`
            : updateState === "current" && storeUpdate === null
              ? gt`Up to date`
              : null;

  const versionRow = (
    <View className="flex-row items-center gap-3 p-4">
      <SymbolView
        name="info.circle"
        size={22}
        tintColorClassName="accent-icon"
        type="monochrome"
        weight="regular"
      />
      <Text textRole="body" className="flex-1 text-foreground">
        <T>Version</T>
      </Text>
      <View className="items-end">
        <Text textRole="footnote" className="text-foreground-muted">
          {versionLabel}
        </Text>
        {statusLabel ? (
          <Text className="text-xs text-foreground-muted/70">{statusLabel}</Text>
        ) : null}
      </View>
    </View>
  );

  const appRows = (
    <>
      {storeUpdate === null ? null : (
        <SettingsRow
          icon="arrow.down.circle"
          label={gt`Update available`}
          onPress={openStorePage}
        />
      )}
      {UPCOMPUTER_PRODUCT_FLAGS.appStores ? (
        <SettingsRow
          icon="star"
          label={gt`Rate Up.computer`}
          onPress={() => void tryOpenExternalUrl(storeReviewUrl(storePlatform))}
        />
      ) : null}
      <SettingsRow icon="internaldrive" label={gt`Client Storage`} target="SettingsClientStorage" />
      <SettingsRow icon="stethoscope" label={gt`Diagnostics`} target="SettingsDiagnostics" />
      <SettingsRow
        icon="doc.on.doc"
        label={gt`Open source licenses`}
        target="SettingsOpenSourceLicenses"
      />
      <SettingsRow icon="doc.text" label={gt`Privacy policy`} fullScreenTarget="SettingsLegal" />
      {commitShown && commit ? (
        <SettingsRow
          icon="git.commit"
          label={gt({ context: "a git commit" })`Commit`}
          value={commit}
          onPress={() => void tryOpenExternalUrl(appCommitUrl(commit))}
        />
      ) : null}
    </>
  );

  // The Android update block leads with the version, so the plain version row steps aside.
  if (androidUpdate.enabled) {
    return (
      <>
        <AndroidUpdateAboutSection
          versionLabel={versionLabel}
          onVersionPress={handleVersionPress}
        />
        <SettingsSection title={gt({ context: "settings section about this mobile app" })`App`}>
          {appRows}
        </SettingsSection>
      </>
    );
  }

  return (
    <SettingsSection title={gt({ context: "settings section about this mobile app" })`App`}>
      {appRows}
      <Pressable
        accessibilityLabel={gt`Version ${{ version: versionLabel }}`}
        accessibilityRole="text"
        disabled={busy}
        onPress={handleVersionPress}
      >
        {versionRow}
      </Pressable>
    </SettingsSection>
  );
}

function capitalize(value: string): string {
  return value.length > 0 ? value.charAt(0).toUpperCase() + value.slice(1) : value;
}

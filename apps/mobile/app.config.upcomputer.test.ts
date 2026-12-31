import * as NodeFS from "node:fs";

import { afterEach, expect, it, vi } from "vite-plus/test";

// Keep config parsing independent of local env files and build credentials.
vi.mock("../../scripts/lib/public-config.ts", () => ({
  loadRepoEnv: () => ({
    APP_VARIANT: process.env.APP_VARIANT,
    // app.config.ts copies this into process.env, where undefined would become "undefined".
    ...(process.env.T3CODE_IOS_TEAM_ID
      ? { T3CODE_IOS_TEAM_ID: process.env.T3CODE_IOS_TEAM_ID }
      : {}),
    ...(process.env.T3CODE_IOS_PERSONAL_TEAM
      ? { T3CODE_IOS_PERSONAL_TEAM: process.env.T3CODE_IOS_PERSONAL_TEAM }
      : {}),
    ...(process.env.T3CODE_IOS_PERSONAL_TEAM_BUNDLE_ID
      ? { T3CODE_IOS_PERSONAL_TEAM_BUNDLE_ID: process.env.T3CODE_IOS_PERSONAL_TEAM_BUNDLE_ID }
      : {}),
    ...(process.env.T3CODE_MOBILE_BUILD_NUMBER
      ? { T3CODE_MOBILE_BUILD_NUMBER: process.env.T3CODE_MOBILE_BUILD_NUMBER }
      : {}),
    ...(process.env.T3CODE_ANDROID_DISTRIBUTION
      ? { T3CODE_ANDROID_DISTRIBUTION: process.env.T3CODE_ANDROID_DISTRIBUTION }
      : {}),
    ...(process.env.T3CODE_ANDROID_GOOGLE_SERVICES_FILE
      ? { T3CODE_ANDROID_GOOGLE_SERVICES_FILE: process.env.T3CODE_ANDROID_GOOGLE_SERVICES_FILE }
      : {}),
  }),
}));

afterEach(() => {
  vi.unstubAllEnvs();
});

async function loadConfig(variant: string | undefined) {
  vi.resetModules();
  vi.stubEnv("APP_VARIANT", variant);
  return (await import("./app.config.ts")).default;
}

// iOS and Android both carry Up.computer's identity; the Android package matches the iOS bundle id.
// Dev and preview builds are a coloured send button with a white arrow, so they stand apart on a phone.
it.each([
  [undefined, "computer.up.upcomputer.mobile", "upcomputer", "Up.computer", "", ""],
  [
    "development",
    "computer.up.upcomputer.mobile.dev",
    "upcomputer-dev",
    "Up.computer Dev",
    "-dev",
    "-white",
  ],
  [
    "preview",
    "computer.up.upcomputer.mobile.preview",
    "upcomputer-preview",
    "Up.computer Preview",
    "-preview",
    "-white",
  ],
  ["production", "computer.up.upcomputer.mobile", "upcomputer", "Up.computer", "", ""],
])(
  "uses the Up.computer identity for APP_VARIANT=%j",
  async (value, identifier, scheme, name, art, arrow) => {
    const config = await loadConfig(value);
    expect(config.ios?.bundleIdentifier).toBe(identifier);
    expect(config.scheme).toBe(scheme);
    expect(config.name).toBe(name);
    expect(config.ios?.entitlements?.["keychain-access-groups"]).toEqual([
      `$(AppIdentifierPrefix)${identifier}`,
    ]);
    const pluginOptions = (name: string) =>
      (
        config.plugins?.find((plugin) => Array.isArray(plugin) && plugin[0] === name) as
          | [string, Record<string, unknown>]
          | undefined
      )?.[1];
    expect(pluginOptions("expo-widgets")).toMatchObject({
      bundleIdentifier: `${identifier}.widgets`,
      groupIdentifier: `group.${identifier}`,
      enablePushNotifications: true,
    });
    expect(pluginOptions("expo-sharing")?.ios).toMatchObject({
      extensionBundleIdentifier: `${identifier}.sharing`,
      appGroupId: `group.${identifier}`,
    });
    expect(pluginOptions("@clerk/expo")).toMatchObject({ appleSignIn: false });
    expect(pluginOptions("expo-secure-store")?.faceIDPermission).toMatch(/^Allow Up\.computer /);
    // Associated domains are added only when T3CODE_IOS_TEAM_ID is set.
    expect(config.ios?.associatedDomains).toBeUndefined();
    expect(config.updates).toEqual({ enabled: false });
    // UpComputer Connect delivers APNs pushes and Live Activities.
    expect(config.extra?.agentAwarenessPushEnabled).toBeUndefined();
    expect(config.extra?.eas?.projectId).toBeUndefined();
    expect(config.android?.package).toBe(identifier);
    // App links wait for our domain's assetlinks.json.
    expect(config.android?.intentFilters).toBeUndefined();
    const launcherLayers = {
      foregroundImage: `./assets/upcomputer/android-icon-foreground${arrow}.png`,
      backgroundImage: `./assets/upcomputer/android-icon-background${art}.png`,
    };
    expect(config.android?.adaptiveIcon).toMatchObject({
      ...launcherLayers,
      monochromeImage: "./assets/upcomputer/android-icon-monochrome.png",
    });
    expect(pluginOptions("expo-quick-actions")?.androidIcons).toMatchObject({
      shortcut_icon: launcherLayers,
    });
    expect(pluginOptions("expo-notifications")?.icon).toBe(
      "./assets/upcomputer/android-notification-icon.png",
    );
    // The Android splash is the arrow in the variant's colour, and the name as the branding image.
    expect(pluginOptions("expo-splash-screen")?.android).toMatchObject({
      backgroundColor: "#FCFCFC",
      image: `./assets/upcomputer/android-splash-icon${art}.png`,
      dark: {
        backgroundColor: "#0A0A0A",
        image: `./assets/upcomputer/android-splash-icon${art || "-dark"}.png`,
      },
    });
    const pluginNames = config.plugins?.map((plugin) =>
      Array.isArray(plugin) ? plugin[0] : plugin,
    );
    // It must come before expo-splash-screen, which rewrites the splash style.
    expect(pluginNames?.indexOf("./plugins/withUpcomputerAndroidSplashBranding.cjs")).toBe(
      (pluginNames?.indexOf("expo-splash-screen") ?? 0) - 1,
    );
    const ourAssets = JSON.stringify(config).match(/\.\/assets\/upcomputer\/[^"]+/g) ?? [];
    expect(
      ourAssets.filter((asset) => !NodeFS.existsSync(new URL(asset, import.meta.url))),
    ).toEqual([]);
    expect(pluginOptions("expo-splash-screen")?.ios).toMatchObject({
      image: "./assets/upcomputer/ios-splash.png",
      dark: { image: "./assets/upcomputer/ios-splash.png" },
    });
    // Upstream's artwork lives in assets/android-*, assets/splash/ (the 3D "T3" launch image)
    // and assets/welcome-motion/; ours in assets/upcomputer/.
    expect(JSON.stringify(config)).not.toMatch(
      /t3\.codes|t3tools|pingdotgg|u\.expo\.dev|ARK85ZXQ4Z|T3 Code|\.icon"|assets\/(?:android-|splash\/|welcome)/,
    );
  },
);

it("uses the Firebase file from T3CODE_ANDROID_GOOGLE_SERVICES_FILE and none otherwise", async () => {
  expect((await loadConfig("production")).android?.googleServicesFile).toBeUndefined();
  vi.stubEnv("T3CODE_ANDROID_GOOGLE_SERVICES_FILE", "./google-services.json");
  expect((await loadConfig("production")).android?.googleServicesFile).toBe(
    "./google-services.json",
  );
});

it("sets appleTeamId and universal-link associatedDomains only when T3CODE_IOS_TEAM_ID is set", async () => {
  const withoutTeam = await loadConfig("production");
  expect(withoutTeam.ios?.appleTeamId).toBeUndefined();
  expect(withoutTeam.ios?.associatedDomains).toBeUndefined();

  vi.stubEnv("T3CODE_IOS_TEAM_ID", "ABCDE12345");
  const withTeam = await loadConfig("production");
  expect(withTeam.ios?.appleTeamId).toBe("ABCDE12345");
  expect(withTeam.ios?.associatedDomains).toEqual(["applinks:app.up.computer"]);
  expect(withTeam.android?.intentFilters).toBeUndefined();

  vi.stubEnv("T3CODE_IOS_PERSONAL_TEAM", "1");
  vi.stubEnv("T3CODE_IOS_PERSONAL_TEAM_BUNDLE_ID", "com.example.upcomputer");
  const personalTeam = await loadConfig("development");
  expect(personalTeam.ios?.appleTeamId).toBe("ABCDE12345");
  expect(personalTeam.ios?.associatedDomains).toBeUndefined();
});

it("numbers iPhone and Android builds from T3CODE_MOBILE_BUILD_NUMBER", async () => {
  const unnumbered = await loadConfig("production");
  expect([unnumbered.ios?.buildNumber, unnumbered.android?.versionCode]).toEqual([
    undefined,
    undefined,
  ]);
  vi.stubEnv("T3CODE_MOBILE_BUILD_NUMBER", "482970");
  const numbered = await loadConfig("production");
  expect([numbered.ios?.buildNumber, numbered.android?.versionCode]).toEqual(["482970", 482970]);
  vi.stubEnv("T3CODE_MOBILE_BUILD_NUMBER", "48.2");
  await expect(loadConfig("production")).rejects.toThrow(/positive integer/);
});

// Google Play forbids self-updates, so a Play build must not declare the install permissions.
it("declares the APK self-update permissions except in a Play build", async () => {
  const permissions = [
    "android.permission.REQUEST_INSTALL_PACKAGES",
    "android.permission.UPDATE_PACKAGES_WITHOUT_USER_ACTION",
  ];
  const github = await loadConfig("production");
  expect(github.android?.permissions).toEqual(expect.arrayContaining(permissions));
  expect(github.android?.blockedPermissions).not.toEqual(expect.arrayContaining(permissions));
  vi.stubEnv("T3CODE_ANDROID_DISTRIBUTION", "play");
  const play = await loadConfig("production");
  expect(play.android?.permissions ?? []).not.toEqual(expect.arrayContaining(permissions));
  expect(play.android?.blockedPermissions).toEqual(expect.arrayContaining(permissions));
  vi.stubEnv("T3CODE_ANDROID_DISTRIBUTION", "fdroid");
  await expect(loadConfig("production")).rejects.toThrow(/github or play/);
});

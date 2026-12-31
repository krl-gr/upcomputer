import type { ExpoConfig } from "expo/config";

import {
  UPCOMPUTER_HOSTED_APP_URL,
  UPCOMPUTER_MOBILE_BUNDLE_IDENTIFIER,
} from "@t3tools/shared/upcomputerIdentity";

import { rebrandLine } from "../../scripts/lib/branding.ts";
import {
  UPCOMPUTER_APP_SCHEMES,
  type UpcomputerAppVariant,
} from "./src/lib/upcomputerAppSchemes.ts";

/**
 * Up.computer's identity on top of upstream's finished Expo config, so
 * app.config.ts keeps upstream's text. See docs/branding.md.
 */

type AppVariant = UpcomputerAppVariant;

const UPSTREAM_BUNDLE_IDENTIFIER = "com.t3tools.t3code";
const UPCOMPUTER_HOSTED_APP_HOST = new URL(UPCOMPUTER_HOSTED_APP_URL).host;
// Kept apart from the desktop's computer.up.upcomputer so an iPhone app running
// on a Mac never shares the desktop app's bundle id, keychain or URL scheme.
export { UPCOMPUTER_MOBILE_BUNDLE_IDENTIFIER };

// On Android the whole launcher icon is the send button: the background layer is the button's face,
// full bleed, so the launcher's mask is the button, and the foreground is its arrow. Production is
// near white, not the iOS button's grey, which vanished on a light app drawer. Dev and preview are
// a blue and a violet button with a white arrow, so they stand apart on a phone.
const ANDROID_SHARED_ASSETS = {
  monochrome: "./assets/upcomputer/android-icon-monochrome.png",
  notificationIcon: "./assets/upcomputer/android-notification-icon.png",
  notificationColor: "#322F2F",
} as const;

const ANDROID_VARIANT_ASSETS: Record<
  AppVariant,
  {
    readonly foreground: string;
    readonly background: string;
    readonly backgroundColor: string;
    readonly splashIcon: string;
    readonly splashIconDark: string;
  }
> = {
  development: {
    foreground: "./assets/upcomputer/android-icon-foreground-white.png",
    background: "./assets/upcomputer/android-icon-background-dev.png",
    backgroundColor: "#347FF8",
    splashIcon: "./assets/upcomputer/android-splash-icon-dev.png",
    splashIconDark: "./assets/upcomputer/android-splash-icon-dev.png",
  },
  preview: {
    foreground: "./assets/upcomputer/android-icon-foreground-white.png",
    background: "./assets/upcomputer/android-icon-background-preview.png",
    backgroundColor: "#6E5BD3",
    splashIcon: "./assets/upcomputer/android-splash-icon-preview.png",
    splashIconDark: "./assets/upcomputer/android-splash-icon-preview.png",
  },
  production: {
    foreground: "./assets/upcomputer/android-icon-foreground.png",
    background: "./assets/upcomputer/android-icon-background.png",
    backgroundColor: "#F7F7F7",
    splashIcon: "./assets/upcomputer/android-splash-icon.png",
    splashIconDark: "./assets/upcomputer/android-splash-icon-dark.png",
  },
};

function rebrand(value: unknown): unknown {
  if (typeof value === "string") {
    return rebrandLine(value).replaceAll(
      UPSTREAM_BUNDLE_IDENTIFIER,
      UPCOMPUTER_MOBILE_BUNDLE_IDENTIFIER,
    );
  }
  if (Array.isArray(value)) return value.map(rebrand);
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, rebrand(item)]));
  }
  return value;
}

// The GitHub APK updates itself through modules/t3-apk-updater. Google Play forbids that and the
// REQUEST_INSTALL_PACKAGES permission for it: a Play build sets T3CODE_ANDROID_DISTRIBUTION=play,
// which strips both permissions (the module then reports itself unsupported) and should use
// Play's In-App Updates instead.
const APK_SELF_UPDATE_PERMISSIONS = [
  "android.permission.REQUEST_INSTALL_PACKAGES",
  "android.permission.UPDATE_PACKAGES_WITHOUT_USER_ACTION",
];

function androidSelfUpdatePermissions(
  android: NonNullable<ExpoConfig["android"]>,
  env: Readonly<Record<string, string | undefined>>,
): Pick<NonNullable<ExpoConfig["android"]>, "permissions" | "blockedPermissions"> {
  const distribution = env.T3CODE_ANDROID_DISTRIBUTION?.trim() || "github";
  if (distribution !== "github" && distribution !== "play") {
    throw new Error("T3CODE_ANDROID_DISTRIBUTION must be github or play.");
  }
  return distribution === "play"
    ? {
        blockedPermissions: [...(android.blockedPermissions ?? []), ...APK_SELF_UPDATE_PERMISSIONS],
      }
    : { permissions: [...(android.permissions ?? []), ...APK_SELF_UPDATE_PERMISSIONS] };
}

type Plugin = NonNullable<ExpoConfig["plugins"]>[number];

// The Android launch splash: the app's page colour, the icon's arrow alone, and the name at the
// bottom. The name is Android's branding image, which our own plugin adds.
const ANDROID_SPLASH_BACKGROUND = { light: "#FCFCFC", dark: "#0A0A0A" } as const;
const ANDROID_SPLASH_BRANDING_PLUGIN: Plugin = [
  "./plugins/withUpcomputerAndroidSplashBranding.cjs",
  {
    image: "./assets/upcomputer/android-splash-branding.png",
    darkImage: "./assets/upcomputer/android-splash-branding-dark.png",
  },
];

const IOS_SPLASH_IMAGE = "./assets/upcomputer/ios-splash.png";

// Our Clerk instance has no Apple sign-in.
// Secure store's default Face ID text names the Xcode target, "Upcomputer".
// The Android notification, shortcut and splash artwork replaces upstream's.
function pluginOptions(variant: AppVariant): Record<string, Record<string, unknown>> {
  const android = ANDROID_VARIANT_ASSETS[variant];
  return {
    "@clerk/expo": { appleSignIn: false },
    "expo-notifications": {
      icon: ANDROID_SHARED_ASSETS.notificationIcon,
      color: ANDROID_SHARED_ASSETS.notificationColor,
    },
    "expo-quick-actions": {
      androidIcons: {
        shortcut_icon: {
          foregroundImage: android.foreground,
          backgroundImage: android.background,
          backgroundColor: android.backgroundColor,
        },
      },
    },
    "expo-secure-store": {
      faceIDPermission: "Allow Up.computer to access your Face ID biometric data.",
    },
    // The Android images are the full 288dp canvas, with the arrow at 64dp in the middle.
    // On iOS the Welcome animation starts from the launch image, so ours keeps upstream's
    // 640 x 380 frame with the disc where Welcome draws its mark, on a plain background.
    "expo-splash-screen": {
      android: {
        backgroundColor: ANDROID_SPLASH_BACKGROUND.light,
        image: android.splashIcon,
        imageWidth: 288,
        dark: { backgroundColor: ANDROID_SPLASH_BACKGROUND.dark, image: android.splashIconDark },
      },
      ios: {
        image: IOS_SPLASH_IMAGE,
        resizeMode: "contain",
        enableFullScreenImage_legacy: true,
        dark: { image: IOS_SPLASH_IMAGE, backgroundColor: "#000000" },
      },
    },
  };
}

// Mods run in reverse plugin order, and expo-splash-screen rewrites the whole splash style, so
// the branding plugin sits right before it.
function withPluginOptions(
  plugin: Plugin,
  options: Record<string, Record<string, unknown>>,
): ReadonlyArray<Plugin> {
  const [name, upstream] = (Array.isArray(plugin) ? plugin : [plugin]) as [
    string,
    Record<string, unknown> | undefined,
  ];
  const overrides = options[name];
  const configured: Plugin = overrides ? [name, { ...upstream, ...overrides }] : plugin;
  return name === "expo-splash-screen"
    ? [ANDROID_SPLASH_BRANDING_PLUGIN, configured]
    : [configured];
}

export function applyUpcomputerAppConfig(
  config: ExpoConfig,
  variant: AppVariant,
  env: Readonly<Record<string, string | undefined>>,
): ExpoConfig {
  const { owner: _owner, ...upstream } = config;
  const branded = rebrand(upstream) as Omit<ExpoConfig, "owner">;
  // Strip upstream's associated domains; universal links for app.up.computer are re-added below
  // when T3CODE_IOS_TEAM_ID is set (passkeys still wait for a relying-party association file).
  // The upstream Icon Composer projects carry the T3 mark; the PNG icon applies.
  const {
    associatedDomains: _associatedDomains,
    appleTeamId: _appleTeamId,
    icon: _icon,
    ...ios
  } = branded.ios ?? {};
  // App links need our domain's assetlinks.json for our package and signing key (later phase).
  // A Firebase file (T3CODE_ANDROID_GOOGLE_SERVICES_FILE) is ours: only upstream's EAS
  // workflows set it to theirs, and they do not run here.
  const {
    intentFilters: _intentFilters,
    adaptiveIcon: _adaptiveIcon,
    ...android
  } = branded.android ?? {};
  // The EAS project and its update channel belong to upstream.
  const { projectId: _projectId, ...eas } = (branded.extra?.eas ?? {}) as Record<string, unknown>;
  const appleTeamId = env.T3CODE_IOS_TEAM_ID?.trim();
  const isIosPersonalTeamBuild = env.T3CODE_IOS_PERSONAL_TEAM === "1";
  // Release workflows pass one increasing number for both stores (.github/scripts/mobile-build-version.cjs).
  const buildNumber = env.T3CODE_MOBILE_BUILD_NUMBER?.trim();
  if (buildNumber && !/^[1-9][0-9]*$/.test(buildNumber)) {
    throw new Error("T3CODE_MOBILE_BUILD_NUMBER must be a positive integer.");
  }
  const options = pluginOptions(variant);

  return {
    ...branded,
    scheme: UPCOMPUTER_APP_SCHEMES[variant],
    updates: { enabled: false },
    ios: {
      ...ios,
      ...(appleTeamId
        ? {
            appleTeamId,
            ...(isIosPersonalTeamBuild
              ? {}
              : { associatedDomains: [`applinks:${UPCOMPUTER_HOSTED_APP_HOST}`] }),
          }
        : {}),
      ...(buildNumber ? { buildNumber } : {}),
    },
    android: {
      ...android,
      ...(buildNumber ? { versionCode: Number(buildNumber) } : {}),
      ...androidSelfUpdatePermissions(android, env),
      adaptiveIcon: {
        foregroundImage: ANDROID_VARIANT_ASSETS[variant].foreground,
        backgroundImage: ANDROID_VARIANT_ASSETS[variant].background,
        backgroundColor: ANDROID_VARIANT_ASSETS[variant].backgroundColor,
        monochromeImage: ANDROID_SHARED_ASSETS.monochrome,
      },
    },
    plugins: branded.plugins?.flatMap((plugin) => withPluginOptions(plugin, options)),
    extra: { ...branded.extra, eas },
  };
}

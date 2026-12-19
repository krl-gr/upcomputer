const fs = require("node:fs");
const path = require("node:path");
const { withAndroidStyles, withDangerousMod } = require("expo/config-plugins");

const ATTRIBUTE = "android:windowSplashScreenBrandingImage";
const DRAWABLE = "splashscreen_branding";

// Android 12+ draws the branding image 200 x 80dp at the bottom of the launch splash, and
// expo-splash-screen has no option for it. List this plugin before expo-splash-screen: mods run
// in reverse order, and that plugin rewrites the whole splash style.
module.exports = function withUpcomputerAndroidSplashBranding(config, { image, darkImage }) {
  const withStyle = withAndroidStyles(config, (config) => {
    const splash = config.modResults.resources.style?.find(
      (style) => style.$?.name === "Theme.App.SplashScreen",
    );
    if (!splash?.item?.some((item) => item.$?.name === "windowSplashScreenAnimatedIcon")) {
      throw new Error(
        "withUpcomputerAndroidSplashBranding: expo-splash-screen has not written Theme.App.SplashScreen yet. List this plugin before it.",
      );
    }
    splash.item = [
      ...splash.item.filter((item) => item.$?.name !== ATTRIBUTE),
      { $: { name: ATTRIBUTE }, _: `@drawable/${DRAWABLE}` },
    ];
    return config;
  });

  return withDangerousMod(withStyle, [
    "android",
    async (config) => {
      const res = path.join(config.modRequest.platformProjectRoot, "app/src/main/res");
      // The sources are 800 x 320 px, which is 200 x 80dp at xxxhdpi. Android scales them down.
      for (const [folder, source] of [
        ["drawable-xxxhdpi", image],
        ["drawable-night-xxxhdpi", darkImage],
      ]) {
        await fs.promises.mkdir(path.join(res, folder), { recursive: true });
        await fs.promises.copyFile(
          path.join(config.modRequest.projectRoot, source),
          path.join(res, folder, `${DRAWABLE}.png`),
        );
      }
      return config;
    },
  ]);
};

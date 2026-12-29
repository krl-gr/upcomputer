const { withAndroidStyles } = require("expo/config-plugins");

// react-native-screens centers a sheet that is narrower than the window with a left margin.
// Material's bottom sheet replaces that margin with the system bar's inset every time the insets
// arrive again, such as when a menu opens over the sheet, and the sheet jumps to the left edge.
// An app style of the same name replaces Material's.
const NAME = "Widget.Material3.BottomSheet.Modal";

module.exports = function withAndroidCenteredSheets(config) {
  return withAndroidStyles(config, (config) => {
    const { resources } = config.modResults;
    resources.style = (resources.style ?? []).filter((style) => style.$?.name !== NAME);
    resources.style.push({
      $: { name: NAME, parent: "Widget.Material3.BottomSheet" },
      item: [
        { _: "@dimen/m3_bottom_sheet_modal_elevation", $: { name: "android:elevation" } },
        { _: "false", $: { name: "marginLeftSystemWindowInsets" } },
        { _: "false", $: { name: "marginRightSystemWindowInsets" } },
      ],
    });
    return config;
  });
};

import { Image } from "expo-image";

// The icon people see on their home screen, whichever build variant is running.
const APP_ICON = require("../../../../../assets/prod/upcomputer-ios-1024.png");

/** The app icon on its own, with nothing drawn around it. */
export function UpdateAppIcon(props: { readonly size: number }) {
  return (
    <Image
      source={APP_ICON}
      accessibilityIgnoresInvertColors
      style={{ width: props.size, height: props.size }}
    />
  );
}

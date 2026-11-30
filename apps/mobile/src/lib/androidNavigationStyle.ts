export type AndroidNavigationStyle = "one-ui" | "material";

/** Up.computer's Android bar floats like the iPhone's capsule unless the user picks Material. */
export function resolveAndroidNavigationStyle(
  preference: AndroidNavigationStyle | undefined,
): AndroidNavigationStyle {
  return preference ?? "one-ui";
}

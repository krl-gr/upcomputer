import { UPCOMPUTER_PROTOCOL_SCHEME } from "@t3tools/shared/upcomputerIdentity";

export type UpcomputerAppVariant = "development" | "preview" | "production";

/** The URL scheme each build registers (app.config.upcomputer.ts). */
export const UPCOMPUTER_APP_SCHEMES: Readonly<Record<UpcomputerAppVariant, string>> = {
  development: `${UPCOMPUTER_PROTOCOL_SCHEME}-dev`,
  preview: `${UPCOMPUTER_PROTOCOL_SCHEME}-preview`,
  production: UPCOMPUTER_PROTOCOL_SCHEME,
};

/**
 * Every build routes every variant's scheme. Widget and Live Activity taps use the
 * production scheme in all builds: iOS hands those URLs to the containing app whatever
 * their scheme, and the extension's layout code cannot tell which build it belongs to.
 */
export const UPCOMPUTER_APP_LINK_PREFIXES: ReadonlyArray<string> = Object.values(
  UPCOMPUTER_APP_SCHEMES,
).map((scheme) => `${scheme}://`);

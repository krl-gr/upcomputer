/** Settings pages a Settings row opens. */
export const SETTINGS_PAGE_TARGETS = [
  "SettingsEnvironments",
  "SettingsNotifications",
  "SettingsThreads",
  "SettingsAbout",
  "SettingsArchive",
  "SettingsAppearance",
  "SettingsLanguage",
  "SettingsNavigation",
  "SettingsThreadRows",
  "SettingsOrganization",
  "SettingsProjectOverview",
  "SettingsEnvironmentSourceControl",
  "SettingsWorktrees",
  "SettingsLabs",
  "SettingsEnvironmentMaintenance",
  "SettingsProviderAccounts",
  "SettingsKeyboard",
  "SettingsVoice",
  "SettingsFollowUp",
  "SettingsScheduledTasks",
  "SettingsProjectGrouping",
  "SettingsClientStorage",
  "SettingsDiagnostics",
  "SettingsOpenSourceLicenses",
  "SettingsUsage",
] as const;

export type SettingsPageTarget = (typeof SETTINGS_PAGE_TARGETS)[number];

export type SettingsLegalDocumentTarget = "SettingsLegal";

/**
 * Each page's `settings.nav.<page>` tap name: desktop's settings path where it has the page, so
 * phone and desktop taps line up; a phone-only page has its own.
 */
const SETTINGS_NAV_PAGES: Readonly<Record<SettingsPageTarget, string>> = {
  SettingsEnvironments: "connections",
  SettingsNotifications: "notifications",
  SettingsThreads: "threads",
  SettingsAbout: "about",
  SettingsArchive: "archived",
  SettingsAppearance: "appearance",
  SettingsLanguage: "language",
  SettingsNavigation: "navigation",
  SettingsThreadRows: "thread_rows",
  SettingsOrganization: "general",
  SettingsProjectOverview: "projects",
  SettingsEnvironmentSourceControl: "source-control",
  SettingsWorktrees: "worktrees",
  SettingsLabs: "labs",
  SettingsEnvironmentMaintenance: "maintenance",
  SettingsProviderAccounts: "providers",
  SettingsKeyboard: "keybindings",
  SettingsVoice: "voice",
  SettingsFollowUp: "chat",
  SettingsScheduledTasks: "scheduled-tasks",
  SettingsProjectGrouping: "project_grouping",
  SettingsClientStorage: "storage",
  SettingsDiagnostics: "diagnostics",
  SettingsOpenSourceLicenses: "open-source-licenses",
  SettingsUsage: "usage",
};

export function settingsNavTrack(target: SettingsPageTarget): string {
  return `settings.nav.${SETTINGS_NAV_PAGES[target]}`;
}

import type { SettingsPageTarget } from "../settings/components/settings-page-targets";

/**
 * Each page's `settings.nav.<page>` tap name: desktop's settings path where it has the page, so
 * phone and desktop taps line up; a phone-only page has its own.
 */
const SETTINGS_NAV_PAGES: Readonly<Record<SettingsPageTarget, string>> = {
  SettingsEnvironments: "connections",
  SettingsAccess: "access",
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
  SettingsTools: "tools",
  SettingsProjectGrouping: "project_grouping",
  SettingsClientStorage: "storage",
  SettingsDiagnostics: "diagnostics",
  SettingsOpenSourceLicenses: "open-source-licenses",
  SettingsUsage: "usage",
  SettingsDiffs: "diffs",
};

export function settingsNavTrack(target: SettingsPageTarget): string {
  return `settings.nav.${SETTINGS_NAV_PAGES[target]}`;
}

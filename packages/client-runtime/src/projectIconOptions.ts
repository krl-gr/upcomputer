import {
  ProjectIconColor,
  ProjectMonogramText,
  type ProjectIconOverride,
} from "@t3tools/contracts/project";
import {
  countProjectMonogramGraphemes,
  firstProjectEmoji,
  projectMonogram,
} from "@t3tools/shared/projectMonogram";
import * as Schema from "effect/Schema";
import { msg, type Msg } from "gt-i18n";

import { resolveLucideIconName, sameLucideIcon, searchLucideIconNames } from "./lucideIcons.ts";

const isProjectMonogramText = Schema.is(ProjectMonogramText);

const DEFAULT_LUCIDE_ICON = "folder-code";
const SCRATCH_PROJECT_ICON = {
  kind: "lucide",
  name: "message-square-dashed",
  color: "gray",
} as const satisfies ProjectIconOverride;

export const PROJECT_ICON_CATEGORIES: ReadonlyArray<{
  readonly label: string | Msg;
  readonly icons: ReadonlyArray<string>;
}> = [
  {
    label: msg({ context: "icon picker section" })`Work`,
    icons: [
      "briefcase",
      "kanban",
      "list-todo",
      "clipboard-list",
      "calendar",
      "target",
      "flag",
      "trophy",
      "presentation",
      "chart-line",
      "chart-pie",
      "users",
      "message-square",
      "mail",
      "inbox",
      "megaphone",
      "handshake",
    ],
  },
  {
    label: msg({ context: "icon picker section" })`Code`,
    icons: [
      "folder-code",
      "code-2",
      "terminal",
      "braces",
      "bug",
      "git-branch",
      "git-pull-request",
      "git-merge",
      "git-commit-horizontal",
      "server",
      "database",
      "cpu",
      "bot",
      "sparkles",
      "workflow",
      "blocks",
      "puzzle",
      "cloud-cog",
    ],
  },
  {
    label: msg({ context: "icon picker section" })`Files`,
    icons: [
      "folder",
      "folder-open",
      "folder-git-2",
      "file",
      "file-text",
      "file-code",
      "files",
      "archive",
      "book-open",
      "notebook-pen",
      "bookmark",
      "image",
      "paperclip",
      "package",
    ],
  },
  {
    label: msg({ context: "icon picker section" })`Status`,
    icons: [
      "circle-check",
      "circle-alert",
      "circle-dot",
      "clock",
      "hourglass",
      "timer",
      "eye",
      "shield-check",
      "lock",
      "flame",
      "zap",
      "star",
      "heart",
      "pin",
      "bell",
    ],
  },
  {
    label: msg({ context: "icon picker section" })`Objects`,
    icons: [
      "rocket",
      "wrench",
      "cog",
      "lightbulb",
      "flask-conical",
      "key",
      "palette",
      "pen-tool",
      "camera",
      "music",
      "gamepad-2",
      "gift",
      "coffee",
      "shopping-bag",
      "brain",
    ],
  },
  {
    label: msg({ context: "icon picker section" })`Places`,
    icons: [
      "globe-2",
      "cloud",
      "smartphone",
      "monitor",
      "layers-3",
      "house",
      "map",
      "compass",
      "plane",
      "leaf",
      "sun",
      "moon",
    ],
  },
];

const CATEGORY_ICONS = PROJECT_ICON_CATEGORIES.flatMap((category) => category.icons);

export const PROJECT_EMOJI_CATEGORIES: ReadonlyArray<{
  readonly label: string | Msg;
  readonly emojis: ReadonlyArray<{ readonly emoji: string; readonly label: string | Msg }>;
}> = [
  {
    label: msg({ context: "emoji picker section" })`Work and tech`,
    emojis: [
      { emoji: "💻", label: msg({ context: "emoji name, project icon" })`Computer` },
      { emoji: "🖥️", label: msg({ context: "emoji name, project icon" })`Desktop` },
      { emoji: "⌨️", label: msg({ context: "emoji name, project icon" })`Keyboard` },
      { emoji: "📱", label: msg({ context: "emoji name, project icon" })`Mobile` },
      { emoji: "🌐", label: msg({ context: "emoji name, project icon" })`Web` },
      { emoji: "🤖", label: msg({ context: "emoji name, project icon" })`Robot` },
      { emoji: "🧠", label: msg({ context: "emoji name, project icon" })`Brain` },
      { emoji: "⚙️", label: msg({ context: "emoji name, project icon" })`Gear` },
      { emoji: "🛠️", label: msg({ context: "emoji name, project icon" })`Tools` },
      { emoji: "🧪", label: msg({ context: "emoji name, project icon" })`Test tube` },
      { emoji: "🗄️", label: msg({ context: "emoji name, project icon" })`Database` },
      { emoji: "☁️", label: msg({ context: "emoji name, project icon" })`Cloud` },
      { emoji: "📦", label: msg({ context: "emoji name, project icon" })`Package` },
      { emoji: "🔒", label: msg({ context: "emoji name, project icon" })`Lock` },
    ],
  },
  {
    label: msg({ context: "emoji picker section" })`Ideas and status`,
    emojis: [
      { emoji: "🚀", label: msg({ context: "emoji name, project icon" })`Rocket` },
      { emoji: "✨", label: msg({ context: "emoji name, project icon" })`Sparkles` },
      { emoji: "⚡", label: msg({ context: "emoji name, project icon" })`Lightning` },
      { emoji: "🔥", label: msg({ context: "emoji name, project icon" })`Fire` },
      { emoji: "💡", label: msg({ context: "emoji name, project icon" })`Idea` },
      { emoji: "🧩", label: msg({ context: "emoji name, project icon" })`Puzzle` },
      { emoji: "📊", label: msg({ context: "emoji name, project icon" })`Chart` },
      { emoji: "📚", label: msg({ context: "emoji name, project icon" })`Books` },
    ],
  },
  {
    label: msg({ context: "emoji picker section" })`Fun and life`,
    emojis: [
      { emoji: "🎮", label: msg({ context: "emoji name, project icon" })`Game` },
      { emoji: "🎵", label: msg({ context: "emoji name, project icon" })`Music` },
      { emoji: "🎬", label: msg({ context: "emoji name, project icon" })`Movie` },
      { emoji: "🖼️", label: msg({ context: "emoji name, project icon" })`Picture` },
      { emoji: "🛍️", label: msg({ context: "emoji name, project icon" })`Shopping` },
      { emoji: "🦄", label: msg({ context: "emoji name, project icon" })`Unicorn` },
      { emoji: "🐙", label: msg({ context: "emoji name, project icon" })`Octopus` },
      { emoji: "🌱", label: msg({ context: "emoji name, project icon" })`Seedling` },
    ],
  },
];

export const PROJECT_EMOJIS = PROJECT_EMOJI_CATEGORIES.flatMap((category) => category.emojis);

export interface ProjectIconDraft {
  readonly mode: ProjectIconOverride["kind"];
  readonly iconName: string;
  readonly color: ProjectIconColor;
  readonly letters: string;
  readonly emoji: string;
}

export function deriveProjectIconColor(projectName: string): ProjectIconColor {
  const seed = projectName.normalize("NFKC").trim().toLowerCase() || "project";
  let index = 0;
  for (const glyph of seed) {
    index = (index * 31 + (glyph.codePointAt(0) ?? 0)) % ProjectIconColor.literals.length;
  }
  return ProjectIconColor.literals[index] ?? "blue";
}

export function initialProjectIconDraft(
  current: ProjectIconOverride | null | undefined,
  projectName: string,
): ProjectIconDraft {
  const automaticColor = deriveProjectIconColor(projectName);
  const automaticMonogram = projectMonogram(projectName);
  let currentIconName = DEFAULT_LUCIDE_ICON;
  if (current?.kind === "lucide") {
    const curatedMatch = CATEGORY_ICONS.find((icon) => sameLucideIcon(icon, current.name));
    currentIconName = curatedMatch ?? resolveLucideIconName(current.name) ?? current.name;
  }
  return {
    mode: current?.kind ?? "lucide",
    iconName: currentIconName,
    color: current && current.kind !== "emoji" ? current.color : automaticColor,
    letters: current?.kind === "monogram" ? current.text : automaticMonogram,
    emoji: current?.kind === "emoji" ? current.emoji : "💻",
  };
}

export function isValidProjectMonogram(text: string): boolean {
  if (!isProjectMonogramText(text)) return false;
  return countProjectMonogramGraphemes(text) <= 2;
}

export function firstEmoji(value: string): string | null {
  return firstProjectEmoji(value);
}

/** Null when the monogram letters or the emoji are not valid yet. */
export function projectIconFromDraft(draft: ProjectIconDraft): ProjectIconOverride | null {
  if (draft.mode === "lucide") {
    return { kind: "lucide", name: draft.iconName, color: draft.color };
  }
  if (draft.mode === "emoji") {
    const emoji = firstEmoji(draft.emoji);
    return emoji ? { kind: "emoji", emoji } : null;
  }
  const text = draft.letters.normalize("NFKC").trim().toUpperCase();
  return isValidProjectMonogram(text) ? { kind: "monogram", text, color: draft.color } : null;
}

export function filterProjectIconNames(query: string): ReadonlyArray<string> {
  return searchLucideIconNames(query, CATEGORY_ICONS) ?? CATEGORY_ICONS;
}

export function formatProjectIconLabel(name: string): string {
  return name
    .split("-")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export function describeProjectIcon(
  projectIcon: ProjectIconOverride | null | undefined,
  faviconPath: string | null | undefined,
  resolve: (message: string | Msg) => string,
): string {
  if (projectIcon?.kind === "lucide") return `${projectIcon.name} · ${projectIcon.color}`;
  if (projectIcon?.kind === "monogram") return `${projectIcon.text} · ${projectIcon.color}`;
  if (projectIcon?.kind === "emoji") return projectIcon.emoji;
  return faviconPath ?? resolve(msg("Automatic"));
}

export function defaultProjectIcon(project: { readonly isScratch?: boolean }): {
  readonly faviconPath: null;
  readonly projectIcon: ProjectIconOverride | null;
} {
  return { faviconPath: null, projectIcon: project.isScratch ? SCRATCH_PROJECT_ICON : null };
}

export function hasDefaultProjectIcon(project: {
  readonly isScratch?: boolean;
  readonly faviconPath?: string | null;
  readonly projectIcon?: ProjectIconOverride | null;
}): boolean {
  if (project.faviconPath != null) return false;
  const icon = project.projectIcon ?? null;
  if (!project.isScratch) return icon === null;
  return (
    icon?.kind === "lucide" &&
    icon.name === SCRATCH_PROJECT_ICON.name &&
    icon.color === SCRATCH_PROJECT_ICON.color
  );
}

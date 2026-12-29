import type { ThemeAppearance, ThemeColors, ThemeDefinition } from "@t3tools/shared/themePalettes";
import { UPCOMPUTER_THEME } from "@t3tools/shared/themePalettes";
import { getThemeColorsForMode } from "@t3tools/shared/themeFile";

import type { NewYearScene } from "../newYearTheme";
import type { SnowLook } from "./composerSnow";

interface Tones {
  readonly canvas: string;
  readonly raised: string;
  readonly overlay: string;
  readonly text: string;
  readonly muted: string;
  readonly border: string;
  readonly input: string;
  readonly hover: string;
  readonly message: string;
  readonly messageText: string;
  readonly code: string;
  readonly codeText: string;
  readonly codeComment: string;
  readonly link: string;
  /** Solid buttons, switches and links. */
  readonly action: string;
  readonly actionHover: string;
  readonly onAction: string;
  readonly bad: string;
  readonly badSurface: string;
  readonly warn: string;
  readonly warnSurface: string;
  readonly sidebar: string;
  readonly sidebarText: string;
  readonly sidebarMuted: string;
  readonly sidebarRow: string;
  readonly sidebarBorder: string;
  readonly terminal: string;
  readonly selection: string;
  readonly keyword: string;
  readonly string: string;
  readonly number: string;
}

function colorsOf(tones: Tones, appearance: ThemeAppearance): ThemeColors {
  return {
    // Search matches keep the app's own yellow.
    ...(getThemeColorsForMode(UPCOMPUTER_THEME, appearance) ?? UPCOMPUTER_THEME.colors),
    canvas: tones.canvas,
    chrome: tones.canvas,
    toolbar: tones.canvas,
    toolbarForeground: tones.text,
    toolbarBorder: tones.border,
    toolbarControl: tones.raised,
    toolbarControlForeground: tones.text,
    toolbarControlHover: tones.hover,
    surface: tones.raised,
    surfaceRaised: tones.raised,
    surfaceOverlay: tones.overlay,
    text: tones.text,
    textMuted: tones.muted,
    border: tones.border,
    input: tones.input,
    focus: tones.link,
    accent: tones.action,
    accentForeground: tones.onAction,
    secondary: tones.hover,
    secondaryForeground: tones.text,
    muted: tones.hover,
    mutedForeground: tones.muted,
    placeholder: tones.muted,
    secondaryLabel: tones.muted,
    iconMuted: tones.muted,
    error: tones.bad,
    errorForeground: tones.bad,
    errorSurface: tones.badSurface,
    warning: tones.warn,
    warningForeground: tones.warn,
    warningSurface: tones.warnSurface,
    update: tones.link,
    updateForeground: tones.link,
    updateSurface: tones.hover,
    accentSurface: tones.hover,
    accentSurfaceForeground: tones.text,
    messageSurface: tones.message,
    messageForeground: tones.messageText,
    messageAction: tones.action,
    messageActionForeground: tones.onAction,
    messageActionHover: tones.actionHover,
    codeBackground: tones.code,
    codeForeground: tones.codeText,
    sidebar: tones.sidebar,
    sidebarForeground: tones.sidebarText,
    sidebarMutedForeground: tones.sidebarMuted,
    sidebarControlSurface: tones.sidebarRow,
    sidebarRowHover: tones.sidebarRow,
    sidebarRowActive: tones.sidebarRow,
    sidebarRowSelected: tones.sidebarRow,
    sidebarBorder: tones.sidebarBorder,
    terminalBackground: tones.terminal,
    terminalForeground: tones.codeText,
    terminalCursor: tones.link,
    terminalSelection: tones.selection,
    terminalScrollbar: tones.border,
    terminalScrollbarHover: tones.muted,
  };
}

function paletteOf(
  scene: NewYearScene,
  appearance: ThemeAppearance,
  tones: Tones,
): ThemeDefinition {
  // One id per light: `newYear.css` reads it for what a palette cannot hold.
  const id = `new-year-${scene}-${appearance}`;
  return {
    id,
    label: id,
    appearance,
    colors: colorsOf(tones, appearance),
    syntax: {
      [appearance]: {
        foreground: { color: tones.codeText },
        keyword: { color: tones.keyword },
        operator: { color: tones.keyword },
        function: { color: tones.link },
        type: { color: tones.link },
        constructor: { color: tones.link },
        property: { color: tones.codeText },
        variable: { color: tones.codeText },
        string: { color: tones.string },
        number: { color: tones.number },
        boolean: { color: tones.number },
        constant: { color: tones.number },
        attribute: { color: tones.number },
        tag: { color: tones.keyword },
        comment: { color: tones.codeComment },
        punctuation: { color: tones.codeText },
      },
    },
  };
}

const LIGHT_SHARED = {
  overlay: "#ffffff",
  onAction: "#ffffff",
  bad: "#b02a34",
  badSurface: "#fae6e8",
  warn: "#8a4b00",
  warnSurface: "#fdf0da",
  link: "#2156b8",
  keyword: "#7a35ac",
  string: "#1b6f52",
  sidebarMuted: "#2f3e68",
} as const;

const DUSK_LIGHT: Tones = {
  ...LIGHT_SHARED,
  canvas: "#f4f7fd",
  raised: "#fbfcff",
  text: "#1c2b4e",
  muted: "#54638a",
  border: "#d8e1f1",
  input: "#c3d0e8",
  hover: "#e6edf9",
  message: "#e0eafa",
  messageText: "#14234a",
  code: "#eaf0fa",
  codeText: "#1e2c50",
  codeComment: "#54638a",
  action: "#bb4426",
  actionHover: "#a63a1f",
  sidebar: "#ecf3fd",
  sidebarText: "#263a64",
  sidebarRow: "#d6e3f5",
  sidebarBorder: "#cddaf0",
  terminal: "#f4f7fd",
  selection: "#c8d8f2",
  number: "#a83f16",
};

const NIGHT_TRAIN_LIGHT: Tones = {
  ...LIGHT_SHARED,
  canvas: "#f4f6fd",
  raised: "#fafbff",
  text: "#1c2a4d",
  muted: "#566489",
  border: "#d9e0f2",
  input: "#c4cee8",
  hover: "#e6ebf9",
  message: "#e3eafb",
  messageText: "#14224a",
  code: "#eaeffb",
  codeText: "#1e2c50",
  codeComment: "#54638a",
  action: "#bd4528",
  actionHover: "#a83b21",
  sidebar: "#e7edfb",
  sidebarText: "#283a66",
  sidebarRow: "#d3dcf3",
  sidebarBorder: "#cad5ee",
  terminal: "#f4f6fd",
  selection: "#c9d5f2",
  number: "#a63e16",
};

const DUSK_DARK: Tones = {
  canvas: "#36406f",
  raised: "#3e4879",
  overlay: "#3f4a7c",
  text: "#f6f3ff",
  muted: "#cfcdf0",
  border: "#535d8b",
  input: "#6670a0",
  hover: "#485284",
  message: "#575d97",
  messageText: "#fdfbff",
  code: "#252c55",
  codeText: "#efedff",
  codeComment: "#bcbde2",
  link: "#abccff",
  action: "#ffb592",
  actionHover: "#ffc6aa",
  onAction: "#451a0c",
  bad: "#ffb3b0",
  badSurface: "#573f6b",
  warn: "#ffd08a",
  warnSurface: "#54496a",
  sidebar: "#2c3665",
  sidebarText: "#e8e8ff",
  sidebarMuted: "#d9dcf8",
  sidebarRow: "#464f7e",
  sidebarBorder: "#4a5484",
  terminal: "#252c55",
  selection: "#4a5590",
  keyword: "#dcbdff",
  string: "#bfe6b4",
  number: "#ffc09c",
};

const NIGHT_TRAIN_DARK: Tones = {
  canvas: "#141d43",
  raised: "#1b2551",
  overlay: "#1e2958",
  text: "#eef1ff",
  muted: "#b6c1e8",
  border: "#333e68",
  input: "#46527f",
  hover: "#263160",
  message: "#2f3d75",
  messageText: "#f6f8ff",
  code: "#0d1534",
  codeText: "#e6ebff",
  codeComment: "#a3afd9",
  link: "#9fc6ff",
  action: "#ffae66",
  actionHover: "#ffc08a",
  onAction: "#3b1c06",
  bad: "#ffa3a0",
  badSurface: "#3b2450",
  warn: "#ffd08a",
  warnSurface: "#3a3350",
  sidebar: "#10183a",
  sidebarText: "#d9e1fd",
  sidebarMuted: "#aebae4",
  sidebarRow: "#243156",
  sidebarBorder: "#2b3761",
  terminal: "#0d1534",
  selection: "#2f3f7c",
  keyword: "#d3b2ff",
  string: "#bfe6b4",
  number: "#ffb98e",
};

export const NEW_YEAR_PALETTES: Readonly<
  Record<NewYearScene, Readonly<Record<ThemeAppearance, ThemeDefinition>>>
> = {
  dusk: {
    light: paletteOf("dusk", "light", DUSK_LIGHT),
    dark: paletteOf("dusk", "dark", DUSK_DARK),
  },
  "night-train": {
    light: paletteOf("night-train", "light", NIGHT_TRAIN_LIGHT),
    dark: paletteOf("night-train", "dark", NIGHT_TRAIN_DARK),
  },
};

export const COMPOSER_SNOW: Readonly<
  Record<NewYearScene, Readonly<Record<ThemeAppearance, SnowLook>>>
> = {
  dusk: {
    light: { seed: 11, colors: ["#ffffff", "#f6f9ff", "#a9bfe4"], flake: "#b9cbeb" },
    dark: {
      seed: 11,
      colors: ["#eeeaff", "#c9c6f0", "#9292cc"],
      flake: "#eeeaff",
      warm: [170, 360, "rgba(255,176,138,.42)"],
    },
  },
  "night-train": {
    light: { seed: 17, colors: ["#ffffff", "#f1f5ff", "#b4c4ea"], flake: "#bccbee" },
    dark: {
      seed: 17,
      colors: ["#dfe7ff", "#aebcec", "#6f83c4"],
      flake: "#dfe7ff",
      warm: [400, 420, "rgba(255,176,110,.34)"],
    },
  },
};

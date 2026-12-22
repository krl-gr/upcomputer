/**
 * Outline icons from iconmcp (https://iconmcp.com, MIT, Copyright (c) 2026 UI8), drawn on a
 * 16-unit grid. Generated from the library's SVGs; add an icon by fetching it with get_icon.
 * `*-fill`, `*-inset` and `filter-lines` are drawn here: filled variants and the three narrowing
 * lines, for the SF Symbols Android shows in their place.
 * `paperclip` is Tabler's (MIT, already in the app), scaled to this grid.
 * `square-check` is drawn here too: `circle-check`'s mark in a square, a task's own tab.
 * So are `cursor-click`, `history` and `shapes` (Artifacts), after the desktop's Lucide icons.
 */
export type UpIconElement =
  | { readonly kind: "path"; readonly d: string; readonly fill?: true }
  | {
      readonly kind: "circle";
      readonly cx: number;
      readonly cy: number;
      readonly r: number;
      readonly fill?: true;
    }
  | {
      readonly kind: "ellipse";
      readonly cx: number;
      readonly cy: number;
      readonly rx: number;
      readonly ry: number;
      readonly fill?: true;
    }
  | {
      readonly kind: "line";
      readonly x1: number;
      readonly y1: number;
      readonly x2: number;
      readonly y2: number;
    }
  | {
      readonly kind: "rect";
      readonly x: number;
      readonly y: number;
      readonly width: number;
      readonly height: number;
      readonly rx: number;
      readonly fill?: true;
    };

export interface UpIconData {
  /** Degrees around the grid's center. */
  readonly rotate?: number;
  readonly elements: ReadonlyArray<UpIconElement>;
}

export const UP_ICONS = {
  "alarm-clock": {
    elements: [
      { kind: "circle", cx: 8, cy: 8.5, r: 5 },
      { kind: "path", d: "M8 6 L8 8.5 L10 9.75" },
      { kind: "line", x1: 1.75, y1: 4.25, x2: 4, y2: 2 },
      { kind: "line", x1: 14.25, y1: 4.25, x2: 12, y2: 2 },
      { kind: "line", x1: 4.46, y1: 12.04, x2: 3.25, y2: 13.25 },
      { kind: "line", x1: 11.54, y1: 12.04, x2: 12.75, y2: 13.25 },
    ],
  },
  alert: {
    elements: [
      {
        kind: "path",
        d: "M9.311 4.36 L13.012 11.022 C13.567 12.021 12.844 13.25 11.701 13.25 L4.299 13.25 C3.156 13.25 2.433 12.021 2.988 11.022 L6.689 4.36 C7.26 3.332 8.74 3.332 9.311 4.36 Z",
      },
      { kind: "line", x1: 8, y1: 6.25, x2: 8, y2: 8.75 },
      { kind: "circle", cx: 8, cy: 10.9, r: 0.66, fill: true },
    ],
  },
  "alert-circle": {
    elements: [
      { kind: "circle", cx: 8, cy: 8, r: 6 },
      { kind: "line", x1: 8, y1: 5.25, x2: 8, y2: 8.75 },
      { kind: "circle", cx: 8, cy: 11.15, r: 0.66, fill: true },
    ],
  },
  "align-left": {
    elements: [
      { kind: "line", x1: 2.25, y1: 3.25, x2: 13.75, y2: 3.25 },
      { kind: "line", x1: 2.25, y1: 6.375, x2: 9.75, y2: 6.375 },
      { kind: "line", x1: 2.25, y1: 9.625, x2: 13.75, y2: 9.625 },
      { kind: "line", x1: 2.25, y1: 12.75, x2: 9.75, y2: 12.75 },
    ],
  },
  archive: {
    elements: [
      { kind: "rect", x: 1.75, y: 2.75, width: 12.5, height: 3.5, rx: 1 },
      {
        kind: "path",
        d: "M2.75 6.25 L2.75 11.25 C2.75 12.355 3.645 13.25 4.75 13.25 L11.25 13.25 C12.355 13.25 13.25 12.355 13.25 11.25 L13.25 6.25",
      },
      { kind: "line", x1: 6.5, y1: 9, x2: 9.5, y2: 9 },
    ],
  },
  "arrow-circle-down": {
    rotate: 90,
    elements: [
      { kind: "circle", cx: 8, cy: 8, r: 6 },
      { kind: "line", x1: 5, y1: 8, x2: 11, y2: 8 },
      { kind: "path", d: "M8.75 5.75 L11 8 L8.75 10.25" },
    ],
  },
  "arrow-circle-right": {
    elements: [
      { kind: "circle", cx: 8, cy: 8, r: 6 },
      { kind: "line", x1: 5, y1: 8, x2: 11, y2: 8 },
      { kind: "path", d: "M8.75 5.75 L11 8 L8.75 10.25" },
    ],
  },
  "arrow-circle-up": {
    rotate: -90,
    elements: [
      { kind: "circle", cx: 8, cy: 8, r: 6 },
      { kind: "line", x1: 5, y1: 8, x2: 11, y2: 8 },
      { kind: "path", d: "M8.75 5.75 L11 8 L8.75 10.25" },
    ],
  },
  "arrow-down": {
    rotate: 90,
    elements: [
      { kind: "line", x1: 2.75, y1: 8, x2: 13.25, y2: 8 },
      { kind: "path", d: "M8.5 3.25 L13.25 8 L8.5 12.75" },
    ],
  },
  "arrow-left": {
    rotate: 180,
    elements: [
      { kind: "line", x1: 2.75, y1: 8, x2: 13.25, y2: 8 },
      { kind: "path", d: "M8.5 3.25 L13.25 8 L8.5 12.75" },
    ],
  },
  "arrow-right": {
    elements: [
      { kind: "line", x1: 2.75, y1: 8, x2: 13.25, y2: 8 },
      { kind: "path", d: "M8.5 3.25 L13.25 8 L8.5 12.75" },
    ],
  },
  "arrow-up": {
    rotate: -90,
    elements: [
      { kind: "line", x1: 2.75, y1: 8, x2: 13.25, y2: 8 },
      { kind: "path", d: "M8.5 3.25 L13.25 8 L8.5 12.75" },
    ],
  },
  "arrow-up-right": {
    elements: [
      { kind: "line", x1: 3.5, y1: 12.5, x2: 12.5, y2: 3.5 },
      { kind: "path", d: "M6 3.5 L12.5 3.5 L12.5 10" },
    ],
  },
  "arrow-up-right-circle": {
    elements: [
      { kind: "circle", cx: 8, cy: 8, r: 6 },
      { kind: "line", x1: 4.875, y1: 11.125, x2: 11, y2: 5 },
      { kind: "path", d: "M6.5 5 L11 5 L11 9.5" },
    ],
  },
  ban: {
    elements: [
      { kind: "circle", cx: 8, cy: 8, r: 6 },
      { kind: "line", x1: 3.76, y1: 3.76, x2: 12.24, y2: 12.24 },
    ],
  },
  "bar-chart": {
    elements: [
      { kind: "rect", x: 2.25, y: 8.5, width: 2, height: 5, rx: 0.6 },
      { kind: "rect", x: 7, y: 2.5, width: 2, height: 11, rx: 0.6 },
      { kind: "rect", x: 11.75, y: 5.5, width: 2, height: 8, rx: 0.6 },
    ],
  },
  bell: {
    elements: [
      {
        kind: "path",
        d: "M3.75 10.75 V6.5 A4.25 4.25 0 0 1 12.25 6.5 V10.75 L13.25 11.75 H2.75 Z",
      },
      { kind: "line", x1: 6.5, y1: 13.75, x2: 9.5, y2: 13.75 },
    ],
  },
  "bell-dot": {
    elements: [
      {
        kind: "path",
        d: "M12.248 6.359 A4.25 4.25 0 0 1 12.25 6.5 L12.25 10.75 L13.25 11.75 L2.75 11.75 L3.75 10.75 L3.75 6.5 A4.25 4.25 0 0 1 9.545 2.541",
      },
      { kind: "line", x1: 6.5, y1: 13.75, x2: 9.5, y2: 13.75 },
      {
        kind: "path",
        d: "M13.625 3.5 A1.375 1.375 0 1 1 10.875 3.5 A1.375 1.375 0 1 1 13.625 3.5 Z M12.75 3.5 A0.5 0.5 0 1 1 11.75 3.5 A0.5 0.5 0 1 1 12.75 3.5 Z",
      },
    ],
  },
  bolt: {
    elements: [
      {
        kind: "path",
        d: "M8.772 2.336 L3.183 8.753 C3.014 8.947 3.152 9.25 3.409 9.25 L7.137 9.25 C7.326 9.25 7.467 9.421 7.432 9.606 L6.708 13.41 C6.65 13.711 7.027 13.895 7.228 13.664 L12.817 7.247 C12.986 7.053 12.848 6.75 12.591 6.75 L8.863 6.75 C8.674 6.75 8.533 6.579 8.568 6.394 L9.292 2.59 C9.35 2.289 8.973 2.105 8.772 2.336 Z",
      },
    ],
  },
  brain: {
    elements: [
      {
        kind: "path",
        d: "M8 3.5 A2.25 2.25 0 0 0 4 4.25 A2.5 2.5 0 0 0 2.75 8.5 A2.5 2.5 0 0 0 5 12.75 A2 2 0 0 0 8 13",
      },
      {
        kind: "path",
        d: "M8 3.5 A2.25 2.25 0 0 1 12 4.25 A2.5 2.5 0 0 1 13.25 8.5 A2.5 2.5 0 0 1 11 12.75 A2 2 0 0 1 8 13",
      },
      { kind: "line", x1: 8, y1: 3.5, x2: 8, y2: 13 },
    ],
  },
  brush: {
    elements: [
      { kind: "path", d: "M7.25 7.5 L11.5 3.25 A1.591 1.591 0 0 1 13.75 5.5 L9.5 9.75" },
      {
        kind: "path",
        d: "M1.75 14 C3 13.25 2.5 12.75 2.75 11.75 C3 10.5 4 9.75 5.25 9.75 A2.25 2.25 0 0 1 7.5 12 C7.5 13.25 6.5 14 5.25 14 Z",
      },
    ],
  },
  calendar: {
    elements: [
      { kind: "rect", x: 2.25, y: 3.25, width: 11.5, height: 10.5, rx: 2 },
      { kind: "line", x1: 5.5, y1: 1.75, x2: 5.5, y2: 4.5 },
      { kind: "line", x1: 10.5, y1: 1.75, x2: 10.5, y2: 4.5 },
      { kind: "line", x1: 2.25, y1: 7, x2: 13.75, y2: 7 },
    ],
  },
  "calendar-clock": {
    elements: [
      {
        kind: "path",
        d: "M7.25 13.75 L4.25 13.75 C3.145 13.75 2.25 12.855 2.25 11.75 L2.25 5.25 C2.25 4.145 3.145 3.25 4.25 3.25 L11.875 3.25 C12.911 3.25 13.75 4.089 13.75 5.125 L13.75 7",
      },
      { kind: "line", x1: 5.5, y1: 1.75, x2: 5.5, y2: 4.5 },
      { kind: "line", x1: 10.5, y1: 1.75, x2: 10.5, y2: 4.5 },
      { kind: "line", x1: 2.25, y1: 7, x2: 13.75, y2: 7 },
      { kind: "circle", cx: 11.5, cy: 11.5, r: 2.75 },
      { kind: "path", d: "M11.5 11 L11.5 11.5 L12.75 11.5" },
    ],
  },
  camera: {
    elements: [
      {
        kind: "path",
        d: "M3.375 5 L4.75 5 L5.559 3.705 C5.833 3.266 6.314 3 6.831 3 L9.169 3 C9.686 3 10.167 3.266 10.441 3.705 L11.25 5 L12.625 5 C13.384 5 14 5.616 14 6.375 L14 11.5 C14 12.328 13.328 13 12.5 13 L3.5 13 C2.672 13 2 12.328 2 11.5 L2 6.375 C2 5.616 2.616 5 3.375 5 Z",
      },
      { kind: "circle", cx: 8, cy: 8.75, r: 2.5 },
    ],
  },
  car: {
    elements: [
      {
        kind: "path",
        d: "M3.25 11.5 L2.5 11.5 C2.086 11.5 1.75 11.164 1.75 10.75 L1.75 9.052 C1.75 8.583 2.076 8.178 2.533 8.076 L3.485 7.865 C3.807 7.793 4.073 7.567 4.196 7.26 L5.249 4.629 C5.4 4.249 5.768 4 6.177 4 L9.65 4 C10.019 4 10.359 4.204 10.532 4.529 L12.072 7.417 C12.187 7.632 12.376 7.797 12.604 7.883 L13.601 8.257 C13.991 8.403 14.25 8.776 14.25 9.193 L14.25 10.75 C14.25 11.164 13.914 11.5 13.5 11.5 L12.75 11.5",
      },
      { kind: "line", x1: 3.75, y1: 7.75, x2: 12.25, y2: 7.75 },
      { kind: "line", x1: 6.25, y1: 11.5, x2: 9.75, y2: 11.5 },
      { kind: "circle", cx: 4.75, cy: 11.5, r: 1.5 },
      { kind: "circle", cx: 11.25, cy: 11.5, r: 1.5 },
    ],
  },
  "case-sensitive": {
    elements: [
      { kind: "path", d: "M1.5 12.75 L4.5 3.25 L7.5 12.75" },
      { kind: "line", x1: 2.5, y1: 9.75, x2: 6.5, y2: 9.75 },
      { kind: "circle", cx: 11.5, cy: 10.5, r: 2.25 },
      { kind: "line", x1: 13.75, y1: 8.25, x2: 13.75, y2: 12.75 },
    ],
  },
  check: { elements: [{ kind: "path", d: "M2.75 8.5 L6.25 12 L13.25 4.5" }] },
  "chevron-down": {
    rotate: 90,
    elements: [{ kind: "path", d: "M5.875 3.75 L10.125 8 L5.875 12.25" }],
  },
  "chevron-left": {
    rotate: 180,
    elements: [{ kind: "path", d: "M5.875 3.75 L10.125 8 L5.875 12.25" }],
  },
  "chevron-right": {
    elements: [{ kind: "path", d: "M5.875 3.75 L10.125 8 L5.875 12.25" }],
  },
  "chevron-up": {
    rotate: -90,
    elements: [{ kind: "path", d: "M5.875 3.75 L10.125 8 L5.875 12.25" }],
  },
  "chevrons-left": {
    rotate: 180,
    elements: [
      { kind: "path", d: "M3.75 4.5 L7.25 8 L3.75 11.5" },
      { kind: "path", d: "M8.75 4.5 L12.25 8 L8.75 11.5" },
    ],
  },
  "chevrons-right": {
    elements: [
      { kind: "path", d: "M3.75 4.5 L7.25 8 L3.75 11.5" },
      { kind: "path", d: "M8.75 4.5 L12.25 8 L8.75 11.5" },
    ],
  },
  "chevrons-up-down": {
    elements: [
      { kind: "path", d: "M4.75 6 L8 2.75 L11.25 6" },
      { kind: "path", d: "M4.75 10 L8 13.25 L11.25 10" },
    ],
  },
  circle: {
    elements: [{ kind: "circle", cx: 8, cy: 8, r: 6 }],
  },
  "circle-check": {
    elements: [
      { kind: "circle", cx: 8, cy: 8, r: 6 },
      { kind: "path", d: "M5.25 8.25 L7.25 10.25 L10.75 6.25" },
    ],
  },
  "circle-dashed": {
    elements: [
      { kind: "path", d: "M13.88 9.196 A6 6 0 0 1 13.003 11.312" },
      { kind: "path", d: "M11.312 13.003 A6 6 0 0 1 9.196 13.88" },
      { kind: "path", d: "M6.804 13.88 A6 6 0 0 1 4.688 13.003" },
      { kind: "path", d: "M2.997 11.312 A6 6 0 0 1 2.12 9.196" },
      { kind: "path", d: "M2.12 6.804 A6 6 0 0 1 2.997 4.688" },
      { kind: "path", d: "M4.688 2.997 A6 6 0 0 1 6.804 2.12" },
      { kind: "path", d: "M9.196 2.12 A6 6 0 0 1 11.312 2.997" },
      { kind: "path", d: "M13.003 4.688 A6 6 0 0 1 13.88 6.804" },
    ],
  },
  "circle-fill": { elements: [{ kind: "circle", cx: 8, cy: 8, r: 6.5, fill: true }] },
  "circle-dashed-inset": {
    elements: [
      { kind: "path", d: "M13.88 9.196 A6 6 0 0 1 13.003 11.312" },
      { kind: "path", d: "M11.312 13.003 A6 6 0 0 1 9.196 13.88" },
      { kind: "path", d: "M6.804 13.88 A6 6 0 0 1 4.688 13.003" },
      { kind: "path", d: "M2.997 11.312 A6 6 0 0 1 2.12 9.196" },
      { kind: "path", d: "M2.12 6.804 A6 6 0 0 1 2.997 4.688" },
      { kind: "path", d: "M4.688 2.997 A6 6 0 0 1 6.804 2.12" },
      { kind: "path", d: "M9.196 2.12 A6 6 0 0 1 11.312 2.997" },
      { kind: "path", d: "M13.003 4.688 A6 6 0 0 1 13.88 6.804" },
      { kind: "circle", cx: 8, cy: 8, r: 3, fill: true },
    ],
  },
  "circle-inset": {
    elements: [
      { kind: "circle", cx: 8, cy: 8, r: 6 },
      { kind: "circle", cx: 8, cy: 8, r: 3, fill: true },
    ],
  },
  clock: {
    elements: [
      { kind: "circle", cx: 8, cy: 8, r: 6 },
      { kind: "path", d: "M8 4.75 L8 8 L10.5 9.5" },
    ],
  },
  "clock-user": {
    elements: [
      { kind: "path", d: "M6.958 13.909 A6 6 0 1 1 13.977 7.477" },
      { kind: "path", d: "M8 4.75 L8 8 L5.5 9.5" },
      {
        kind: "path",
        d: "M13 10 A1.25 1.25 0 1 1 10.5 10 A1.25 1.25 0 1 1 13 10 Z M9.25 14.25 C9.55 12.85 10.5 12.1 11.75 12.1 C13 12.1 13.95 12.85 14.25 14.25",
      },
    ],
  },
  close: {
    elements: [
      { kind: "line", x1: 3.75, y1: 3.75, x2: 12.25, y2: 12.25 },
      { kind: "line", x1: 12.25, y1: 3.75, x2: 3.75, y2: 12.25 },
    ],
  },
  cloud: {
    elements: [
      {
        kind: "path",
        d: "M4.75 12 A2.75 2.75 0 0 1 4.5 6.5 A3.5 3.5 0 0 1 11 6 A3 3 0 0 1 11 12 Z",
      },
    ],
  },
  code: {
    elements: [
      { kind: "path", d: "M5.25 4 L1.75 8 L5.25 12" },
      { kind: "path", d: "M10.75 4 L14.25 8 L10.75 12" },
      { kind: "line", x1: 9.25, y1: 2.75, x2: 6.75, y2: 13.25 },
    ],
  },
  "collapse-diagonal": {
    rotate: 90,
    elements: [
      { kind: "line", x1: 13.25, y1: 2.75, x2: 9.25, y2: 6.75 },
      { kind: "path", d: "M9.25 3.5 L9.25 6.75 L12.5 6.75" },
      { kind: "line", x1: 2.75, y1: 13.25, x2: 6.75, y2: 9.25 },
      { kind: "path", d: "M3.5 9.25 L6.75 9.25 L6.75 12.5" },
    ],
  },
  compass: {
    elements: [
      { kind: "circle", cx: 8, cy: 8, r: 6 },
      {
        kind: "path",
        d: "M10.106 6.419 L9.063 8.853 C9.023 8.947 8.947 9.023 8.853 9.063 L6.419 10.106 C6.087 10.248 5.752 9.913 5.894 9.581 L6.937 7.147 C6.977 7.053 7.053 6.977 7.147 6.937 L9.581 5.894 C9.913 5.752 10.248 6.087 10.106 6.419 Z",
      },
    ],
  },
  "compose-note": {
    elements: [
      {
        kind: "path",
        d: "M8 2.25 H4.25 Q2.25 2.25 2.25 4.25 V11.75 Q2.25 13.75 4.25 13.75 H11.75 Q13.75 13.75 13.75 11.75 V9",
      },
      {
        kind: "path",
        d: "M5.776 9.487 L6.208 7.904 C6.236 7.803 6.289 7.711 6.363 7.637 L10.576 3.424 C10.81 3.19 11.19 3.19 11.424 3.424 L12.576 4.576 C12.81 4.81 12.81 5.19 12.576 5.424 L8.363 9.637 C8.289 9.711 8.197 9.764 8.096 9.792 L6.513 10.224 C6.065 10.346 5.654 9.935 5.776 9.487 Z",
      },
    ],
  },
  contrast: {
    elements: [
      { kind: "circle", cx: 8, cy: 8, r: 6 },
      { kind: "path", d: "M8 2 A6 6 0 0 1 8 14 Z" },
    ],
  },
  copy: {
    elements: [
      { kind: "rect", x: 5.25, y: 5.25, width: 8.5, height: 8.5, rx: 2 },
      {
        kind: "path",
        d: "M3.5 10.75 L2.875 10.75 C2.53 10.75 2.25 10.47 2.25 10.125 L2.25 4.25 C2.25 3.145 3.145 2.25 4.25 2.25 L10.125 2.25 C10.47 2.25 10.75 2.53 10.75 2.875 L10.75 3.5",
      },
    ],
  },
  "corner-left-up": {
    rotate: -90,
    elements: [
      { kind: "path", d: "M3 13.25 L3 8.5 C3 7.119 4.119 6 5.5 6 L13.25 6" },
      { kind: "path", d: "M10 9.25 L13.25 6 L10 2.75" },
    ],
  },
  cube: {
    elements: [
      {
        kind: "path",
        d: "M8.383 1.959 L13.083 4.523 C13.34 4.663 13.5 4.932 13.5 5.225 L13.5 10.775 C13.5 11.068 13.34 11.337 13.083 11.477 L8.383 14.041 C8.144 14.171 7.856 14.171 7.617 14.041 L2.917 11.477 C2.66 11.337 2.5 11.068 2.5 10.775 L2.5 5.225 C2.5 4.932 2.66 4.663 2.917 4.523 L7.617 1.959 C7.856 1.829 8.144 1.829 8.383 1.959 Z",
      },
      { kind: "path", d: "M2.626 4.819 L8 7.75 L13.374 4.819" },
      { kind: "line", x1: 8, y1: 7.75, x2: 8, y2: 14.125 },
    ],
  },
  "cursor-click": {
    elements: [
      { kind: "path", d: "M6.25 6.25 L9.5 14 L10.65 10.65 L14 9.5 Z" },
      { kind: "line", x1: 4.8, y1: 1.75, x2: 5.3, y2: 3.6 },
      { kind: "line", x1: 3.6, y1: 5.3, x2: 1.75, y2: 4.8 },
      { kind: "line", x1: 9.3, y1: 2.8, x2: 8, y2: 4.1 },
      { kind: "line", x1: 4.1, y1: 8, x2: 2.8, y2: 9.3 },
    ],
  },
  "dice-roll": {
    elements: [
      {
        kind: "path",
        d: "M8.009 3.721 L12.931 5.039 C13.571 5.211 13.951 5.869 13.779 6.509 L12.461 11.431 C12.289 12.071 11.631 12.451 10.991 12.279 L6.069 10.961 C5.429 10.789 5.049 10.131 5.221 9.491 L6.539 4.569 C6.711 3.929 7.369 3.549 8.009 3.721 Z",
      },
      { kind: "circle", cx: 11.34, cy: 6.94, r: 0.66, fill: true },
      { kind: "circle", cx: 7.66, cy: 9.06, r: 0.66, fill: true },
      { kind: "line", x1: 1.75, y1: 5.5, x2: 3.75, y2: 5.5 },
      { kind: "line", x1: 1.75, y1: 10.5, x2: 3.75, y2: 10.5 },
    ],
  },
  edit: {
    elements: [
      {
        kind: "path",
        d: "M10.957 3.457 L12.543 5.043 C12.933 5.433 12.933 6.067 12.543 6.457 L5.793 13.207 C5.605 13.395 5.351 13.5 5.086 13.5 L2.5 13.5 L2.5 10.914 C2.5 10.649 2.605 10.395 2.793 10.207 L9.543 3.457 C9.933 3.067 10.567 3.067 10.957 3.457 Z",
      },
      { kind: "line", x1: 8.75, y1: 4.25, x2: 11.75, y2: 7.25 },
    ],
  },
  "ellipsis-circle": {
    elements: [
      { kind: "circle", cx: 8, cy: 8, r: 6 },
      { kind: "circle", cx: 5, cy: 8, r: 0.66, fill: true },
      { kind: "circle", cx: 8, cy: 8, r: 0.66, fill: true },
      { kind: "circle", cx: 11, cy: 8, r: 0.66, fill: true },
    ],
  },
  "expand-diagonal": {
    rotate: 90,
    elements: [
      { kind: "line", x1: 9.25, y1: 6.75, x2: 13, y2: 3 },
      { kind: "path", d: "M9.5 3 L13 3 L13 6.5" },
      { kind: "line", x1: 6.75, y1: 9.25, x2: 3, y2: 13 },
      { kind: "path", d: "M3 9.5 L3 13 L6.5 13" },
    ],
  },
  eye: {
    elements: [
      {
        kind: "path",
        d: "M2 8 C3.4 5.2 5.6 3.75 8 3.75 C10.4 3.75 12.6 5.2 14 8 C12.6 10.8 10.4 12.25 8 12.25 C5.6 12.25 3.4 10.8 2 8 Z",
      },
      { kind: "circle", cx: 8, cy: 8, r: 2.25 },
    ],
  },
  "eye-off": {
    elements: [
      {
        kind: "path",
        d: "M6.129 4.059 C6.731 3.854 7.358 3.75 8 3.75 C10.4 3.75 12.6 5.2 14 8 C13.547 8.906 13.011 9.67 12.411 10.29 M9.871 11.941 C9.269 12.146 8.642 12.25 8 12.25 C5.6 12.25 3.4 10.8 2 8 C2.453 7.094 2.989 6.33 3.589 5.71",
      },
      {
        kind: "path",
        d: "M8.22 10.239 A2.25 2.25 0 0 1 5.761 7.78 M7.78 5.761 A2.25 2.25 0 0 1 10.25 8 A2.25 2.25 0 0 1 10.239 8.22",
      },
      { kind: "line", x1: 2.75, y1: 2.75, x2: 13.25, y2: 13.25 },
    ],
  },
  file: {
    elements: [
      {
        kind: "path",
        d: "M5.25 2 L9 2 L12.75 5.75 L12.75 12 C12.75 13.105 11.855 14 10.75 14 L5.25 14 C4.145 14 3.25 13.105 3.25 12 L3.25 4 C3.25 2.895 4.145 2 5.25 2 Z",
      },
      { kind: "path", d: "M9 2 L9 4.75 C9 5.302 9.448 5.75 10 5.75 L12.75 5.75" },
    ],
  },
  "file-copy": {
    elements: [
      {
        kind: "path",
        d: "M4.5 5.5 L6.75 5.5 L9.75 8.5 L9.75 12 C9.75 13.105 8.855 14 7.75 14 L4.5 14 C3.395 14 2.5 13.105 2.5 12 L2.5 7.5 C2.5 6.395 3.395 5.5 4.5 5.5 Z",
      },
      { kind: "path", d: "M6.75 5.5 L6.75 7.5 C6.75 8.052 7.198 8.5 7.75 8.5 L9.75 8.5" },
      {
        kind: "path",
        d: "M5.5 3.25 L5.5 2.625 C5.5 2.28 5.78 2 6.125 2 L10 2 L13.5 5.5 L13.5 10.75 C13.5 11.164 13.164 11.5 12.75 11.5 L12 11.5",
      },
      { kind: "path", d: "M10 2 L10 4.5 C10 5.052 10.448 5.5 11 5.5 L13.5 5.5" },
    ],
  },
  "file-diff": {
    elements: [
      {
        kind: "path",
        d: "M5.25 2 L9 2 L12.75 5.75 L12.75 12 C12.75 13.105 11.855 14 10.75 14 L5.25 14 C4.145 14 3.25 13.105 3.25 12 L3.25 4 C3.25 2.895 4.145 2 5.25 2 Z",
      },
      { kind: "path", d: "M9 2 L9 4.75 C9 5.302 9.448 5.75 10 5.75 L12.75 5.75" },
      { kind: "line", x1: 8, y1: 6.5, x2: 8, y2: 9.5 },
      { kind: "line", x1: 6.5, y1: 8, x2: 9.5, y2: 8 },
      { kind: "line", x1: 6.5, y1: 11.75, x2: 9.5, y2: 11.75 },
    ],
  },
  "file-text": {
    elements: [
      {
        kind: "path",
        d: "M5.25 2 L9 2 L12.75 5.75 L12.75 12 C12.75 13.105 11.855 14 10.75 14 L5.25 14 C4.145 14 3.25 13.105 3.25 12 L3.25 4 C3.25 2.895 4.145 2 5.25 2 Z",
      },
      { kind: "path", d: "M9 2 L9 4.75 C9 5.302 9.448 5.75 10 5.75 L12.75 5.75" },
      { kind: "line", x1: 5.5, y1: 5.75, x2: 7, y2: 5.75 },
      { kind: "line", x1: 5.5, y1: 8.5, x2: 10.5, y2: 8.5 },
      { kind: "line", x1: 5.5, y1: 11, x2: 10.5, y2: 11 },
    ],
  },
  filter: {
    elements: [
      {
        kind: "path",
        d: "M4.346 3 L11.654 3 C12.495 3 12.96 3.975 12.431 4.629 L9.723 7.975 C9.579 8.153 9.5 8.375 9.5 8.604 L9.5 11.382 C9.5 12.125 8.718 12.609 8.053 12.276 L7.053 11.776 C6.714 11.607 6.5 11.261 6.5 10.882 L6.5 8.604 C6.5 8.375 6.421 8.153 6.277 7.975 L3.569 4.629 C3.04 3.975 3.505 3 4.346 3 Z",
      },
    ],
  },
  "filter-lines": {
    elements: [
      { kind: "line", x1: 2.75, y1: 4.5, x2: 13.25, y2: 4.5 },
      { kind: "line", x1: 4.75, y1: 8, x2: 11.25, y2: 8 },
      { kind: "line", x1: 6.75, y1: 11.5, x2: 9.25, y2: 11.5 },
    ],
  },
  flask: {
    elements: [
      {
        kind: "path",
        d: "M6.25 2 L6.25 6.264 C6.25 6.419 6.214 6.572 6.144 6.711 L3.474 12.053 C3.141 12.718 3.625 13.5 4.368 13.5 L11.632 13.5 C12.375 13.5 12.859 12.718 12.526 12.053 L9.856 6.711 C9.786 6.572 9.75 6.419 9.75 6.264 L9.75 2",
      },
      { kind: "line", x1: 5, y1: 2, x2: 11, y2: 2 },
      { kind: "line", x1: 4.375, y1: 10.25, x2: 11.625, y2: 10.25 },
    ],
  },
  flowchart: {
    elements: [
      {
        kind: "path",
        d: "M8.566 2.316 L10.184 3.934 C10.497 4.247 10.497 4.753 10.184 5.066 L8.566 6.684 C8.253 6.997 7.747 6.997 7.434 6.684 L5.816 5.066 C5.503 4.753 5.503 4.247 5.816 3.934 L7.434 2.316 C7.747 2.003 8.253 2.003 8.566 2.316 Z",
      },
      { kind: "path", d: "M5.581 4.5 L4.665 4.5 C4.16 4.5 3.75 4.91 3.75 5.415 L3.75 10.25" },
      { kind: "path", d: "M10.419 4.5 L11.335 4.5 C11.84 4.5 12.25 4.91 12.25 5.415 L12.25 10.25" },
      { kind: "rect", x: 2, y: 10.25, width: 3.5, height: 3.5, rx: 1 },
      { kind: "rect", x: 10.5, y: 10.25, width: 3.5, height: 3.5, rx: 1 },
    ],
  },
  folder: {
    elements: [
      {
        kind: "path",
        d: "M4.25 3.25 L5.33 3.25 C5.914 3.25 6.469 3.505 6.849 3.948 L7.151 4.302 C7.531 4.745 8.086 5 8.67 5 L11.75 5 C12.855 5 13.75 5.895 13.75 7 L13.75 10.75 C13.75 11.855 12.855 12.75 11.75 12.75 L4.25 12.75 C3.145 12.75 2.25 11.855 2.25 10.75 L2.25 5.25 C2.25 4.145 3.145 3.25 4.25 3.25 Z",
      },
    ],
  },
  "folder-plus": {
    elements: [
      {
        kind: "path",
        d: "M7.5 12.75 L4.25 12.75 C3.145 12.75 2.25 11.855 2.25 10.75 L2.25 5.25 C2.25 4.145 3.145 3.25 4.25 3.25 L5.33 3.25 C5.914 3.25 6.469 3.505 6.849 3.948 L7.151 4.302 C7.531 4.745 8.086 5 8.67 5 L12.5 5 C13.19 5 13.75 5.56 13.75 6.25 L13.75 7.5",
      },
      { kind: "line", x1: 11.75, y1: 9.75, x2: 11.75, y2: 13.75 },
      { kind: "line", x1: 9.75, y1: 11.75, x2: 13.75, y2: 11.75 },
    ],
  },
  "font-size": {
    elements: [
      { kind: "line", x1: 2, y1: 3, x2: 9.5, y2: 3 },
      { kind: "line", x1: 5.75, y1: 3, x2: 5.75, y2: 13 },
      { kind: "line", x1: 9.25, y1: 7.5, x2: 14.25, y2: 7.5 },
      { kind: "line", x1: 11.75, y1: 7.5, x2: 11.75, y2: 13 },
    ],
  },
  "git-pull-request": {
    elements: [
      { kind: "circle", cx: 4.25, cy: 4, r: 1.75 },
      { kind: "circle", cx: 11.75, cy: 12, r: 1.75 },
      { kind: "line", x1: 4.25, y1: 5.75, x2: 4.25, y2: 14 },
      { kind: "path", d: "M8 4 L9.875 4 C10.911 4 11.75 4.839 11.75 5.875 L11.75 10.25" },
      { kind: "path", d: "M10 2 L8 4 L10 6" },
    ],
  },
  globe: {
    elements: [
      { kind: "circle", cx: 8, cy: 8, r: 6 },
      { kind: "line", x1: 2, y1: 8, x2: 14, y2: 8 },
      { kind: "ellipse", cx: 8, cy: 8, rx: 2.5, ry: 6 },
    ],
  },
  "grid-2x2": {
    elements: [
      { kind: "rect", x: 2.25, y: 2.75, width: 11.5, height: 10.5, rx: 2 },
      { kind: "line", x1: 8, y1: 2.75, x2: 8, y2: 13.25 },
      { kind: "line", x1: 2.25, y1: 8, x2: 13.75, y2: 8 },
    ],
  },
  hammer: {
    elements: [
      {
        kind: "path",
        d: "M7.937 2.757 L13.243 8.063 C13.633 8.453 13.633 9.087 13.243 9.477 L12.357 10.363 C11.967 10.753 11.333 10.753 10.943 10.363 L5.637 5.057 C5.247 4.667 5.247 4.033 5.637 3.643 L6.523 2.757 C6.913 2.367 7.547 2.367 7.937 2.757 Z",
      },
      { kind: "line", x1: 8.29, y1: 7.71, x2: 2.1, y2: 13.9 },
    ],
  },
  "hard-drive": {
    elements: [
      { kind: "rect", x: 1.75, y: 4, width: 12.5, height: 8, rx: 2 },
      { kind: "line", x1: 4.5, y1: 8, x2: 7.5, y2: 8 },
      { kind: "circle", cx: 11, cy: 8, r: 0.66, fill: true },
    ],
  },
  headphones: {
    elements: [
      { kind: "path", d: "M2.25 10 L2.25 8 A5.75 5.75 0 0 1 13.75 8 L13.75 10" },
      { kind: "rect", x: 2.25, y: 9, width: 3.25, height: 4.75, rx: 1 },
      { kind: "rect", x: 10.5, y: 9, width: 3.25, height: 4.75, rx: 1 },
    ],
  },
  history: {
    elements: [
      { kind: "path", d: "M2.25 8 A5.75 5.75 0 1 0 8 2.25 C6.35 2.25 4.8 2.9 3.65 4.05 L2.25 5.5" },
      { kind: "path", d: "M2.25 2.5 L2.25 5.5 L5.25 5.5" },
      { kind: "path", d: "M8 4.9 L8 8 L10.25 9.25" },
    ],
  },
  home: {
    elements: [
      {
        kind: "path",
        d: "M3.234 6.15 L6.734 3.286 C7.47 2.683 8.53 2.683 9.266 3.286 L12.766 6.15 C13.231 6.53 13.5 7.098 13.5 7.698 L13.5 11.5 C13.5 12.605 12.605 13.5 11.5 13.5 L4.5 13.5 C3.395 13.5 2.5 12.605 2.5 11.5 L2.5 7.698 C2.5 7.098 2.769 6.53 3.234 6.15 Z",
      },
      {
        kind: "path",
        d: "M6.25 13.5 L6.25 11.2 C6.25 10.537 6.787 10 7.45 10 L8.55 10 C9.213 10 9.75 10.537 9.75 11.2 L9.75 13.5",
      },
    ],
  },
  image: {
    elements: [
      { kind: "rect", x: 2, y: 2.75, width: 12, height: 10.5, rx: 2 },
      { kind: "circle", cx: 5.625, cy: 5.875, r: 1 },
      { kind: "path", d: "M2.25 12.25 L6 8.5 L9.25 11.75" },
      { kind: "path", d: "M8.25 10.75 L10.25 8.75 L13.75 12.25" },
    ],
  },
  inbox: {
    elements: [
      {
        kind: "path",
        d: "M2.31 8.334 L4.011 3.658 C4.154 3.263 4.53 3 4.95 3 L11.05 3 C11.47 3 11.846 3.263 11.989 3.658 L13.69 8.334 C13.73 8.444 13.75 8.56 13.75 8.676 L13.75 12 C13.75 12.552 13.302 13 12.75 13 L3.25 13 C2.698 13 2.25 12.552 2.25 12 L2.25 8.676 C2.25 8.56 2.27 8.444 2.31 8.334 Z",
      },
      {
        kind: "path",
        d: "M2.25 8.5 L5.152 8.5 C5.367 8.5 5.566 8.615 5.673 8.802 L6.327 9.948 C6.434 10.135 6.633 10.25 6.848 10.25 L9.152 10.25 C9.367 10.25 9.566 10.135 9.673 9.948 L10.327 8.802 C10.434 8.615 10.633 8.5 10.848 8.5 L13.75 8.5",
      },
    ],
  },
  "inbox-download": {
    elements: [
      {
        kind: "path",
        d: "M13.75 8.5 L11.989 3.658 C11.846 3.263 11.47 3 11.05 3 L4.95 3 C4.53 3 4.154 3.263 4.011 3.658 L2.31 8.334 C2.27 8.444 2.25 8.56 2.25 8.676 L2.25 12 C2.25 12.552 2.698 13 3.25 13 L7.5 13",
      },
      {
        kind: "path",
        d: "M2.25 8.5 L5.152 8.5 C5.367 8.5 5.566 8.615 5.673 8.802 L6.327 9.948 C6.434 10.135 6.633 10.25 6.848 10.25 L9.152 10.25 C9.367 10.25 9.566 10.135 9.673 9.948 L10.327 8.802 C10.434 8.615 10.633 8.5 10.848 8.5 L13.75 8.5",
      },
      { kind: "line", x1: 11.75, y1: 10.125, x2: 11.75, y2: 14 },
      { kind: "path", d: "M9.5 11.75 L11.75 14 L14 11.75" },
    ],
  },
  info: {
    elements: [
      { kind: "circle", cx: 8, cy: 8, r: 6 },
      { kind: "line", x1: 8, y1: 7.25, x2: 8, y2: 11 },
      { kind: "circle", cx: 8, cy: 4.85, r: 0.66, fill: true },
    ],
  },
  "issue-open": {
    elements: [
      { kind: "circle", cx: 8, cy: 8, r: 5.75 },
      { kind: "circle", cx: 8, cy: 8, r: 1.75 },
    ],
  },
  keyboard: {
    elements: [
      { kind: "rect", x: 1.75, y: 3.5, width: 12.5, height: 9, rx: 2 },
      { kind: "circle", cx: 4.5, cy: 6.5, r: 0.66, fill: true },
      { kind: "circle", cx: 6.85, cy: 6.5, r: 0.66, fill: true },
      { kind: "circle", cx: 9.15, cy: 6.5, r: 0.66, fill: true },
      { kind: "circle", cx: 11.5, cy: 6.5, r: 0.66, fill: true },
      { kind: "line", x1: 5.25, y1: 9.5, x2: 10.75, y2: 9.5 },
    ],
  },
  "keyboard-hide": {
    elements: [
      { kind: "rect", x: 1.75, y: 2, width: 12.5, height: 7.75, rx: 2 },
      { kind: "circle", cx: 4.75, cy: 4.5, r: 0.66, fill: true },
      { kind: "circle", cx: 8, cy: 4.5, r: 0.66, fill: true },
      { kind: "circle", cx: 11.25, cy: 4.5, r: 0.66, fill: true },
      { kind: "line", x1: 5.25, y1: 7.25, x2: 10.75, y2: 7.25 },
      { kind: "path", d: "M5.75 12 L8 14 L10.25 12" },
    ],
  },
  laptop: {
    elements: [
      { kind: "rect", x: 3, y: 3, width: 10, height: 7.25, rx: 2 },
      {
        kind: "path",
        d: "M3.409 9.433 L2.184 11.882 C1.985 12.281 2.275 12.75 2.721 12.75 L13.279 12.75 C13.725 12.75 14.015 12.281 13.816 11.882 L12.591 9.433",
      },
    ],
  },
  layers: {
    elements: [
      {
        kind: "path",
        d: "M8.381 2.206 L12.701 4.547 C13.26 4.849 13.26 5.651 12.701 5.953 L8.381 8.294 C8.143 8.422 7.857 8.422 7.619 8.294 L3.299 5.953 C2.74 5.651 2.74 4.849 3.299 4.547 L7.619 2.206 C7.857 2.078 8.143 2.078 8.381 2.206 Z",
      },
      { kind: "path", d: "M2 8 L8 11.25 L14 8" },
      { kind: "path", d: "M2 10.75 L8 14 L14 10.75" },
    ],
  },
  "layout-columns": {
    elements: [
      { kind: "rect", x: 2.25, y: 2.75, width: 11.5, height: 10.5, rx: 2 },
      { kind: "line", x1: 8, y1: 2.75, x2: 8, y2: 13.25 },
    ],
  },
  "letter-spacing": {
    elements: [
      { kind: "path", d: "M5.5 8.75 L8 1.75 L10.5 8.75" },
      { kind: "line", x1: 6.25, y1: 6.5, x2: 9.75, y2: 6.5 },
      { kind: "line", x1: 2.25, y1: 12.5, x2: 13.75, y2: 12.5 },
      { kind: "path", d: "M3.875 10.875 L2.25 12.5 L3.875 14.125" },
      { kind: "path", d: "M12.125 10.875 L13.75 12.5 L12.125 14.125" },
    ],
  },
  link: {
    rotate: -45,
    elements: [
      { kind: "path", d: "M7 5.75 H4.75 A2.25 2.25 0 0 0 4.75 10.25 H7" },
      { kind: "path", d: "M9 5.75 H11.25 A2.25 2.25 0 0 1 11.25 10.25 H9" },
      { kind: "line", x1: 5.75, y1: 8, x2: 10.25, y2: 8 },
    ],
  },
  "list-checks": {
    elements: [
      { kind: "path", d: "M2 4.75 L3.5 6.25 L6 3.5" },
      { kind: "path", d: "M2 11.25 L3.5 12.75 L6 10" },
      { kind: "line", x1: 8.25, y1: 3.25, x2: 13.75, y2: 3.25 },
      { kind: "line", x1: 8.25, y1: 6.375, x2: 11.75, y2: 6.375 },
      { kind: "line", x1: 8.25, y1: 9.625, x2: 13.75, y2: 9.625 },
      { kind: "line", x1: 8.25, y1: 12.75, x2: 11.75, y2: 12.75 },
    ],
  },
  "list-ordered": {
    elements: [
      { kind: "line", x1: 2.25, y1: 3.25, x2: 3.75, y2: 3.25 },
      { kind: "line", x1: 2.25, y1: 6.375, x2: 3.75, y2: 6.375 },
      { kind: "line", x1: 2.25, y1: 9.625, x2: 3.75, y2: 9.625 },
      { kind: "line", x1: 2.25, y1: 12.75, x2: 3.75, y2: 12.75 },
      { kind: "line", x1: 6.75, y1: 3.25, x2: 13.75, y2: 3.25 },
      { kind: "line", x1: 6.75, y1: 6.375, x2: 13.75, y2: 6.375 },
      { kind: "line", x1: 6.75, y1: 9.625, x2: 13.75, y2: 9.625 },
      { kind: "line", x1: 6.75, y1: 12.75, x2: 13.75, y2: 12.75 },
    ],
  },
  "list-plus": {
    elements: [
      { kind: "circle", cx: 2.75, cy: 2.75, r: 0.66, fill: true },
      { kind: "circle", cx: 2.75, cy: 6.25, r: 0.66, fill: true },
      { kind: "circle", cx: 2.75, cy: 9.75, r: 0.66, fill: true },
      { kind: "line", x1: 6, y1: 2.75, x2: 13.25, y2: 2.75 },
      { kind: "line", x1: 6, y1: 6.25, x2: 13.25, y2: 6.25 },
      { kind: "line", x1: 6, y1: 9.75, x2: 7.75, y2: 9.75 },
      { kind: "line", x1: 11.75, y1: 9.75, x2: 11.75, y2: 13.75 },
      { kind: "line", x1: 9.75, y1: 11.75, x2: 13.75, y2: 11.75 },
    ],
  },
  lock: {
    elements: [
      { kind: "path", d: "M5.25 7 V5 A2.75 2.75 0 0 1 10.75 5 V7" },
      { kind: "rect", x: 3, y: 7, width: 10, height: 7, rx: 2 },
      { kind: "line", x1: 8, y1: 9.75, x2: 8, y2: 11.25 },
    ],
  },
  "mail-unread": {
    elements: [
      {
        kind: "path",
        d: "M11.799 4.797 A2 2 0 0 1 11.917 4.876 M12.75 7.704 L12.75 11.5 A2 2 0 0 1 10.75 13.5 L3.75 13.5 A2 2 0 0 1 1.75 11.5 L1.75 6.5 A2 2 0 0 1 3.75 4.5 L8.772 4.5",
      },
      { kind: "path", d: "M1.875 5.875 L7.25 9.25 L10.494 7.201" },
      { kind: "path", d: "M10.25 4.25 A2 2 0 1 1 14.25 4.25 A2 2 0 1 1 10.25 4.25 Z" },
    ],
  },
  menu: {
    elements: [
      { kind: "line", x1: 2.75, y1: 3.75, x2: 13.25, y2: 3.75 },
      { kind: "line", x1: 2.75, y1: 8, x2: 13.25, y2: 8 },
      { kind: "line", x1: 2.75, y1: 12.25, x2: 13.25, y2: 12.25 },
    ],
  },
  message: {
    elements: [
      {
        kind: "path",
        d: "M4.25 3 L11.75 3 C12.855 3 13.75 3.895 13.75 5 L13.75 9.25 C13.75 10.355 12.855 11.25 11.75 11.25 L7.25 11.25 L4.25 13.75 L4.25 11.25 L3.25 11.25 C2.698 11.25 2.25 10.802 2.25 10.25 L2.25 5 C2.25 3.895 3.145 3 4.25 3 Z",
      },
    ],
  },
  "message-dots": {
    elements: [
      {
        kind: "path",
        d: "M4.25 3 L11.75 3 C12.855 3 13.75 3.895 13.75 5 L13.75 9.25 C13.75 10.355 12.855 11.25 11.75 11.25 L7.25 11.25 L4.25 13.75 L4.25 11.25 L3.25 11.25 C2.698 11.25 2.25 10.802 2.25 10.25 L2.25 5 C2.25 3.895 3.145 3 4.25 3 Z",
      },
      { kind: "circle", cx: 5.25, cy: 7.1, r: 0.66, fill: true },
      { kind: "circle", cx: 8, cy: 7.1, r: 0.66, fill: true },
      { kind: "circle", cx: 10.75, cy: 7.1, r: 0.66, fill: true },
    ],
  },
  "message-plus": {
    elements: [
      {
        kind: "path",
        d: "M4.25 3 L11.75 3 C12.855 3 13.75 3.895 13.75 5 L13.75 9.25 C13.75 10.355 12.855 11.25 11.75 11.25 L7.25 11.25 L4.25 13.75 L4.25 11.25 L3.25 11.25 C2.698 11.25 2.25 10.802 2.25 10.25 L2.25 5 C2.25 3.895 3.145 3 4.25 3 Z",
      },
      { kind: "line", x1: 8, y1: 5.5, x2: 8, y2: 9 },
      { kind: "line", x1: 6.25, y1: 7.25, x2: 9.75, y2: 7.25 },
    ],
  },
  "message-question": {
    elements: [
      {
        kind: "path",
        d: "M4.25 3 L11.75 3 C12.855 3 13.75 3.895 13.75 5 L13.75 9.25 C13.75 10.355 12.855 11.25 11.75 11.25 L7.25 11.25 L4.25 13.75 L4.25 11.25 L3.25 11.25 C2.698 11.25 2.25 10.802 2.25 10.25 L2.25 5 C2.25 3.895 3.145 3 4.25 3 Z",
      },
      { kind: "path", d: "M6.75 6 A1.25 1.25 0 1 1 8.5 7.15 C8.15 7.35 8 7.6 8 7.75" },
      { kind: "circle", cx: 8, cy: 9.5, r: 0.66, fill: true },
    ],
  },
  "message-text": {
    elements: [
      {
        kind: "path",
        d: "M4.25 3 L11.75 3 C12.855 3 13.75 3.895 13.75 5 L13.75 9.25 C13.75 10.355 12.855 11.25 11.75 11.25 L7.25 11.25 L4.25 13.75 L4.25 11.25 L3.25 11.25 C2.698 11.25 2.25 10.802 2.25 10.25 L2.25 5 C2.25 3.895 3.145 3 4.25 3 Z",
      },
      { kind: "line", x1: 5.25, y1: 5.75, x2: 10.75, y2: 5.75 },
      { kind: "line", x1: 5.25, y1: 8.5, x2: 8.75, y2: 8.5 },
    ],
  },
  messages: {
    elements: [
      {
        kind: "path",
        d: "M4 2 L8 2 C9.105 2 10 2.895 10 4 L10 6.25 C10 7.355 9.105 8.25 8 8.25 L5 8.25 L2 10.75 L2 4 C2 2.895 2.895 2 4 2 Z",
      },
      {
        kind: "path",
        d: "M12 5.25 L12.875 5.25 C13.358 5.25 13.75 5.642 13.75 6.125 L13.75 10.75 C13.75 11.302 13.302 11.75 12.75 11.75 L11.75 11.75 L11.75 14 L9 11.75 L7 11.75 C6.724 11.75 6.5 11.526 6.5 11.25 L6.5 10.75",
      },
    ],
  },
  mic: {
    elements: [
      { kind: "rect", x: 5.5, y: 1.75, width: 5, height: 8, rx: 2.5 },
      { kind: "path", d: "M3.5 8 A4.5 4.5 0 0 0 12.5 8" },
      { kind: "line", x1: 8, y1: 12.5, x2: 8, y2: 14.25 },
    ],
  },
  minus: { elements: [{ kind: "line", x1: 2.75, y1: 8, x2: 13.25, y2: 8 }] },
  monitor: {
    elements: [
      { kind: "rect", x: 1.75, y: 2.5, width: 12.5, height: 8.5, rx: 2 },
      { kind: "line", x1: 8, y1: 11, x2: 8, y2: 13.5 },
      { kind: "line", x1: 5.25, y1: 13.5, x2: 10.75, y2: 13.5 },
    ],
  },
  moon: {
    elements: [{ kind: "path", d: "M13.5 9.5 A5.75 5.75 0 1 1 6.5 2.5 A5 5 0 0 0 13.5 9.5 Z" }],
  },
  "more-horizontal": {
    elements: [
      { kind: "circle", cx: 3, cy: 8, r: 1.25, fill: true },
      { kind: "circle", cx: 8, cy: 8, r: 1.25, fill: true },
      { kind: "circle", cx: 13, cy: 8, r: 1.25, fill: true },
    ],
  },
  "network-node": {
    elements: [
      { kind: "circle", cx: 8, cy: 8.75, r: 2 },
      { kind: "line", x1: 8, y1: 6.75, x2: 8, y2: 4.75 },
      { kind: "line", x1: 9.732, y1: 9.75, x2: 11.464, y2: 10.75 },
      { kind: "line", x1: 6.268, y1: 9.75, x2: 4.536, y2: 10.75 },
      { kind: "circle", cx: 8, cy: 3.5, r: 1.25 },
      { kind: "circle", cx: 12.547, cy: 11.375, r: 1.25 },
      { kind: "circle", cx: 3.453, cy: 11.375, r: 1.25 },
    ],
  },
  "no-entry": {
    elements: [
      { kind: "circle", cx: 8, cy: 8, r: 6 },
      { kind: "line", x1: 4.5, y1: 8, x2: 11.5, y2: 8 },
    ],
  },
  "panel-bottom": {
    elements: [
      { kind: "rect", x: 2.25, y: 2.75, width: 11.5, height: 10.5, rx: 2 },
      { kind: "line", x1: 2.25, y1: 10, x2: 13.75, y2: 10 },
    ],
  },
  // Tabler's paperclip on this grid, close to the desktop composer's lucide one.
  paperclip: {
    elements: [
      {
        kind: "path",
        d: "M10 4.667l-4.333 4.333a1 1 0 0 0 2 2l4.333 -4.333a2 2 0 0 0 -4 -4l-4.333 4.333a3 3 0 0 0 6 6l4.333 -4.333",
      },
    ],
  },
  paste: {
    elements: [
      {
        kind: "path",
        d: "M6 13.25 L4.25 13.25 C3.284 13.25 2.5 12.466 2.5 11.5 L2.5 4.25 C2.5 3.56 3.06 3 3.75 3 L5 3 L5 4.25 L9 4.25 L9 3 L10.5 3 C11.052 3 11.5 3.448 11.5 4 L11.5 5",
      },
      { kind: "rect", x: 5, y: 1.75, width: 4, height: 2.5, rx: 0.8 },
      {
        kind: "path",
        d: "M9.25 7.25 L11.75 7.25 L13.75 9.25 L13.75 13 C13.75 13.552 13.302 14 12.75 14 L9.25 14 C8.698 14 8.25 13.552 8.25 13 L8.25 8.25 C8.25 7.698 8.698 7.25 9.25 7.25 Z",
      },
      { kind: "line", x1: 10, y1: 11, x2: 12, y2: 11 },
    ],
  },
  pause: {
    elements: [
      { kind: "rect", x: 3.5, y: 2.75, width: 3, height: 10.5, rx: 0.8 },
      { kind: "rect", x: 9.5, y: 2.75, width: 3, height: 10.5, rx: 0.8 },
    ],
  },
  "pc-case": {
    elements: [
      { kind: "rect", x: 4, y: 1.75, width: 8, height: 12.5, rx: 1 },
      { kind: "line", x1: 6.5, y1: 4.5, x2: 9.5, y2: 4.5 },
      { kind: "line", x1: 6.5, y1: 7, x2: 9.5, y2: 7 },
      { kind: "circle", cx: 8, cy: 11, r: 0.66, fill: true },
    ],
  },
  pencil: {
    rotate: 45,
    elements: [
      {
        kind: "path",
        d: "M6.25 10.028 L6.25 2.25 L9.75 2.25 L9.75 10.25 L8.875 12.125 C8.528 12.868 7.472 12.868 7.125 12.125 L6.344 10.451 C6.282 10.319 6.25 10.174 6.25 10.028 Z",
      },
      { kind: "line", x1: 6.25, y1: 4.75, x2: 9.75, y2: 4.75 },
      { kind: "line", x1: 6.25, y1: 10.25, x2: 9.75, y2: 10.25 },
    ],
  },
  play: {
    elements: [
      {
        kind: "path",
        d: "M6.537 3.728 L11.924 7.156 C12.542 7.549 12.542 8.451 11.924 8.844 L6.537 12.272 C5.871 12.696 5 12.217 5 11.428 L5 4.572 C5 3.783 5.871 3.304 6.537 3.728 Z",
      },
    ],
  },
  plug: {
    elements: [
      { kind: "path", d: "M4 5.5 H12 V8 A4 4 0 0 1 4 8 Z" },
      { kind: "line", x1: 6, y1: 2, x2: 6, y2: 5.5 },
      { kind: "line", x1: 10, y1: 2, x2: 10, y2: 5.5 },
      { kind: "line", x1: 8, y1: 12, x2: 8, y2: 14.25 },
    ],
  },
  plus: {
    elements: [
      { kind: "line", x1: 8, y1: 2.75, x2: 8, y2: 13.25 },
      { kind: "line", x1: 2.75, y1: 8, x2: 13.25, y2: 8 },
    ],
  },
  "plus-minus": {
    elements: [
      { kind: "line", x1: 8, y1: 2, x2: 8, y2: 10 },
      { kind: "line", x1: 4, y1: 6, x2: 12, y2: 6 },
      { kind: "line", x1: 4, y1: 13.25, x2: 12, y2: 13.25 },
    ],
  },
  pushpin: {
    elements: [
      {
        kind: "path",
        d: "M5.726 2.25 L10.274 2.25 C10.661 2.25 10.873 2.702 10.625 3 L10 3.75 L10 6.96 C10 7.148 10.066 7.329 10.185 7.473 L11.407 8.938 C11.841 9.459 11.47 10.25 10.792 10.25 L5.208 10.25 C4.53 10.25 4.159 9.459 4.593 8.938 L5.815 7.473 C5.934 7.329 6 7.148 6 6.96 L6 3.75 L5.375 3 C5.127 2.702 5.339 2.25 5.726 2.25 Z",
      },
      { kind: "line", x1: 8, y1: 10.25, x2: 8, y2: 14.25 },
    ],
  },
  "pushpin-off": {
    elements: [
      {
        kind: "path",
        d: "M8.301 10.25 L5.208 10.25 C4.53 10.25 4.159 9.459 4.593 8.938 L5.606 7.724 M6 4.051 L6 3.75 L5.375 3 C5.127 2.702 5.339 2.25 5.726 2.25 L10.274 2.25 C10.661 2.25 10.873 2.702 10.625 3 L10 3.75 L10 6.96 C10 7.148 10.066 7.329 10.185 7.473 L11.407 8.938 C11.556 9.117 11.61 9.327 11.59 9.527",
      },
      { kind: "line", x1: 8, y1: 10.25, x2: 8, y2: 14.25 },
      { kind: "line", x1: 2.75, y1: 2.75, x2: 13.25, y2: 13.25 },
    ],
  },
  redo: {
    elements: [
      { kind: "path", d: "M13.25 6.5 H6.25 A3.5 3.5 0 0 0 6.25 13.5 H9.75" },
      { kind: "path", d: "M10 3.25 L13.25 6.5 L10 9.75" },
    ],
  },
  robot: {
    elements: [
      { kind: "rect", x: 2.5, y: 5.5, width: 11, height: 8.25, rx: 2 },
      { kind: "line", x1: 8, y1: 5.5, x2: 8, y2: 3.25 },
      { kind: "circle", cx: 8, cy: 2.5, r: 0.66, fill: true },
      { kind: "circle", cx: 5.75, cy: 9.5, r: 0.66, fill: true },
      { kind: "circle", cx: 10.25, cy: 9.5, r: 0.66, fill: true },
    ],
  },
  "rotate-cw": {
    elements: [
      { kind: "path", d: "M12.75 9 A4.75 4.75 0 1 1 8.458 4.208" },
      { kind: "path", d: "M6.25 2 L8.5 4.25 L6.25 6.5" },
    ],
  },
  route: {
    elements: [
      { kind: "circle", cx: 3.75, cy: 12, r: 1.75 },
      { kind: "path", d: "M5.5 12 H11.5 A2 2 0 0 0 11.5 8 H4.5 A2 2 0 0 1 4.5 4 H10.5" },
      { kind: "circle", cx: 12.25, cy: 4, r: 1.75 },
    ],
  },
  "scan-frame": {
    elements: [
      { kind: "path", d: "M2.25 5.5 L2.25 3.875 C2.25 2.978 2.978 2.25 3.875 2.25 L5.5 2.25" },
      {
        kind: "path",
        d: "M10.5 2.25 L12.125 2.25 C13.022 2.25 13.75 2.978 13.75 3.875 L13.75 5.5",
      },
      {
        kind: "path",
        d: "M13.75 10.5 L13.75 12.125 C13.75 13.022 13.022 13.75 12.125 13.75 L10.5 13.75",
      },
      {
        kind: "path",
        d: "M5.5 13.75 L3.875 13.75 C2.978 13.75 2.25 13.022 2.25 12.125 L2.25 10.5",
      },
      { kind: "line", x1: 1.75, y1: 8, x2: 14.25, y2: 8 },
    ],
  },
  search: {
    elements: [
      { kind: "circle", cx: 7, cy: 7, r: 4.75 },
      { kind: "line", x1: 10.375, y1: 10.375, x2: 13.75, y2: 13.75 },
    ],
  },
  server: {
    elements: [
      { kind: "rect", x: 2.25, y: 2.25, width: 11.5, height: 4.5, rx: 1.2 },
      { kind: "rect", x: 2.25, y: 9.25, width: 11.5, height: 4.5, rx: 1.2 },
      { kind: "circle", cx: 5, cy: 4.5, r: 0.66, fill: true },
      { kind: "circle", cx: 5, cy: 11.5, r: 0.66, fill: true },
    ],
  },
  "set-top-box": {
    elements: [
      { kind: "rect", x: 2.5, y: 2, width: 11, height: 6.5, rx: 1 },
      { kind: "rect", x: 4.25, y: 11, width: 7.5, height: 3.25, rx: 1 },
      { kind: "circle", cx: 9.75, cy: 12.625, r: 0.66, fill: true },
    ],
  },
  settings: {
    elements: [
      {
        kind: "path",
        d: "M6.663 3.269 L6.631 2.646 C6.611 2.246 6.93 1.91 7.33 1.91 L8.67 1.91 C9.07 1.91 9.389 2.246 9.369 2.646 L9.337 3.269 C9.324 3.532 9.459 3.779 9.686 3.911 L10.698 4.495 C10.926 4.626 11.208 4.619 11.428 4.476 L11.953 4.137 C12.289 3.92 12.739 4.028 12.939 4.375 L13.609 5.535 C13.809 5.882 13.678 6.326 13.322 6.508 L12.766 6.793 C12.532 6.912 12.385 7.153 12.385 7.416 L12.385 8.584 C12.385 8.847 12.532 9.088 12.766 9.207 L13.322 9.492 C13.678 9.674 13.809 10.118 13.609 10.465 L12.939 11.625 C12.739 11.972 12.289 12.08 11.953 11.863 L11.428 11.524 C11.208 11.381 10.926 11.374 10.698 11.505 L9.686 12.089 C9.459 12.221 9.324 12.468 9.337 12.731 L9.369 13.354 C9.389 13.754 9.07 14.09 8.67 14.09 L7.33 14.09 C6.93 14.09 6.611 13.754 6.631 13.354 L6.663 12.731 C6.676 12.468 6.541 12.221 6.314 12.089 L5.302 11.505 C5.074 11.374 4.792 11.381 4.572 11.524 L4.047 11.863 C3.711 12.08 3.261 11.972 3.061 11.625 L2.391 10.465 C2.191 10.118 2.322 9.674 2.678 9.492 L3.234 9.207 C3.468 9.088 3.615 8.847 3.615 8.584 L3.615 7.416 C3.615 7.153 3.468 6.912 3.234 6.793 L2.678 6.508 C2.322 6.326 2.191 5.882 2.391 5.535 L3.061 4.375 C3.261 4.028 3.711 3.92 4.047 4.137 L4.572 4.476 C4.792 4.619 5.074 4.626 5.302 4.495 L6.314 3.911 C6.541 3.779 6.676 3.532 6.663 3.269 Z",
      },
      { kind: "circle", cx: 8, cy: 8, r: 2 },
    ],
  },
  shapes: {
    elements: [
      { kind: "path", d: "M8 2 L10.85 6.75 L5.15 6.75 Z" },
      { kind: "rect", x: 2.25, y: 9.25, width: 4.5, height: 4.5, rx: 1 },
      { kind: "circle", cx: 11.5, cy: 11.5, r: 2.25 },
    ],
  },
  "share-square": {
    elements: [
      {
        kind: "path",
        d: "M5.25 7 L4.125 7 C3.504 7 3 7.504 3 8.125 L3 12 C3 13.105 3.895 14 5 14 L11 14 C12.105 14 13 13.105 13 12 L13 8.125 C13 7.504 12.496 7 11.875 7 L10.75 7",
      },
      { kind: "line", x1: 8, y1: 2, x2: 8, y2: 9.75 },
      { kind: "path", d: "M5.5 4.5 L8 2 L10.5 4.5" },
    ],
  },
  "shield-alert": {
    elements: [
      {
        kind: "path",
        d: "M5 2.5 L11 2.5 A2 2 0 0 1 13 4.5 L13 6.525 C13 8.02 13 9.805 8 14 C3 9.805 3 8.02 3 6.525 L3 4.5 A2 2 0 0 1 5 2.5 Z",
      },
      { kind: "line", x1: 8, y1: 5.25, x2: 8, y2: 8.25 },
      { kind: "circle", cx: 8, cy: 10.6, r: 0.66, fill: true },
    ],
  },
  "shield-check": {
    elements: [
      {
        kind: "path",
        d: "M5 2.5 L11 2.5 A2 2 0 0 1 13 4.5 L13 6.525 C13 8.02 13 9.805 8 14 C3 9.805 3 8.02 3 6.525 L3 4.5 A2 2 0 0 1 5 2.5 Z",
      },
      { kind: "path", d: "M5.5 7.75 L7.25 9.5 L10.5 6.25" },
    ],
  },
  "shield-lock": {
    elements: [
      {
        kind: "path",
        d: "M5 2.5 L11 2.5 A2 2 0 0 1 13 4.5 L13 6.525 C13 8.02 13 9.805 8 14 C3 9.805 3 8.02 3 6.525 L3 4.5 A2 2 0 0 1 5 2.5 Z",
      },
      { kind: "path", d: "M6.75 7 V6.25 A1.25 1.25 0 0 1 9.25 6.25 V7" },
      { kind: "rect", x: 6, y: 7, width: 4, height: 2.75, rx: 0.7 },
    ],
  },
  "shield-off": {
    elements: [
      {
        kind: "path",
        d: "M9.68 12.508 C9.194 12.969 8.638 13.465 8 14 C3 9.805 3 8.02 3 6.525 L3 5.621 M5.15 2.5 L11 2.5 A2 2 0 0 1 13 4.5 L13 6.525 C13 7.315 13 8.186 12.262 9.451",
      },
      { kind: "line", x1: 2.75, y1: 2.75, x2: 13.25, y2: 13.25 },
    ],
  },
  "sidebar-left": {
    elements: [
      { kind: "rect", x: 2.25, y: 2.75, width: 11.5, height: 10.5, rx: 2 },
      { kind: "line", x1: 6, y1: 2.75, x2: 6, y2: 13.25 },
    ],
  },
  "sidebar-right": {
    elements: [
      { kind: "rect", x: 2.25, y: 2.75, width: 11.5, height: 10.5, rx: 2 },
      { kind: "line", x1: 10, y1: 2.75, x2: 10, y2: 13.25 },
    ],
  },
  sliders: {
    elements: [
      { kind: "line", x1: 2.25, y1: 4.75, x2: 7.75, y2: 4.75 },
      { kind: "circle", cx: 9.75, cy: 4.75, r: 2 },
      { kind: "line", x1: 11.75, y1: 4.75, x2: 13.75, y2: 4.75 },
      { kind: "line", x1: 2.25, y1: 11.25, x2: 4.25, y2: 11.25 },
      { kind: "circle", cx: 6.25, cy: 11.25, r: 2 },
      { kind: "line", x1: 8.25, y1: 11.25, x2: 13.75, y2: 11.25 },
    ],
  },
  smartphone: {
    elements: [
      { kind: "rect", x: 4, y: 1.75, width: 8, height: 12.5, rx: 2 },
      { kind: "line", x1: 7, y1: 11.75, x2: 9, y2: 11.75 },
    ],
  },
  smile: {
    elements: [
      { kind: "circle", cx: 8, cy: 8, r: 6 },
      { kind: "circle", cx: 6, cy: 6.5, r: 0.66, fill: true },
      { kind: "circle", cx: 10, cy: 6.5, r: 0.66, fill: true },
      { kind: "path", d: "M5.25 9.5 C6 10.75 7 11.25 8 11.25 C9 11.25 10 10.75 10.75 9.5" },
    ],
  },
  "square-check": {
    elements: [
      { kind: "rect", x: 2.25, y: 2.25, width: 11.5, height: 11.5, rx: 2.5 },
      { kind: "path", d: "M5.25 8.25 L7.25 10.25 L10.75 6.25" },
    ],
  },
  star: {
    elements: [
      {
        kind: "path",
        d: "M8.454 3.234 L9.646 5.819 C9.719 5.977 9.869 6.085 10.041 6.106 L12.868 6.441 C13.291 6.491 13.461 7.015 13.148 7.305 L11.059 9.237 C10.931 9.355 10.874 9.531 10.908 9.702 L11.462 12.493 C11.546 12.912 11.1 13.235 10.728 13.027 L8.244 11.637 C8.092 11.552 7.908 11.552 7.756 11.637 L5.272 13.027 C4.9 13.235 4.454 12.912 4.538 12.493 L5.092 9.702 C5.126 9.531 5.069 9.355 4.941 9.237 L2.852 7.305 C2.539 7.015 2.709 6.491 3.132 6.441 L5.959 6.106 C6.131 6.085 6.281 5.977 6.354 5.819 L7.546 3.234 C7.725 2.847 8.275 2.847 8.454 3.234 Z",
      },
    ],
  },
  "star-fill": {
    elements: [
      {
        kind: "path",
        d: "M8.454 3.234 L9.646 5.819 C9.719 5.977 9.869 6.085 10.041 6.106 L12.868 6.441 C13.291 6.491 13.461 7.015 13.148 7.305 L11.059 9.237 C10.931 9.355 10.874 9.531 10.908 9.702 L11.462 12.493 C11.546 12.912 11.1 13.235 10.728 13.027 L8.244 11.637 C8.092 11.552 7.908 11.552 7.756 11.637 L5.272 13.027 C4.9 13.235 4.454 12.912 4.538 12.493 L5.092 9.702 C5.126 9.531 5.069 9.355 4.941 9.237 L2.852 7.305 C2.539 7.015 2.709 6.491 3.132 6.441 L5.959 6.106 C6.131 6.085 6.281 5.977 6.354 5.819 L7.546 3.234 C7.725 2.847 8.275 2.847 8.454 3.234 Z",
        fill: true,
      },
    ],
  },
  stethoscope: {
    elements: [
      { kind: "path", d: "M2.75 2.25 V5.5 A3 3 0 0 0 8.75 5.5 V2.25" },
      { kind: "path", d: "M5.75 8.5 V10 A3 3 0 0 0 11.75 10 V9.25" },
      { kind: "circle", cx: 11.75, cy: 7.5, r: 1.75 },
    ],
  },
  stop: {
    elements: [{ kind: "rect", x: 3, y: 3, width: 10, height: 10, rx: 1.5 }],
  },
  "stop-fill": {
    elements: [{ kind: "rect", x: 2.5, y: 2.5, width: 11, height: 11, rx: 2, fill: true }],
  },
  sun: {
    elements: [
      { kind: "circle", cx: 8, cy: 8, r: 2.75 },
      { kind: "line", x1: 8, y1: 3.25, x2: 8, y2: 2 },
      {
        kind: "line",
        x1: 11.358757210636101,
        y1: 4.6412427893639,
        x2: 12.242640687119286,
        y2: 3.7573593128807152,
      },
      { kind: "line", x1: 12.75, y1: 8, x2: 14, y2: 8 },
      {
        kind: "line",
        x1: 11.358757210636101,
        y1: 11.3587572106361,
        x2: 12.242640687119286,
        y2: 12.242640687119284,
      },
      { kind: "line", x1: 8, y1: 12.75, x2: 8, y2: 14 },
      {
        kind: "line",
        x1: 4.6412427893639,
        y1: 11.358757210636101,
        x2: 3.7573593128807152,
        y2: 12.242640687119286,
      },
      { kind: "line", x1: 3.25, y1: 8, x2: 2, y2: 8 },
      {
        kind: "line",
        x1: 4.641242789363899,
        y1: 4.6412427893639,
        x2: 3.7573593128807143,
        y2: 3.7573593128807152,
      },
    ],
  },
  "swap-horizontal": {
    elements: [
      { kind: "line", x1: 2.75, y1: 5, x2: 13.25, y2: 5 },
      { kind: "path", d: "M10.5 2.25 L13.25 5 L10.5 7.75" },
      { kind: "line", x1: 13.25, y1: 11, x2: 2.75, y2: 11 },
      { kind: "path", d: "M5.5 8.25 L2.75 11 L5.5 13.75" },
    ],
  },
  tag: {
    elements: [
      {
        kind: "path",
        d: "M4.25 2.25 L7.172 2.25 C7.702 2.25 8.211 2.461 8.586 2.836 L12.336 6.586 C13.117 7.367 13.117 8.633 12.336 9.414 L9.414 12.336 C8.633 13.117 7.367 13.117 6.586 12.336 L2.836 8.586 C2.461 8.211 2.25 7.702 2.25 7.172 L2.25 4.25 C2.25 3.145 3.145 2.25 4.25 2.25 Z",
      },
      { kind: "circle", cx: 5.5, cy: 5.5, r: 0.66, fill: true },
    ],
  },
  target: {
    elements: [
      { kind: "circle", cx: 8, cy: 8, r: 6 },
      { kind: "circle", cx: 8, cy: 8, r: 3.25 },
      { kind: "circle", cx: 8, cy: 8, r: 0.66, fill: true },
    ],
  },
  terminal: {
    elements: [
      { kind: "rect", x: 1.75, y: 2.75, width: 12.5, height: 10.5, rx: 2 },
      { kind: "path", d: "M4.5 6 L6.5 8 L4.5 10" },
      { kind: "line", x1: 8, y1: 10, x2: 11, y2: 10 },
    ],
  },
  "text-size-down": {
    elements: [
      { kind: "path", d: "M2 13 L6 3 L10 13" },
      { kind: "line", x1: 3.25, y1: 10, x2: 8.75, y2: 10 },
      { kind: "line", x1: 12.75, y1: 3, x2: 12.75, y2: 9.5 },
      { kind: "path", d: "M13.987 8.263 L12.75 9.5 L11.513 8.263" },
    ],
  },
  "text-size-up": {
    elements: [
      { kind: "path", d: "M2 13 L6 3 L10 13" },
      { kind: "line", x1: 3.25, y1: 10, x2: 8.75, y2: 10 },
      { kind: "line", x1: 12.75, y1: 9.5, x2: 12.75, y2: 3 },
      { kind: "path", d: "M11.513 4.237 L12.75 3 L13.987 4.237" },
    ],
  },
  ticket: {
    elements: [
      {
        kind: "path",
        d: "M3.25 3.5 H12.75 A1.25 1.25 0 0 1 14 4.75 V6.25 A1.75 1.75 0 0 0 14 9.75 V11.25 A1.25 1.25 0 0 1 12.75 12.5 H3.25 A1.25 1.25 0 0 1 2 11.25 V9.75 A1.75 1.75 0 0 0 2 6.25 V4.75 A1.25 1.25 0 0 1 3.25 3.5 Z",
      },
      { kind: "circle", cx: 9.75, cy: 5.75, r: 0.66, fill: true },
      { kind: "circle", cx: 9.75, cy: 8, r: 0.66, fill: true },
      { kind: "circle", cx: 9.75, cy: 10.25, r: 0.66, fill: true },
    ],
  },
  timer: {
    elements: [
      { kind: "circle", cx: 8, cy: 9, r: 5 },
      { kind: "line", x1: 6.25, y1: 1.75, x2: 9.75, y2: 1.75 },
      { kind: "line", x1: 8, y1: 1.75, x2: 8, y2: 4 },
      { kind: "line", x1: 8, y1: 9, x2: 10, y2: 7 },
    ],
  },
  trash: {
    elements: [
      {
        kind: "path",
        d: "M3.5 4.25 L4.105 11.907 C4.187 12.948 5.055 13.75 6.098 13.75 L9.902 13.75 C10.945 13.75 11.813 12.948 11.895 11.907 L12.5 4.25",
      },
      { kind: "line", x1: 2.25, y1: 4.25, x2: 13.75, y2: 4.25 },
      {
        kind: "path",
        d: "M6 4.25 L6 3.25 C6 2.698 6.448 2.25 7 2.25 L9 2.25 C9.552 2.25 10 2.698 10 3.25 L10 4.25",
      },
      { kind: "line", x1: 6.75, y1: 7, x2: 6.75, y2: 11 },
      { kind: "line", x1: 9.25, y1: 7, x2: 9.25, y2: 11 },
    ],
  },
  undo: {
    elements: [
      { kind: "path", d: "M2.75 6.5 H9.75 A3.5 3.5 0 0 1 9.75 13.5 H6.25" },
      { kind: "path", d: "M6 3.25 L2.75 6.5 L6 9.75" },
    ],
  },
  upload: {
    elements: [
      { kind: "line", x1: 8, y1: 9.25, x2: 8, y2: 2.25 },
      { kind: "path", d: "M4.75 5.5 L8 2.25 L11.25 5.5" },
      {
        kind: "path",
        d: "M2.5 10.5 L2.5 12 C2.5 12.828 3.172 13.5 4 13.5 L12 13.5 C12.828 13.5 13.5 12.828 13.5 12 L13.5 10.5",
      },
    ],
  },
  "user-check": {
    elements: [
      { kind: "circle", cx: 6, cy: 5.25, r: 2.5 },
      { kind: "path", d: "M1.75 13.5 C2.25 11.25 3.9 9.75 6 9.75 C8.1 9.75 9.75 11.25 10.25 13.5" },
      { kind: "path", d: "M10.25 6.25 L11.5 7.5 L14.25 4.75" },
    ],
  },
  "user-circle": {
    elements: [
      { kind: "circle", cx: 8, cy: 8, r: 6 },
      { kind: "circle", cx: 8, cy: 6.25, r: 2 },
      {
        kind: "path",
        d: "M4.25 12.75 C5.1 11.3 6.45 10.5 8 10.5 C9.55 10.5 10.9 11.3 11.75 12.75",
      },
    ],
  },
  "user-plus": {
    elements: [
      { kind: "circle", cx: 6, cy: 5.25, r: 2.5 },
      { kind: "path", d: "M1.75 13.5 C2.25 11.25 3.9 9.75 6 9.75 C8.1 9.75 9.75 11.25 10.25 13.5" },
      { kind: "line", x1: 12, y1: 4, x2: 12, y2: 8 },
      { kind: "line", x1: 10, y1: 6, x2: 14, y2: 6 },
    ],
  },
  "user-x": {
    elements: [
      { kind: "circle", cx: 6, cy: 5.25, r: 2.5 },
      { kind: "path", d: "M1.75 13.5 C2.25 11.25 3.9 9.75 6 9.75 C8.1 9.75 9.75 11.25 10.25 13.5" },
      { kind: "line", x1: 10.5, y1: 4.5, x2: 13.5, y2: 7.5 },
      { kind: "line", x1: 13.5, y1: 4.5, x2: 10.5, y2: 7.5 },
    ],
  },
  users: {
    elements: [
      { kind: "circle", cx: 6, cy: 5.25, r: 2.5 },
      { kind: "path", d: "M1.75 13.5 C2.25 11.25 3.9 9.75 6 9.75 C8.1 9.75 9.75 11.25 10.25 13.5" },
      { kind: "path", d: "M10.25 2.85 A2.5 2.5 0 0 1 10.25 7.65" },
      { kind: "path", d: "M11.75 10 C12.9 10.5 13.7 11.8 14 13.5" },
    ],
  },
  wifi: {
    elements: [
      { kind: "path", d: "M2.05 5.75 A9 9 0 0 1 13.95 5.75" },
      { kind: "path", d: "M3.53 8.5 A6 6 0 0 1 12.47 8.5" },
      { kind: "path", d: "M5.56 10.75 A3 3 0 0 1 10.44 10.75" },
      { kind: "circle", cx: 8, cy: 12.5, r: 0.66, fill: true },
    ],
  },
  "wifi-off": {
    elements: [
      { kind: "path", d: "M2.05 5.75 A9 9 0 0 1 2.534 5.353 M6.367 3.652 A9 9 0 0 1 13.95 5.75" },
      { kind: "path", d: "M3.53 8.5 A6 6 0 0 1 4.69 7.498 M9.154 6.614 A6 6 0 0 1 12.47 8.5" },
      { kind: "path", d: "M5.56 10.75 A3 3 0 0 1 6.948 9.686" },
      { kind: "circle", cx: 8, cy: 12.5, r: 0.66, fill: true },
      { kind: "line", x1: 2.75, y1: 2.75, x2: 13.25, y2: 13.25 },
    ],
  },
  wrench: {
    elements: [
      {
        kind: "path",
        d: "M8.63 9.13 A3.75 3.75 0 0 0 13.7 4.28 L11.42 6.56 L9.44 4.58 L11.72 2.3 A3.75 3.75 0 0 0 6.87 7.37 L2.83 11.41 A1.25 1.25 0 0 0 4.59 13.17 Z",
      },
    ],
  },
  "x-circle": {
    elements: [
      { kind: "circle", cx: 8, cy: 8, r: 6 },
      { kind: "line", x1: 5.75, y1: 5.75, x2: 10.25, y2: 10.25 },
      { kind: "line", x1: 10.25, y1: 5.75, x2: 5.75, y2: 10.25 },
    ],
  },
} as const satisfies Record<string, UpIconData>;

export type UpIconName = keyof typeof UP_ICONS;

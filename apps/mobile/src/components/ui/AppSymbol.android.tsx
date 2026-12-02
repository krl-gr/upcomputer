import type { Icon } from "@tabler/icons-react-native/types";
/* Package-root imports eagerly register the entire Tabler icon set in Metro. */
import IconAlertCircle from "@tabler/icons-react-native/IconAlertCircle";
import IconBolt from "@tabler/icons-react-native/IconBolt";
import IconBrain from "@tabler/icons-react-native/IconBrain";
import IconCheck from "@tabler/icons-react-native/IconCheck";
import IconChevronDown from "@tabler/icons-react-native/IconChevronDown";
import IconChevronUp from "@tabler/icons-react-native/IconChevronUp";
import IconCircleDot from "@tabler/icons-react-native/IconCircleDot";
import IconCircleXFilled from "@tabler/icons-react-native/IconCircleXFilled";
import IconClipboard from "@tabler/icons-react-native/IconClipboard";
import IconCopy from "@tabler/icons-react-native/IconCopy";
import IconDeviceDesktop from "@tabler/icons-react-native/IconDeviceDesktop";
import IconDeviceMobile from "@tabler/icons-react-native/IconDeviceMobile";
import IconDotsVertical from "@tabler/icons-react-native/IconDotsVertical";
import IconEdit from "@tabler/icons-react-native/IconEdit";
import IconEye from "@tabler/icons-react-native/IconEye";
import IconFileDiff from "@tabler/icons-react-native/IconFileDiff";
import IconFolder from "@tabler/icons-react-native/IconFolder";
import IconFolderOpen from "@tabler/icons-react-native/IconFolderOpen";
import IconGitPullRequestClosed from "@tabler/icons-react-native/IconGitPullRequestClosed";
import IconGitPullRequestDraft from "@tabler/icons-react-native/IconGitPullRequestDraft";
import IconGitCommit from "@tabler/icons-react-native/IconGitCommit";
import IconGitBranch from "@tabler/icons-react-native/IconGitBranch";
import IconGitMerge from "@tabler/icons-react-native/IconGitMerge";
import IconGitPullRequest from "@tabler/icons-react-native/IconGitPullRequest";
import IconHammer from "@tabler/icons-react-native/IconHammer";
import IconKeyboard from "@tabler/icons-react-native/IconKeyboard";
import IconKeyboardHide from "@tabler/icons-react-native/IconKeyboardHide";
import IconLock from "@tabler/icons-react-native/IconLock";
import IconMessage from "@tabler/icons-react-native/IconMessage";
import IconMinus from "@tabler/icons-react-native/IconMinus";
import IconRobot from "@tabler/icons-react-native/IconRobot";
import IconTerminal2 from "@tabler/icons-react-native/IconTerminal2";
import IconTool from "@tabler/icons-react-native/IconTool";
import IconWorld from "@tabler/icons-react-native/IconWorld";
import IconX from "@tabler/icons-react-native/IconX";
import type { AndroidSymbol, SFSymbol, SymbolViewProps } from "expo-symbols";
import { StyleSheet, View } from "react-native";
import { withUniwind } from "uniwind";
import { UpIconView, upIconProps, type UpIconName } from "../up-icons/UpIcon";
import { IconFilterCircleFilled } from "./IconFilterCircleFilled.android";
import { upIconOfSymbol, type UpSymbolName } from "../up-icons/upSymbol";

// The iPhone draws SF Symbols, which may only ship on Apple platforms; Android draws the closest
// iconmcp icon, the set the iPhone uses for its own (`up.*`) icons.
const ANDROID_ICON_BY_SF_SYMBOL = {
  plusminus: "plus-minus",
  "arrow.left": "arrow-left",
  "arrow.right": "arrow-right",
  "arrow.left.arrow.right": "swap-horizontal",
  "arrow.clockwise": "rotate-cw",
  "arrow.down": "arrow-down",
  "arrow.down.circle": "arrow-circle-down",
  "arrow.right.circle": "arrow-circle-right",
  "square.3.layers.3d": "layers",
  "arrow.turn.left.up": "corner-left-up",
  "arrow.up": "arrow-up",
  "arrow.up.circle": "arrow-circle-up",
  "arrow.up.left.and.arrow.down.right": "expand-diagonal",
  "arrow.down.right.and.arrow.up.left": "collapse-diagonal",
  "arrow.up.right": "arrow-up-right",
  "arrow.up.right.circle": "arrow-up-right-circle",
  "arrow.uturn.backward": "undo",
  "arrow.uturn.forward": "redo",
  archivebox: "archive",
  "archivebox.fill": "archive",
  bell: "bell",
  "bell.badge": "bell-dot",
  bolt: "bolt",
  "bolt.circle": "bolt",
  "bolt.horizontal.circle": "bolt",
  brain: "brain",
  "cable.connector": "plug",
  camera: "camera",
  car: "car",
  "chart.bar.xaxis": "bar-chart",
  checkmark: "check",
  "checkmark.circle": "circle-check",
  "checkmark.circle.fill": "circle-check",
  circle: "circle",
  "circle.fill": "circle-fill",
  "circle.dashed": "circle-dashed",
  "circle.inset.filled": "circle-inset",
  "circle.dashed.inset.filled": "circle-dashed-inset",
  "calendar.badge.clock": "calendar-clock",
  alarm: "alarm-clock",
  clock: "clock",
  timer: "timer",
  "face.smiling": "smile",
  tag: "tag",
  ticket: "ticket",
  cloud: "cloud",
  cube: "cube",
  "chevron.down": "chevron-down",
  "chevron.left": "chevron-left",
  "chevron.left.forwardslash.chevron.right": "code",
  "chevron.right": "chevron-right",
  "chevron.up": "chevron-up",
  desktopcomputer: "monitor",
  doc: "file",
  "doc.on.clipboard": "paste",
  "doc.on.doc": "file-copy",
  "doc.text": "file-text",
  ellipsis: "more-horizontal",
  moon: "moon",
  "ellipsis.circle": "ellipsis-circle",
  "envelope.badge": "mail-unread",
  "exclamationmark.triangle": "alert",
  "exclamationmark.circle": "alert-circle",
  eye: "eye",
  "eye.slash": "eye-off",
  flask: "flask",
  folder: "folder",
  "folder.badge.plus": "folder-plus",
  "folder.fill": "folder",
  gearshape: "settings",
  globe: "globe",
  hammer: "hammer",
  headphones: "headphones",
  house: "home",
  "info.circle": "info",
  internaldrive: "hard-drive",
  iphone: "smartphone",
  keyboard: "keyboard",
  "keyboard.chevron.compact.down": "keyboard-hide",
  laptopcomputer: "laptop",
  link: "link",
  lock: "lock",
  "lock.fill": "lock",
  "lock.shield": "shield-lock",
  "checkmark.shield": "shield-check",
  checklist: "list-checks",
  "list.number": "list-ordered",
  "line.3.horizontal": "menu",
  "line.3.horizontal.decrease": "filter-lines",
  "line.3.horizontal.decrease.circle": "filter-lines",
  macmini: "set-top-box",
  macstudio: "pc-case",
  magnifyingglass: "search",
  mic: "mic",
  paintbrush: "brush",
  pencil: "pencil",
  "person.crop.circle": "user-circle",
  "person.2": "users",
  "person.fill.checkmark": "user-check",
  "person.fill.xmark": "user-x",
  "person.badge.clock": "clock-user",
  "person.badge.plus": "user-plus",
  photo: "image",
  pin: "pushpin",
  "pin.slash": "pushpin-off",
  play: "play",
  pause: "pause",
  plus: "plus",
  minus: "minus",
  "slash.circle": "ban",
  "qrcode.viewfinder": "scan-frame",
  "point.3.connected.trianglepath.dotted": "network-node",
  flowchart: "flowchart",
  "point.topleft.down.curvedto.point.bottomright.up": "route",
  safari: "compass",
  "server.rack": "server",
  stethoscope: "stethoscope",
  "sidebar.left": "sidebar-left",
  "sidebar.right": "sidebar-right",
  "slider.horizontal.3": "sliders",
  "square.and.arrow.up": "share-square",
  "square.and.pencil": "compose-note",
  "square.on.square": "copy",
  "square.grid.2x2": "grid-2x2",
  "square.split.2x1": "layout-columns",
  star: "star",
  "star.fill": "star-fill",
  "sun.max": "sun",
  "stop.fill": "stop-fill",
  target: "target",
  terminal: "terminal",
  "text.alignleft": "align-left",
  "text.bubble": "message-text",
  "questionmark.bubble": "message-question",
  "exclamationmark.shield": "shield-alert",
  "bubble.left.and.bubble.right": "messages",
  "bubble.left": "message",
  "plus.bubble": "message-plus",
  "ellipsis.bubble": "message-dots",
  "text.word.spacing": "letter-spacing",
  textformat: "case-sensitive",
  "textformat.size": "font-size",
  "textformat.size.larger": "text-size-up",
  "textformat.size.smaller": "text-size-down",
  "tray.and.arrow.down": "inbox-download",
  "tray.and.arrow.up": "upload",
  trash: "trash",
  wifi: "wifi",
  "wifi.slash": "wifi-off",
  wrench: "wrench",
  "wrench.and.screwdriver": "wrench",
  xmark: "close",
} satisfies Partial<Record<SFSymbol, UpIconName>>;

/** Tabler on both platforms (AppSymbol.tsx's CUSTOM_ICONS), and filled glyphs with a cut-out. */
const TABLER_ICON_BY_SYMBOL = {
  "git.pull-request.closed": IconGitPullRequestClosed,
  "git.pull-request.draft": IconGitPullRequestDraft,
  "git.commit": IconGitCommit,
  "git.issue": IconCircleDot,
  "arrow.branch": IconGitBranch,
  "arrow.triangle.branch": IconGitBranch,
  "arrow.triangle.merge": IconGitMerge,
  "arrow.triangle.pull": IconGitPullRequest,
  "file.diff": IconFileDiff,
  robot: IconRobot,
  "line.3.horizontal.decrease.circle.fill": IconFilterCircleFilled,
  "xmark.circle.fill": IconCircleXFilled,
} satisfies Record<string, Icon>;
const TABLER_ICON_LOOKUP: Partial<Record<string, Icon>> = TABLER_ICON_BY_SYMBOL;
const UP_ICON_LOOKUP: Partial<Record<string, UpIconName>> = ANDROID_ICON_BY_SF_SYMBOL;

const ANDROID_ICON_BY_MATERIAL_NAME = {
  bolt: IconBolt,
  build: IconTool,
  chat: IconMessage,
  chat_bubble: IconMessage,
  check: IconCheck,
  close: IconX,
  construction: IconHammer,
  content_copy: IconCopy,
  content_paste: IconClipboard,
  desktop_windows: IconDeviceDesktop,
  edit: IconEdit,
  error: IconAlertCircle,
  folder: IconFolder,
  folder_open: IconFolderOpen,
  keyboard: IconKeyboard,
  keyboard_arrow_down: IconChevronDown,
  keyboard_arrow_up: IconChevronUp,
  keyboard_hide: IconKeyboardHide,
  lock: IconLock,
  more_vert: IconDotsVertical,
  merge: IconGitMerge,
  psychology: IconBrain,
  public: IconWorld,
  remove: IconMinus,
  smartphone: IconDeviceMobile,
  terminal: IconTerminal2,
  visibility: IconEye,
} satisfies Partial<Record<AndroidSymbol, Icon>>;

export type { SFSymbol } from "expo-symbols";
export type AppSymbolName =
  | keyof typeof ANDROID_ICON_BY_SF_SYMBOL
  | keyof typeof TABLER_ICON_BY_SYMBOL
  | UpSymbolName
  | {
      ios: SFSymbol;
      android: keyof typeof ANDROID_ICON_BY_MATERIAL_NAME;
    };

export type AppSymbolViewProps = Omit<SymbolViewProps, "name"> & { name: AppSymbolName };

export function isAppSymbolName(name: string): name is Extract<AppSymbolName, string> {
  return (
    Object.prototype.hasOwnProperty.call(ANDROID_ICON_BY_SF_SYMBOL, name) ||
    Object.prototype.hasOwnProperty.call(TABLER_ICON_BY_SYMBOL, name)
  );
}

function AppSymbolView(props: AppSymbolViewProps) {
  // A paired name draws the iPhone's symbol; its Material name is the fallback.
  const materialName = typeof props.name === "string" ? undefined : props.name.android;
  const sfSymbol = typeof props.name === "string" ? props.name : props.name.ios;
  const upIcon = upIconOfSymbol(sfSymbol) ?? UP_ICON_LOOKUP[sfSymbol];
  const AndroidIcon = upIcon
    ? undefined
    : (TABLER_ICON_LOOKUP[sfSymbol] ??
      (materialName ? ANDROID_ICON_BY_MATERIAL_NAME[materialName] : undefined));

  if (!upIcon && !AndroidIcon) {
    return props.fallback ?? null;
  }

  // react-native-svg applies style.transform to its inner path around (0,0), so a
  // rotated icon draws outside its box. Transform a wrapping View instead.
  const transformed = StyleSheet.flatten(props.style)?.transform !== undefined;
  const style = transformed ? undefined : props.style;
  const icon = upIcon ? (
    <UpIconView {...upIconProps(props)} style={style} name={upIcon} />
  ) : AndroidIcon ? (
    <AndroidIcon
      accessibilityLabel={props.accessibilityLabel}
      color={props.tintColor}
      size={props.size}
      strokeWidth={2}
      style={style}
      testID={props.testID}
    />
  ) : null;
  return transformed ? <View style={props.style}>{icon}</View> : icon;
}

export const SymbolView = withUniwind(AppSymbolView);

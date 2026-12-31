import { groupIconColorLabels } from "@t3tools/client-runtime/thread-group-editor";
import { ProjectIconColor } from "@t3tools/contracts/project";
import type { Msg } from "gt-react-native";

export {
  defaultProjectIcon,
  describeProjectIcon,
  filterProjectIconNames,
  firstEmoji,
  formatProjectIconLabel,
  hasDefaultProjectIcon,
  initialProjectIconDraft,
  isValidProjectMonogram,
  PROJECT_EMOJI_CATEGORIES,
  PROJECT_EMOJIS,
  PROJECT_ICON_CATEGORIES,
  projectIconFromDraft,
  type ProjectIconDraft,
} from "@t3tools/client-runtime/project-icon-options";

const SWATCH_CLASS_BY_COLOR: Record<ProjectIconColor, string> = {
  gray: "bg-gray-500",
  red: "bg-red-500",
  orange: "bg-orange-500",
  amber: "bg-amber-500",
  yellow: "bg-yellow-500",
  lime: "bg-lime-500",
  green: "bg-green-500",
  emerald: "bg-emerald-500",
  teal: "bg-teal-500",
  cyan: "bg-cyan-500",
  sky: "bg-sky-500",
  blue: "bg-blue-500",
  indigo: "bg-indigo-500",
  violet: "bg-violet-500",
  purple: "bg-purple-500",
  fuchsia: "bg-fuchsia-500",
  pink: "bg-pink-500",
  rose: "bg-rose-500",
};

export const PROJECT_ICON_COLORS: ReadonlyArray<{
  readonly value: ProjectIconColor;
  readonly label: string | Msg;
  readonly swatchClassName: string;
}> = ProjectIconColor.literals.map((value) => ({
  value,
  label: groupIconColorLabels[value],
  swatchClassName: SWATCH_CLASS_BY_COLOR[value],
}));

import { createNativeStackScreen } from "@react-navigation/native-stack";

import { ArtifactRouteScreen } from "../artifacts/ArtifactRouteScreen";
import { ArtifactShareScreen } from "../artifacts/ArtifactShareScreen";
import { ArtifactVersionsScreen } from "../artifacts/ArtifactVersionsScreen";
import { BotMemoryScreen } from "../bots/BotMemoryScreen";
import { BotModelScreen } from "../bots/BotModelScreen";
import { BotSettingsScreen } from "../bots/BotSettingsScreen";
import { BotTasksScreen } from "../bots/BotTasksScreen";
import { pageRoute, sheetRoute } from "../layout/route-options";
import { AutomationRouteScreen } from "./automations/AutomationRouteScreen";
import { TaskCreateScreen } from "./TaskCreateScreen";
import { TaskFiltersScreen } from "./TaskFiltersScreen";
import { TaskRouteScreen } from "./TaskRouteScreen";
import { TaskRunMessageScreen } from "./TaskRunMessageScreen";
import { TaskTagsScreen } from "./TaskTagsScreen";
import { WorkersScreen } from "../workers/WorkersScreen";

/** Up.computer's task, artifact and bot pages on the root stack, beside the workspace's other detail pages. */
export const TASK_SCREENS = {
  Task: createNativeStackScreen({
    screen: TaskRouteScreen,
    linking: "tasks/:environmentId/:taskId",
    options: pageRoute({ duoMinimize: "never" }),
  }),
  Automation: createNativeStackScreen({
    screen: AutomationRouteScreen,
    linking: "automations/:environmentId/:automationId",
    options: pageRoute({ duoMinimize: "never" }),
  }),
  Artifact: createNativeStackScreen({
    screen: ArtifactRouteScreen,
    linking: "artifacts/:environmentId/:artifactId",
    options: pageRoute({ duoMinimize: "never" }),
  }),
  ArtifactVersions: createNativeStackScreen({
    screen: ArtifactVersionsScreen,
    options: sheetRoute({ detent: 0.75, androidFit: true }),
  }),
  ArtifactShare: createNativeStackScreen({
    screen: ArtifactShareScreen,
    options: sheetRoute({ detent: 0.5, androidFit: true }),
  }),
  TaskCreate: createNativeStackScreen({
    screen: TaskCreateScreen,
    options: sheetRoute({ detent: 0.75, androidFit: true }),
  }),
  // A full page on Android, as Add project is.
  TaskFilters: createNativeStackScreen({
    screen: TaskFiltersScreen,
    options: sheetRoute({ detent: "full", android: "card" }),
  }),
  TaskTags: createNativeStackScreen({
    screen: TaskTagsScreen,
    options: sheetRoute({ detent: 0.75, androidFit: true }),
  }),
  TaskRunMessage: createNativeStackScreen({
    screen: TaskRunMessageScreen,
    options: sheetRoute({ detent: 0.75, androidFit: true }),
  }),
  Workers: createNativeStackScreen({
    screen: WorkersScreen,
    linking: "workers",
    options: pageRoute({ duoMinimize: "never" }),
  }),
  BotMemory: createNativeStackScreen({
    screen: BotMemoryScreen,
    options: sheetRoute({ detent: 0.75, androidFit: true }),
  }),
  BotTasks: createNativeStackScreen({
    screen: BotTasksScreen,
    options: sheetRoute({ detent: 0.75, androidFit: true }),
  }),
  BotSettings: createNativeStackScreen({
    screen: BotSettingsScreen,
    // Android: a Material bottom sheet sized to the form, like New task's.
    options: sheetRoute({ detent: "full", androidFit: true }),
  }),
  // As the thread settings sheet: its own stack reaches the sheet's top.
  BotModel: createNativeStackScreen({
    screen: BotModelScreen,
    options: sheetRoute({ detent: "full", header: "none", android: "card", spansRail: true }),
  }),
};

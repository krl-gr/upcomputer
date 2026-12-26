import { COMPUTER_USE_WEB_FEATURE } from "@t3tools/computer-use-web/feature";
import { ARTIFACTS_WEB_FEATURE } from "@t3tools/tasks-web/artifacts";
import { TASKS_WEB_FEATURE } from "@t3tools/tasks-web/feature";
import {
  UPCOMPUTER_PRODUCT_FLAGS,
  UPCOMPUTER_PRODUCT_SURFACES,
} from "@t3tools/shared/productFlags";

import { COMPUTER_PAGE_WEB_FEATURE } from "../computerPage/feature";
import { LINKED_PROJECTS_WEB_FEATURE } from "../linkedProjects/feature";
import { T3_CODE_IMPORT_WEB_FEATURE } from "../t3CodeImport/feature";
import { THREAD_PROJECT_MOVE_WEB_FEATURE } from "../threadProjectMove/feature";
import { USER_SURVEYS_WEB_FEATURE } from "../userSurvey/feature";
import { composeExperimentalWebFeatures } from "./WebProduct";

/**
 * The web product this build ships: core plus its web features, with the
 * upstream features UpComputer does not ship hidden and its own versions of
 * the replaceable surfaces. Another product build replaces this module with
 * its own composition.
 */
export const WEB_PRODUCT = composeExperimentalWebFeatures(
  [
    COMPUTER_PAGE_WEB_FEATURE,
    COMPUTER_USE_WEB_FEATURE,
    LINKED_PROJECTS_WEB_FEATURE,
    THREAD_PROJECT_MOVE_WEB_FEATURE,
    TASKS_WEB_FEATURE,
    ARTIFACTS_WEB_FEATURE,
    USER_SURVEYS_WEB_FEATURE,
    T3_CODE_IMPORT_WEB_FEATURE,
  ],
  { flags: UPCOMPUTER_PRODUCT_FLAGS, surfaces: UPCOMPUTER_PRODUCT_SURFACES },
);

// The pure host module: the product entry imports this file while the
// connection runtime is still initializing. The page loads on first visit.
import { defineExperimentalWebFeature } from "../product/WebFeature";
import { COMPUTER_PAGE_PATH } from "./computerPageRoute";

/** The page a computer's info button opens: what runs on it and how much of it that uses. */
export const COMPUTER_PAGE_WEB_FEATURE = defineExperimentalWebFeature({
  id: "upcomputer.computer-page.web",
  version: 1,
  routes: [{ id: "computer", path: COMPUTER_PAGE_PATH, load: () => import("./ComputerPage") }],
});

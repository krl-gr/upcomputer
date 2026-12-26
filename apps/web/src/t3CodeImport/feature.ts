import { T3CodeImportRpcGroup } from "@t3tools/contracts/t3CodeImport";

// The pure host module: the product entry imports this file while the
// connection runtime is still initializing.
import { defineExperimentalWebFeature } from "../product/WebFeature";

/** The T3 Code import's RPCs; its sidebar card and Settings row are part of core. */
export const T3_CODE_IMPORT_WEB_FEATURE = defineExperimentalWebFeature({
  id: "upcomputer.t3-code-import.web",
  version: 1,
  rpcGroups: [T3CodeImportRpcGroup],
});

import {
  UPCOMPUTER_PRODUCT_FLAGS,
  UPCOMPUTER_PRODUCT_SURFACES,
} from "@t3tools/shared/productFlags";

import {
  composeExperimentalWebFeatures,
  type ExperimentalWebProductComposition,
} from "./WebProduct";

// Core modules the EPUB preview also bundles read the product here: `productEntry` there would
// bring every feature's `import()` into that entry and split the app's startup into dozens of
// chunks (scripts/verify-eager-chunks.ts). main.tsx installs it; the preview gets no features.
let installed: ExperimentalWebProductComposition | undefined;
let withoutFeatures: ExperimentalWebProductComposition | undefined;

export function installWebProduct(product: ExperimentalWebProductComposition): void {
  installed = product;
}

export function activeWebProduct(): ExperimentalWebProductComposition {
  return (
    installed ??
    (withoutFeatures ??= composeExperimentalWebFeatures([], {
      flags: UPCOMPUTER_PRODUCT_FLAGS,
      surfaces: UPCOMPUTER_PRODUCT_SURFACES,
    }))
  );
}

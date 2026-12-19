import type { ExperimentalWebProductComposition } from "../src/product/WebProduct";
import { WEB_PRODUCT } from "../src/product/productEntry";

/** Stands in for `src/product/activeWebProduct.ts` in tests (see vite.config.ts). */
export function installWebProduct(_product: ExperimentalWebProductComposition): void {}

export function activeWebProduct(): ExperimentalWebProductComposition {
  return WEB_PRODUCT;
}

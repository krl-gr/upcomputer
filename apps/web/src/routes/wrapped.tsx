import { createFileRoute, redirect } from "@tanstack/react-router";

import { WrappedPage } from "../components/wrapped/WrappedPage";
import { isProductFeatureShown } from "../product/productFlags";
import { markWrappedOpened } from "../state/wrappedNotice";

export const Route = createFileRoute("/wrapped")({
  beforeLoad: () => {
    if (!isProductFeatureShown("wrapped")) throw redirect({ to: "/", replace: true });
  },
  onEnter: markWrappedOpened,
  component: WrappedPage,
});

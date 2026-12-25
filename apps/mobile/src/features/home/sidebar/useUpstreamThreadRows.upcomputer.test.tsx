import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vite-plus/test";

import { deriveLayout } from "../../../lib/layout";
import { NativeWorkspaceModeContext } from "../../../native/v5-workspace-context";
import { AdaptiveWorkspaceContext } from "../../layout/adaptive-workspace-context";
import { useUpstreamThreadRows } from "./useUpstreamThreadRows";

const phone = deriveLayout({ width: 390, height: 844 });
const tablet = deriveLayout({ width: 1180, height: 820 });

function Rows() {
  return useUpstreamThreadRows() ? "upstream" : "ours";
}

it.each([
  { list: "the phone's Chats list", layout: phone, native: false, rows: "ours" },
  { list: "a compact iOS window with native columns", layout: phone, native: true, rows: "ours" },
  { list: "iOS's native sidebar column", layout: tablet, native: true, rows: "ours" },
  { list: "the sidebar the layout draws", layout: tablet, native: false, rows: "upstream" },
])("$list shows $rows rows", ({ layout, native, rows }) => {
  expect(
    renderToStaticMarkup(
      <NativeWorkspaceModeContext value={native}>
        <AdaptiveWorkspaceContext value={{ layout } as never}>
          <Rows />
        </AdaptiveWorkspaceContext>
      </NativeWorkspaceModeContext>,
    ),
  ).toBe(rows);
});

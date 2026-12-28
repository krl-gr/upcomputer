import { renderToString } from "react-dom/server";
import { expect, it } from "vite-plus/test";

import { ChatPreviewContext, publishSplitPanelReveal, useFindSplitPanel } from "./splitPanelChat";

it("a previewed chat has no panel to open a link in, even with the same chat's panel under it", () => {
  const reveal = () => {};
  using _reveal = { [Symbol.dispose]: publishSplitPanelReveal("env:chat", reveal) };
  const find = (preview: boolean, chat: string) => {
    let found: (() => void) | undefined;
    function Link() {
      found = useFindSplitPanel()(chat);
      return null;
    }
    renderToString(
      <ChatPreviewContext value={preview}>
        <Link />
      </ChatPreviewContext>,
    );
    return found;
  };

  expect(find(true, "env:chat")).toBeUndefined();
  expect(find(false, "env:no-column")).toBeUndefined();
  expect(find(false, "env:chat")).toBe(reveal);
});

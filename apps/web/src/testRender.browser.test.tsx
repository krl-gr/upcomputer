import { expect, it } from "vite-plus/test";

import { render } from "../test/render";

it("a rendered screen is still found after something before it in the body goes away", async () => {
  const popup = document.createElement("div");
  document.body.append(popup);
  await using first = await render(<p>first</p>);
  await using second = await render(<p>second</p>);
  popup.remove();
  await expect.element(first.getByText("first")).toBeVisible();
  await expect.element(second.getByText("second")).toBeVisible();
});

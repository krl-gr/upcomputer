import { expect, it } from "vite-plus/test";

import {
  artifactHref,
  artifactLinkFrom,
  artifactMarkdownLink,
  collectArtifactLinks,
  parseArtifactHref,
} from "./artifacts.ts";

it("reads back every link it writes, and names the computer only for a reader on another one", () => {
  for (const [link, href] of [
    [{ id: "a1", version: null }, "artifact://a1"],
    [{ id: "a1", version: 2 }, "artifact://a1@v2"],
    [{ id: "a1", version: null, environmentId: "env-b" }, "artifact://env-b/a1"],
    [{ id: "a/1", version: 12, environmentId: "env b/2" }, "artifact://env%20b%2F2/a%2F1@v12"],
  ] as const) {
    expect(artifactHref(link)).toBe(href);
    expect(parseArtifactHref(href)).toEqual(link);
    expect(collectArtifactLinks(`See ${artifactMarkdownLink(link, "[Draft] Q4")}.`)).toEqual([
      expect.objectContaining({ link, title: "[Draft] Q4" }),
    ]);
  }
  const artifact = { id: "a1", version: null, environmentId: "env-b" };
  expect(artifactHref(artifactLinkFrom("env-b", artifact))).toBe("artifact://a1");
  expect(artifactHref(artifactLinkFrom("env-a", artifact))).toBe("artifact://env-b/a1");
});

it("reads the computer in the app's own address, and nothing in what is no artifact link", () => {
  expect(parseArtifactHref("/artifacts?artifact=env-b:a1&v=2")).toEqual({
    environmentId: "env-b",
    id: "a1",
    version: 2,
  });
  expect(parseArtifactHref("/artifacts?artifact=a1")).toEqual({ id: "a1", version: null });
  for (const href of [
    "artifact://",
    "artifact:///a1",
    "artifact://b/",
    "artifact://a/b/c",
    "/tasks",
  ])
    expect(parseArtifactHref(href), href).toBeNull();
});

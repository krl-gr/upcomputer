import { OrchestratorMcpFailure } from "@t3tools/contracts/orchestratorMcp";
import {
  ARTIFACT_LIST_LIMIT,
  ArtifactAssetName,
  ArtifactContent,
  ArtifactData,
  ArtifactKind,
  ArtifactSummary,
  ArtifactTags,
  ArtifactTitle,
  ArtifactVersionNumber,
} from "@t3tools/tasks-contracts/v1";
import * as Schema from "effect/Schema";
import * as McpSchema from "effect/ai/McpSchema";
import * as Tool from "effect/ai/Tool";
import * as Toolkit from "effect/ai/Toolkit";

import {
  McpInvocationContext,
  ThreadManagementService,
} from "../../../../apps/server/src/extensionApi.ts";
import { ARTIFACT_ASSET_EXTENSIONS } from "./artifactMedia.ts";

// Some providers send null for an argument they leave out.
const optional = <S extends Schema.Top>(schema: S, description: string) =>
  Schema.optional(Schema.NullOr(schema)).annotate({ description });

const id = Schema.String.check(Schema.isMinLength(1)).annotate({
  description: "The artifact's id, or its artifact:// link.",
});
const projectId = Schema.String.check(Schema.isMinLength(1));
const assets = optional(
  Schema.Array(
    Schema.Struct({
      name: ArtifactAssetName,
      path: optional(Schema.String, "Absolute path of a local file. Full-access chats only."),
      base64: optional(Schema.String, "The file's bytes, when there is no path."),
    }),
  ),
  `Files the page needs, each with a path or base64. The page names one as asset:<name>, as in <img src="asset:logo.png">, or upArtifact.asset("logo.png") in a script. Types: ${ARTIFACT_ASSET_EXTENSIONS}.`,
);
const summary = optional(ArtifactSummary, "What changed, in a few words, for the version history.");
const data = optional(
  ArtifactData,
  "What the page shows, as JSON or Markdown, apart from its markup. The page reads it as upArtifact.data (parsed JSON, or text), so a later update can change the numbers alone.",
);

const PAGE_GUIDE = [
  'kind "html": body markup with its own <style> and <script>, for charts, dashboards, prototypes and tools. It has no network: inline all code, and pass images and fonts as assets.',
  "Keep what the person picks or types with upArtifact.setState({key: value}) and read it back with upArtifact.getState(); it is JSON, and it stays through updates.",
  "To let the person answer you in one click, give the page a button that calls upArtifact.sendMessage(text): it posts the text as their message in the chat beside the page, or else the chat that made it, and that starts your turn. It works only from a click or tap, up to 20,000 characters, and returns a promise. Disable the button while it runs, show when it was sent, and when it rejects or upArtifact.sendMessage is missing (an older app), offer the text to copy.",
  "Style with the app's CSS variables (--background, --foreground, --muted-foreground, --card, --border, --accent, --accent-foreground, --chart-1 to --chart-6, --radius, --font-sans, --font-mono), so it works in light and dark.",
  "Lay it out for 360px first, then wider. The app shows the title, so start with the content: the top of the page is also its thumbnail. The bottom right corner is covered by the app's menu button.",
  'kind "markdown": a document to read.',
].join(" ");

const tool = <const Name extends string, Fields extends Schema.Struct.Fields>(
  name: Name,
  readonly: boolean,
  description: string,
  parameters: Schema.Struct<Fields>,
) =>
  Tool.make(name, {
    description,
    parameters,
    success: McpSchema.CallToolResult,
    failure: OrchestratorMcpFailure,
  })
    .annotate(Tool.Readonly, readonly)
    .addDependency(McpInvocationContext)
    .addDependency(ThreadManagementService);

export const ArtifactToolkit = Toolkit.make(
  tool(
    "artifact_create",
    false,
    `Save a page or document the person will come back to, or that will be updated over time: it gets its own tab, a version history and a link. For a visual that only explains one reply, use html_render; to change an artifact that exists, artifact_update. ${PAGE_GUIDE} Put the returned \`link\`, verbatim, in your reply or in the task's output.`,
    Schema.Struct({
      projectId: optional(projectId, "Defaults to the calling chat's project."),
      title: ArtifactTitle,
      kind: ArtifactKind,
      content: ArtifactContent,
      data,
      tags: optional(ArtifactTags, "Short words to find it by."),
      assets,
      summary,
    }),
  ),
  tool(
    "artifact_get",
    true,
    "Read an artifact: title, tags, version, `data`, and `state` (what the person picked or typed in the page). Read it before you update: the person may have used the page, or another bot may have changed it. includeContent adds the page's markup, which data and tag changes do not need.",
    Schema.Struct({
      id,
      version: optional(ArtifactVersionNumber, "An older version. Defaults to the latest."),
      includeContent: optional(Schema.Boolean, "Defaults to false."),
    }),
  ),
  tool(
    "artifact_update",
    false,
    "Save the next version of an artifact. Pass only what changes; the rest stays, also the page's saved state. baseVersion is the version you read: if someone saved a newer one since, nothing is saved and you get its content and data to redo your change on. title and tags alone make no new version.",
    Schema.Struct({
      id,
      baseVersion: ArtifactVersionNumber,
      title: optional(ArtifactTitle, "A new title."),
      tags: optional(ArtifactTags, "The full new list of tags."),
      content: optional(ArtifactContent, "The full new page."),
      data: optional(ArtifactData, "The full new data. An empty string removes it."),
      state: optional(
        Schema.Record(Schema.String, Schema.Json),
        "Replaces what the page saved. Only when the person's picks should be reset.",
      ),
      assets,
      summary,
    }),
  ),
  tool(
    "artifact_list",
    true,
    "Find artifacts, newest change first, without their content. Look here before you create one that may exist.",
    Schema.Struct({
      projectId: optional(projectId, "Only this project's. Defaults to every project."),
      tags: optional(ArtifactTags, "Only those with all of these tags."),
      query: optional(Schema.String, "Words from the title or a tag."),
      includeArchived: optional(Schema.Boolean, "Defaults to false."),
      limit: optional(
        Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: ARTIFACT_LIST_LIMIT })),
        "Defaults to 30.",
      ),
    }),
  ),
  tool(
    "artifact_versions",
    true,
    "List an artifact's versions, newest first: who made each one, when and why.",
    Schema.Struct({ id }),
  ),
  tool(
    "artifact_archive",
    false,
    "Archive an artifact, or bring it back with archived: false. An archived one leaves the list and keeps its link.",
    Schema.Struct({ id, archived: Schema.Boolean }),
  ),
);

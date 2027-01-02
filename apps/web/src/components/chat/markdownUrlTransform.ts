import { parseAssistantCitationHref } from "@t3tools/shared/assistantCitations";
import { parseComposerContextHref } from "@t3tools/shared/composerContextReferences";
import {
  isWindowsDrivePathHref,
  parseMarkdownSandboxFileLink,
} from "@t3tools/shared/markdownLinks";
import { parseTaskLinkHref } from "@t3tools/shared/taskLinks";
import { parseThreadLinkHref } from "@t3tools/shared/threadLinks";
import { parseArtifactHref } from "@t3tools/tasks-contracts/v1";

import { isLocalEditorFileHref, rewriteMarkdownFileUriHref } from "../../markdown-links";

// react-markdown's defaultUrlTransform: relative URLs, and absolute ones with a safe protocol.
const SAFE_PROTOCOL = /^(?:https?|ircs?|mailto|xmpp)$/i;
function safeUrl(value: string): string {
  const colon = value.indexOf(":");
  const before = (character: string) => {
    const at = value.indexOf(character);
    return at !== -1 && colon > at;
  };
  return colon === -1 ||
    before("/") ||
    before("?") ||
    before("#") ||
    SAFE_PROTOCOL.test(value.slice(0, colon))
    ? value
    : "";
}

/** The URL ChatMarkdown may load or open for `href`, empty for an unsafe protocol. */
export function markdownUrlTransform(href: string) {
  if (parseAssistantCitationHref(href)) return href;
  if (parseComposerContextHref(href)) return href;
  // UpComputer: artifact and task links open in the app.
  if (parseThreadLinkHref(href) || parseArtifactHref(href) || parseTaskLinkHref(href)) return href;
  if (isWindowsDrivePathHref(href)) return href;
  if (isLocalEditorFileHref(href)) return href;
  if (parseMarkdownSandboxFileLink(href)) return href;
  return rewriteMarkdownFileUriHref(href) ?? safeUrl(href);
}

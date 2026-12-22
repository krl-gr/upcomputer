import {
  type ArtifactPageMessage,
  readArtifactPageMessage,
} from "@t3tools/tasks-client/artifacts/pageMessages";

/**
 * Runs in the web view's top document, around the page's sandboxed frame, and carries messages
 * between that page and the app. `secret` proves a message came through here: Android gives every
 * frame `ReactNativeWebView`, so the page could post to the app on its own.
 */
export const artifactHostScript = (secret: string) =>
  `(function(){var secret=${JSON.stringify(secret)};
window.__artifactSend=function(message){if(frames.length)frames[0].postMessage(message,"*")};
addEventListener("message",function(event){
if(!frames.length||event.source!==frames[0])return;
var active=!!(navigator.userActivation&&navigator.userActivation.isActive);
window.ReactNativeWebView.postMessage(JSON.stringify({secret:secret,active:active,message:event.data}));
})})()`;

/** The script that hands the running page a message, such as a new theme. */
export const sendToPageScript = (message: Record<string, unknown>) =>
  `window.__artifactSend&&window.__artifactSend(${JSON.stringify(message)});true;`;

/**
 * What the page asks of the app, or null for anything that did not come through the host script.
 * Following a link takes the person's tap: a script could ask for it on its own.
 */
export function readHostMessage(raw: string, secret: string): ArtifactPageMessage | null {
  let envelope: unknown;
  try {
    envelope = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof envelope !== "object" || envelope === null) return null;
  const { secret: sent, active, message: posted } = envelope as Record<string, unknown>;
  if (sent !== secret) return null;
  const message = readArtifactPageMessage(posted);
  return message?.type === "link" && active !== true ? null : message;
}

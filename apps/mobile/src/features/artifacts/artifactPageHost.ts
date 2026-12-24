import {
  type ArtifactPageMessage,
  readArtifactPageMessage,
} from "@t3tools/tasks-client/artifacts/pageMessages";
import type { ArtifactPagePart } from "@t3tools/tasks-contracts/artifactDocument";

/** Characters handed over at once: Android's web view gets no document over 20 MiB in one go. */
const BATCH_LENGTH = 1024 * 1024;

/** Text of the page. With `file` it is also kept under that name, and `file` alone repeats it. */
type PagePiece =
  | { readonly text: string; readonly file?: string }
  | { readonly text?: undefined; readonly file: string };

function* slices(text: string) {
  for (let from = 0; from < text.length;) {
    let to = Math.min(from + BATCH_LENGTH, text.length);
    // Half of a surrogate pair does not survive the way as a character of its own.
    if (to < text.length && /[\uD800-\uDBFF]/.test(text.charAt(to - 1))) to -= 1;
    yield text.slice(from, to);
    from = to;
  }
}

function* pieces(
  parts: ReadonlyArray<ArtifactPagePart>,
  assets: Readonly<Record<string, string>>,
): Generator<PagePiece> {
  const sent = new Set<string>();
  for (const part of parts) {
    if (typeof part === "string") {
      for (const text of slices(part)) yield { text };
    } else if (sent.has(part.asset)) {
      yield { file: part.asset };
    } else {
      sent.add(part.asset);
      for (const text of slices(assets[part.asset]!)) yield { text, file: part.asset };
    }
  }
}

/** The page in batches, each made when it is asked for, so the app never holds a second copy. */
export function* artifactPageBatches(
  parts: ReadonlyArray<ArtifactPagePart>,
  assets: Readonly<Record<string, string>>,
): Generator<ReadonlyArray<PagePiece>> {
  let batch: PagePiece[] = [];
  let length = 0;
  for (const piece of pieces(parts, assets)) {
    const added = piece.text?.length ?? 0;
    if (length > 0 && length + added > BATCH_LENGTH) {
      yield batch;
      batch = [];
      length = 0;
    }
    batch.push(piece);
    length += added;
  }
  yield batch;
}

/**
 * Runs in the web view's top document. It asks the app for the page batch by batch, puts it in a
 * sandboxed frame, and then carries messages between that page and the app. `secret` proves a
 * message came through here: Android gives every frame `ReactNativeWebView`, so the page could
 * post to the app on its own.
 */
export const artifactHostScript = (secret: string) =>
  `(function(){var secret=${JSON.stringify(secret)};
var post=function(body){body.secret=secret;window.ReactNativeWebView.postMessage(JSON.stringify(body))};
var page=[],files=Object.create(null),batch=0;
var policy=window.trustedTypes&&trustedTypes.createPolicy("default",{createHTML:function(html){return page?html:null}});
window.__artifactLoad=function(pieces){if(!page)return;
if(pieces){pieces.forEach(function(piece){
if(piece.text===undefined)page.push.apply(page,files[piece.file]);
else{page.push(piece.text);if(piece.file)(files[piece.file]=files[piece.file]||[]).push(piece.text)}});
return post({batch:++batch})}
var frame=document.createElement("iframe"),html=page.join("");
frame.setAttribute("sandbox","allow-scripts");
frame.srcdoc=policy?policy.createHTML(html):html;
page=files=null;
document.body.appendChild(frame)};
addEventListener("DOMContentLoaded",function(){post({batch:0})});
window.__artifactSend=function(message){if(frames.length)frames[0].postMessage(message,"*")};
addEventListener("message",function(event){
if(!frames.length||event.source!==frames[0])return;
var active=!!(navigator.userActivation&&navigator.userActivation.isActive);
post({active:active,message:event.data});
})})()`;

/** The script that hands the outer document a batch, or null after the last one. */
export const loadPageScript = (batch: ReadonlyArray<PagePiece> | null) =>
  `window.__artifactLoad&&window.__artifactLoad(${JSON.stringify(batch)});true;`;

/** The script that hands the running page a message, such as a new theme. */
export const sendToPageScript = (message: Record<string, unknown>) =>
  `window.__artifactSend&&window.__artifactSend(${JSON.stringify(message)});true;`;

/** The outer document is ready for this batch of the page, counted from 0. */
export interface ArtifactBatchRequest {
  readonly type: "batch";
  readonly batch: number;
}

/**
 * What the page or the host script asks of the app, or null for anything that did not come through
 * the host script. Following a link takes the person's tap: a script could ask for it on its own.
 */
export function readHostMessage(
  raw: string,
  secret: string,
): ArtifactPageMessage | ArtifactBatchRequest | null {
  let envelope: unknown;
  try {
    envelope = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof envelope !== "object" || envelope === null) return null;
  const { secret: sent, active, message: posted, batch } = envelope as Record<string, unknown>;
  if (sent !== secret) return null;
  if (typeof batch === "number") return { type: "batch", batch };
  const message = readArtifactPageMessage(posted);
  return message?.type === "link" && active !== true ? null : message;
}

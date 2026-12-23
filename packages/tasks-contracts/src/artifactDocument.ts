import { ARTIFACT_BASE_CSS, ARTIFACT_BRIDGE } from "./artifactBridge.ts";

/**
 * Everything a page may do. It sits in the outer document, so no page markup can come before it.
 * The page frame inherits it, and `frame-src` also stops that frame from navigating itself: a
 * policy in the page's own document would not, and `location = "https://…?secret"` would leave.
 */
const CONTENT_SECURITY_POLICY = [
  "default-src 'none'",
  "script-src 'unsafe-inline'",
  "style-src 'unsafe-inline'",
  "img-src data: blob:",
  "media-src data: blob:",
  "font-src data:",
  "connect-src 'none'",
  "frame-src 'none'",
  "worker-src 'none'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  // Where the browser has it, the bridge's own policy is the only way to write markup or code.
  "require-trusted-types-for 'script'",
  "trusted-types default",
].join("; ");

/** The colors and fonts of the app, as `html_render` pages get them. */
export interface ArtifactPageTheme {
  readonly appearance: "light" | "dark";
  readonly variables: Readonly<Record<string, string>>;
}

export interface ArtifactDocumentInput {
  readonly version: number;
  readonly content: string;
  readonly data: string | null;
  readonly state: string | null;
  /** The version's files as `data:` URLs, by name. */
  readonly assets: Readonly<Record<string, string>>;
  readonly theme: ArtifactPageTheme;
}

const json = (text: string | null): unknown => {
  if (text === null) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
};

const attribute = (value: string) =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");

/** Writes `asset:<name>` references as the file's own bytes; an unknown name stays as it is. */
export const inlineArtifactAssets = (
  content: string,
  assets: Readonly<Record<string, string>>,
): string =>
  content.replace(/\basset:([A-Za-z0-9][A-Za-z0-9._-]*)/g, (reference, name: string) =>
    Object.hasOwn(assets, name) ? assets[name]! : reference,
  );

/** Makes the markup that could hide or start a frame inert, see `ARTIFACT_BRIDGE`. */
const disarm = (content: string) => content.replace(/(srcdoc|shadowrootmode)(?=\s*=)/gi, "_$1");

const pageDocument = (input: ArtifactDocumentInput) => {
  const boot = JSON.stringify({
    version: input.version,
    data: json(input.data),
    state: json(input.state) ?? {},
    assets: input.assets,
    theme: input.theme,
  })
    .replaceAll("<", "\\u003c")
    .replaceAll("\u2028", "\\u2028")
    .replaceAll("\u2029", "\\u2029");
  const variables = Object.entries(input.theme.variables)
    .map(([name, value]) => `${name}:${value}`)
    .join(";");
  return [
    '<!doctype html><html><head><meta charset="utf-8">',
    // Name lookups are outside the policy, and a page cannot turn them back on.
    '<meta http-equiv="x-dns-prefetch-control" content="off">',
    '<meta name="viewport" content="width=device-width,initial-scale=1">',
    // The first layer loses to every rule of the page, so a variable it defines itself wins.
    `<style>@layer{:root{${variables}}}:root{color-scheme:${input.theme.appearance}}${ARTIFACT_BASE_CSS}</style>`,
    `<script>(${ARTIFACT_BRIDGE})(${boot})</script></head><body>`,
    inlineArtifactAssets(disarm(input.content), input.assets),
    "</body></html>",
  ].join("");
};

/**
 * The document for a `sandbox="allow-scripts"` frame that shows one version. The page runs in a
 * second frame inside it, at `contentWindow.frames[0]`, and talks to the app through
 * `window.upArtifact` only.
 */
export const artifactDocument = (
  input: ArtifactDocumentInput,
  options: {
    /** Draws a page of this size enlarged `scale` times, for a picture of it. */
    readonly capture?: { readonly width: number; readonly height: number; readonly scale: number };
    /**
     * A script of the app's for the outer document, where the page cannot read it: a web view has
     * no window around the document that could listen to the page itself.
     */
    readonly hostScript?: string;
  } = {},
): string => {
  const { capture, hostScript } = options;
  const background = input.theme.variables["--background"] ?? "Canvas";
  const size =
    capture === undefined
      ? "html,body,iframe{width:100%;height:100%}"
      : `body{width:${capture.width * capture.scale}px;height:${capture.height * capture.scale}px;overflow:hidden}iframe{width:${capture.width}px;height:${capture.height}px;transform:scale(${capture.scale});transform-origin:0 0}`;
  return [
    '<!doctype html><html><head><meta charset="utf-8">',
    `<meta http-equiv="Content-Security-Policy" content="${CONTENT_SECURITY_POLICY}">`,
    '<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">',
    `<style>:root{color-scheme:${input.theme.appearance}}html,body{margin:0!important;padding:0!important;overflow:hidden;background:${background}}iframe{display:block;border:0}${size}</style>`,
    hostScript === undefined ? "" : `<script>${hostScript}</script>`,
    `</head><body><iframe sandbox="allow-scripts" srcdoc="${attribute(pageDocument(input))}"></iframe></body></html>`,
  ].join("");
};

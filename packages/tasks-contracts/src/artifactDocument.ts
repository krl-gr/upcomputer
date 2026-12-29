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

/**
 * A piece of a page's document: markup, or a file by its name. A large page is never one string
 * until something needs it whole, and a file the page uses twice is there once.
 */
export type ArtifactPagePart = string | { readonly asset: string };

type Assets = ArtifactDocumentInput["assets"];

const contentParts = (content: string, assets: Assets): ArtifactPagePart[] => {
  const parts: ArtifactPagePart[] = [];
  let from = 0;
  for (const match of content.matchAll(/\basset:([A-Za-z0-9][A-Za-z0-9._-]*)/g)) {
    const asset = match[1]!;
    if (!Object.hasOwn(assets, asset)) continue;
    parts.push(content.slice(from, match.index), { asset });
    from = match.index + match[0].length;
  }
  parts.push(content.slice(from));
  return parts;
};

const joinParts = (parts: ReadonlyArray<ArtifactPagePart>, assets: Assets) =>
  parts.map((part) => (typeof part === "string" ? part : assets[part.asset]!)).join("");

/** Writes `asset:<name>` references as the file's own bytes; an unknown name stays as it is. */
export const inlineArtifactAssets = (content: string, assets: Assets): string =>
  joinParts(contentParts(content, assets), assets);

/** Makes the markup that could hide or start a frame inert, see `ARTIFACT_BRIDGE`. */
const disarm = (content: string) => content.replace(/(srcdoc|shadowrootmode)(?=\s*=)/gi, "_$1");

const scriptJson = (value: unknown) =>
  JSON.stringify(value)
    .replaceAll("<", "\\u003c")
    .replaceAll("\u2028", "\\u2028")
    .replaceAll("\u2029", "\\u2029");

/**
 * The files `upArtifact.asset` can give. One the markup already holds is left out unless some text
 * of the page may ask for it by name, since a second copy doubles what a large page costs to open.
 */
const assetsToAskFor = (
  content: ReadonlyArray<ArtifactPagePart>,
  { assets, data, state }: ArtifactDocumentInput,
): Assets => {
  if ([...content, data, state].some((text) => typeof text === "string" && /asset/i.test(text)))
    return assets;
  const inMarkup = new Set(content.map((part) => (typeof part === "string" ? null : part.asset)));
  return Object.fromEntries(Object.entries(assets).filter(([name]) => !inMarkup.has(name)));
};

/** The files as the text of a script's object. One with a character to escape is written out. */
const assetsJson = (assets: Assets): ArtifactPagePart[] => [
  "{",
  ...Object.entries(assets).flatMap(([asset, url], index): ArtifactPagePart[] => {
    const name = `${index === 0 ? "" : ","}${scriptJson(asset)}:`;
    return /[^\w:;,.+/=-]/.test(url) ? [name + scriptJson(url)] : [`${name}"`, { asset }, '"'];
  }),
  "}",
];

/** The document of the page's own frame, for a host that builds the frame by itself. */
export const artifactPageParts = (input: ArtifactDocumentInput): ArtifactPagePart[] => {
  const boot = scriptJson({
    version: input.version,
    data: json(input.data),
    state: json(input.state) ?? {},
    theme: input.theme,
  });
  const variables = Object.entries(input.theme.variables)
    .map(([name, value]) => `${name}:${value}`)
    .join(";");
  const head = [
    '<!doctype html><html><head><meta charset="utf-8">',
    // Name lookups are outside the policy, and a page cannot turn them back on.
    '<meta http-equiv="x-dns-prefetch-control" content="off">',
    '<meta name="viewport" content="width=device-width,initial-scale=1">',
    // The first layer loses to every rule of the page, so a variable it defines itself wins.
    `<style>@layer{:root{${variables}}}:root{color-scheme:${input.theme.appearance}}${ARTIFACT_BASE_CSS}</style>`,
    `<script>(${ARTIFACT_BRIDGE})(${boot.slice(0, -1)},"assets":`,
  ].join("");
  const content = contentParts(disarm(input.content), input.assets);
  return [
    head,
    ...assetsJson(assetsToAskFor(content, input)),
    "})</script></head><body>",
    ...content,
    "</body></html>",
  ];
};

const outerDocument = (input: {
  readonly theme: ArtifactPageTheme;
  readonly size: string;
  readonly script: string;
  readonly body: string;
}) => {
  const background = input.theme.variables["--background"] ?? "Canvas";
  return [
    '<!doctype html><html><head><meta charset="utf-8">',
    `<meta http-equiv="Content-Security-Policy" content="${CONTENT_SECURITY_POLICY}">`,
    '<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">',
    `<style>:root{color-scheme:${input.theme.appearance}}html,body{margin:0!important;padding:0!important;overflow:hidden;background:${background}}iframe{display:block;border:0}${input.size}</style>`,
    `${input.script}</head><body>${input.body}</body></html>`,
  ].join("");
};

const FULL_SIZE = "html,body,iframe{width:100%;height:100%}";

/**
 * The outer document without its frame, for a web view: a large document does not get into one
 * whole. `hostScript` is the app's own. It adds the `sandbox="allow-scripts"` frame, which runs
 * under this document's policy like one written here, and the page in it cannot read the script.
 */
export const artifactShell = (theme: ArtifactPageTheme, hostScript: string): string =>
  outerDocument({
    theme,
    size: FULL_SIZE,
    script: `<script>${hostScript}</script>`,
    body: "",
  });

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
  } = {},
): string => {
  const { capture } = options;
  // Escaped piece by piece: the whole of a large page would be copied for every character replaced.
  const page = artifactPageParts(input)
    .map((part) => attribute(typeof part === "string" ? part : input.assets[part.asset]!))
    .join("");
  return outerDocument({
    theme: input.theme,
    size:
      capture === undefined
        ? FULL_SIZE
        : `body{width:${capture.width * capture.scale}px;height:${capture.height * capture.scale}px;overflow:hidden}iframe{width:${capture.width}px;height:${capture.height}px;transform:scale(${capture.scale});transform-origin:0 0}`,
    script: "",
    body: `<iframe sandbox="allow-scripts" srcdoc="${page}"></iframe>`,
  });
};

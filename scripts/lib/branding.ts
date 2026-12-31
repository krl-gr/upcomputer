// oxlint-disable effecttsgo/node-builtin-import -- Branding scripts are plain file passes run before and after upstream merges.
import * as NodeChildProcess from "node:child_process";

import { BRANDING_EXCEPTIONS, type BrandingException } from "./branding-exceptions.ts";

/**
 * Up.computer's thin branding: user-visible copy says Up.computer, internal
 * names stay upstream's. `scripts/apply-branding.ts` rewrites the copy and
 * `scripts/check-branding.ts` fails when a merge brings T3 copy back.
 * See docs/branding.md.
 */

export interface CopyRule {
  readonly pattern: RegExp;
  readonly replacement: string;
}

/**
 * Upstream's `t3 up` (remote access setup) is `remote` here; the command name
 * itself is set by hand in apps/server/src/cli/up.ts and pinned in the registry.
 */
const REMOTE_COMMAND_RULE: CopyRule = { pattern: /\bt3 up\b/g, replacement: "t3 remote" };

const CLI_SUBCOMMANDS =
  "help|serve|start|app|pair|auth|environment|browser|project|thread|remote|status|service|update|uninstall|theme|cutover-v1|tasks|trace|doctor|policy|triage|connect";

/**
 * The `t3` command is `up` here, the launcher the desktop app installs. Rewritten where it
 * names a subcommand, `--help` or a path, which leaves `npx t3` (upstream's npm package),
 * the `t3` MCP server (`mcp add t3 --url`) and `t3` as an identifier alone.
 */
const CLI_COMMAND_RULE: CopyRule = {
  pattern: new RegExp(
    `(?<![\\w./@$-]|npx |bunx |dlx )t3(?= (?:${CLI_SUBCOMMANDS})\\b| --help\\b| \\./)`,
    "g",
  ),
  replacement: "up",
};

/**
 * The CLI's own prose names the program too ("Remove t3 from this machine", "t3 is uninstalled.",
 * "Same as `t3`."). Quoted `"t3"`, paths, `t3.exe` and object keys are upstream's identifiers
 * and stay.
 */
const CLI_PROSE_RULE: CopyRule = {
  pattern:
    /(?<![\w./@$'"-]|-g |npx |bunx |dlx )t3(?![\w@/'"`-]|\.(?![\s"'`])|:(?! \$\{))|(?<=["'])t3(?= \w)|(?<=`)t3(?=\\?`)/g,
  replacement: "up",
};

/** T3 standing alone for the app in the CLI's prose ("Start T3", "your T3 account"); T3 Chat is another product. */
const CLI_PRODUCT_RULE: CopyRule = {
  pattern: /(?<![\w./@$'"`-])T3(?=[\s,;:!?]|'s\b|\.(?!\w))(?! Chat\b)/g,
  replacement: "Up.computer",
};

/**
 * Help names the documented `UPCOMPUTER_*` alias of a variable the user sets
 * (`applyUpcomputerEnvAliases`). service.env keeps the `T3CODE_*` names it stores.
 */
const CLI_ENV_ALIAS_RULE: CopyRule = {
  pattern: /\b(equivalent to|set) T3CODE_(?=[A-Z])/g,
  replacement: "$1 UPCOMPUTER_",
};

/**
 * Upstream's addresses and links in the relay's user copy (push text, the account deletion
 * email): mail to upstream's inbox goes to ours, and t3.codes and t3.tools links to up.computer.
 */
const RELAY_EMAIL_RULE: CopyRule = {
  pattern: /(?<![\w.+-])[\w.+-]+@(?:[\w-]+\.)*t3\.(?:codes|tools)(?![\w-])/g,
  replacement: "support@up.computer",
};
const RELAY_DOMAIN_RULE: CopyRule = {
  pattern: /(?<![\w@-])((?:[\w-]+\.)*)t3\.(?:codes|tools)(?![\w-])/g,
  replacement: "$1up.computer",
};

const RELAY_COPY_ROOTS = ["infra/relay/src/agentActivity/", "infra/relay/src/accounts/"] as const;

const isRelayCopyFile = (path: string): boolean =>
  RELAY_COPY_ROOTS.some((root) => path.startsWith(root));

const isCliFile = (path: string): boolean =>
  path.startsWith("apps/server/src/cli/") && !path.endsWith(".test.ts");

/** Also the root command's help and the desktop app's errors about installing it. */
const isCliProseFile = (path: string): boolean =>
  isCliFile(path) ||
  path === "apps/server/src/binCli.ts" ||
  path === "apps/desktop/src/app/DesktopCliCommand.ts";

/**
 * T3 standing alone for the app in the iPhone app's copy ("Open T3", "T3 Account"); T3 Chat is
 * another product. A backtick counts only as the start of a GT message (`` gt`T3 Account` ``,
 * `` msg({ context })`T3` ``, `` part`T3` ``); other template literals starting with T3 stay.
 */
const MOBILE_PRODUCT_RULE: CopyRule = {
  pattern:
    /(?<![\w./@$'-]|(?<!\b(?:gt|msg|part)|\))`|"(?=T3"))T3(?=[\s,;:!?"`]|'s\b|\.(?!\w)|$)(?! Chat\b)/g,
  replacement: "Up.computer",
};

/** The app's name as a message argument (`msg("Open {app}", { app: "T3" })`), as in the widgets. */
const MOBILE_APP_ARGUMENT_RULE: CopyRule = {
  pattern: /\bapp: "T3"/g,
  replacement: 'app: "Up.computer"',
};

/**
 * The app's native strings (Kotlin, Swift): photo album names, alerts, clipboard labels. Only the
 * phrase rules apply there; "T3" alone in native logs and task names is internal.
 */
const NATIVE_COPY_FILE = /^apps\/mobile\/modules\/.+\.(kt|swift)$/;

// Catalogs also carry shared packages' copy, which the app rule does not rebrand at its source.
const isMobileFile = (path: string): boolean =>
  path.startsWith("apps/mobile/") && !TRANSLATION_FILE.test(path) && !NATIVE_COPY_FILE.test(path);

/**
 * The desktop app's command is `up` where the web app's Settings row names it: its failure
 * toasts, PATH hint and errors ("Could not install t3", "The t3 command is unavailable").
 */
const WEB_CLI_COMMAND_RULE: CopyRule = {
  pattern:
    /(?<=\bCould not (?:install|remove|add) |\bto run \\?`)t3(?![\w.@/-])|(?<=\b[Tt]he )t3(?= command\b)/g,
  replacement: "up",
};

const isWebFile = (path: string): boolean =>
  path.startsWith("apps/web/src/") && !TRANSLATION_FILE.test(path);

// After the phrase rules, which can leave "a Up.computer home". English only: "a" is a
// word of its own in Spanish and Polish catalogs. An escape such as `\n` may touch the article.
const ENGLISH_ARTICLE_RULE: CopyRule = {
  pattern: /(?:\b|(?<=\\[nrt]))(a|A) (Up\.computer|UpComputer)\b/g,
  replacement: "$1n $2",
};

export const COPY_RULES: ReadonlyArray<CopyRule> = [
  REMOTE_COMMAND_RULE,
  CLI_COMMAND_RULE,
  { pattern: /\bT3 Code\b/g, replacement: "Up.computer" },
  { pattern: /\ba T3 thread\b/g, replacement: "an Up.computer thread" },
  // Plain words for where a provider's CLI runs, as in "run `muse login` on this T3 server host".
  {
    pattern: /\bthis (?:T3|Up\.computer) server host\b/g,
    replacement: "the computer that runs Up.computer",
  },
  {
    pattern: /\bT3 (thread|threads|server|home|process|system footprint)\b/g,
    replacement: "Up.computer $1",
  },
  { pattern: /\bT3 Server\b/g, replacement: "Up.computer server" },
  { pattern: /\bT3 Connect\b/g, replacement: "UpComputer Connect" },
  // Agent feedback goes to our PostHog, so it reaches the Up.computer team.
  { pattern: /\bthe T3 team\b/g, replacement: "the Up.computer team" },
  // Our server asks OpenRouter for zero data retention on cloud voice.
  { pattern: /\bT3 requests\b/g, replacement: "Up.computer requests" },
  // A release in messages ("Reconnected on t3@${version}"). After a package runner or a variable
  // it is upstream's npm package, which check-branding reports instead. So is one after an npm
  // install, written as a command or as an argument list (a lookbehind matches backwards, so its
  // \1 comes before the group).
  {
    pattern:
      /(?<!\b(?:npx|bunx|dlx) | (?:-y|--yes) |\} |\b(?:npm|pnpm|yarn|bun) (?:.* )?(?:install|i|add)\b.*|\1(?:install|i|add)(["'`]),.*)\bt3@(?=\$\{)/g,
    replacement: "Up.computer ",
  },
  // The home folder, as messages and docs name it for users.
  { pattern: /~\/\.t3(?=[/\s`)'"]|$)/g, replacement: "~/.upcomputer" },
  // URL-encoded, as in links that prefill the name in another app.
  { pattern: /\bT3%20Code\b/g, replacement: "Up.computer" },
  ENGLISH_ARTICLE_RULE,
  // Text agents read and repeat to the user: the HTML render tools, the device hosts' errors,
  // the browser, MCP and pull request tools.
  {
    pattern:
      /\bT3('s (?:separate )?(?:headless browser|browser|home directory|MCP gateway|pull request watch)| (?:is (?:still )?installing|could not (?:install|read)|fits the frame|injects its|shows|wakes)\b)/g,
    replacement: "Up.computer$1",
  },
  // Markdown links to the site. Other t3.codes URLs are upstream's schemas,
  // install scripts and test data.
  { pattern: /\]\(https:\/\/t3\.codes\)/g, replacement: "](https://up.computer)" },
];

const COPY_ROOTS = [
  "docs/user/",
  "apps/web/src/",
  "apps/web/index.html",
  "apps/desktop/src/",
  "apps/desktop/scripts/",
  "apps/server/src/",
  "packages/",
  // The mobile app, iOS and Android.
  "apps/mobile/src/",
  // Upstream's Nitro port shares the mobile catalogs, so its copy follows them.
  "apps/mobile-nitro/src/",
  // Push notification and Live Activity text, and the account deletion email, from the
  // Connect relay. The rest of infra/relay runs as upstream ships it.
  ...RELAY_COPY_ROOTS,
] as const;

const COPY_EXTENSIONS = /\.(ts|tsx|mjs|cjs|js|html|md)$/;

/** The web, desktop and iPhone apps' UI translations (gt catalogs), in every language. */
const TRANSLATION_FILE = /^apps\/(web|mobile|desktop)\/src\/i18n\/translations\/[\w-]+\.json$/;

/**
 * User docs, on top of the copy rules: the home directory, the hosted app, the
 * `up` command the desktop app installs, and T3 standing alone for the app.
 * Upstream's install scripts, package managers and release links need a manual
 * edit; check-branding does not catch those.
 */
const DOC_RULES: ReadonlyArray<CopyRule> = [
  REMOTE_COMMAND_RULE,
  {
    // T3 Chat is another product, whose account link stays hidden in ours, and
    // T3 Tools is upstream's company.
    pattern: /\bT3(?! Code\b| Connect\b| Chat\b| Tools\b)(?='s\b|-owned\b|-managed\b|\s|$)/g,
    replacement: "Up.computer",
  },
  { pattern: /\bapp\.t3\.codes\b/g, replacement: "app.up.computer" },
  // The home folder on Windows.
  { pattern: /(?<=\$HOME|%USERPROFILE%)\\\.t3(?![\w-])/g, replacement: "\\.upcomputer" },
  { pattern: /`t3(?=[ `])/g, replacement: "`up" },
  { pattern: /\$\(t3 /g, replacement: "$(up " },
  { pattern: /\bnpx t3(?= )/g, replacement: "up" },
  { pattern: /\*\*t3 command\*\*/g, replacement: "**up command**" },
  // Commands at the start of a line, in code blocks.
  { pattern: /^(\s*(?:sudo )?)t3(?=\s|$)/g, replacement: "$1up" },
];

const isDocFile = (path: string): boolean => path.endsWith(".md");

/** Drawings in the user docs, whose text gets the phrase rules. */
const DOC_DRAWING = /^docs\/user\/.+\.svg$/;

// Test data and installed packages, which the copy pass leaves alone.
const COPY_EXCLUDED = [/\/fixtures\//, /\/node_modules\//] as const;

export function isCopyFile(path: string): boolean {
  if (TRANSLATION_FILE.test(path) || NATIVE_COPY_FILE.test(path) || DOC_DRAWING.test(path)) {
    return true;
  }
  return (
    COPY_ROOTS.some((root) => path === root || path.startsWith(root)) &&
    COPY_EXTENSIONS.test(path) &&
    !COPY_EXCLUDED.some((pattern) => pattern.test(path))
  );
}

const coversPath = (exception: BrandingException, path: string): boolean =>
  exception.path.endsWith("/") ? path.startsWith(exception.path) : path === exception.path;

/** The exception that lets this line keep its T3 text, if any. */
export function findBrandingException(path: string, line: string): BrandingException | undefined {
  return BRANDING_EXCEPTIONS.find(
    (exception) => coversPath(exception, path) && (exception.line?.test(line) ?? true),
  );
}

/** Tracked files the strict scan reads: true for the exception's own path or folder. */
export function exceptionCoversAnyOf(
  exception: BrandingException,
  paths: ReadonlyArray<string>,
): boolean {
  return paths.some((path) => coversPath(exception, path));
}

/**
 * Upstream's names, domains, repository and ids. check-branding looks for them
 * in every tracked text file, not only the copy pass's folders. `$HOME/.t3` in
 * shell code is the device tools folder on a remote host, so only the `~/.t3` that
 * docs and copy show users counts (and `~/.codex-t3` style shadow homes).
 */
export const T3_MARKER =
  /\bT3 (?:Code|Connect|Chat|Tools)\b|(?<![\w-])t3\.(?:codes|chat|gg|sh|tools)\b|\bpingdotgg\/t3code\b|\bT3CodeDev\b|\bcom\.t3tools\b|~\/\.(?:[\w-]*-)?t3(?![\w-])|\bT3's\b|\bT3 (?:shows|wakes)\b/;

/**
 * "T3" alone as JSX text or a whole string in the clients and their shared data:
 * a tag, label or sample monogram the user sees.
 */
const BARE_T3_FILE = /^(apps\/(web|mobile)\/src\/.+\.tsx?|packages\/client-runtime\/src\/.+\.ts)$/;
const BARE_T3 = />\s*T3\s*<|(["'`])T3\1/;

/** "T3" as a word anywhere in the clients' English catalogs ("Searched T3 tools"): all of it is UI copy. */
const ENGLISH_CATALOG = /^apps\/(web|mobile|desktop)\/src\/i18n\/translations\/en\.json$/;
const T3_IN_COPY = /(?<![A-Za-z0-9])T3(?![A-Za-z0-9_])|\bT3CODE_HOME\b/;

/** Upstream's command, package and app name in the web and phone copy; `t3.json` is a file. */
const CLIENT_ENGLISH_CATALOG = /^apps\/(web|mobile)\/src\/i18n\/translations\/en\.json$/;
const LOWERCASE_T3_IN_COPY = /(?<![\w./-])t3(?:code)?(?![\w-]|\.\w)/;

/** `T3CODE_HOME` next to a word in the server's code, so in a message; ours is `UPCOMPUTER_HOME`. */
const SERVER_SOURCE = /^apps\/server\/src\/.+\.[cm]?[jt]sx?$/;
/** A quoted name counts too when a word follows, unless the word is code (`"T3CODE_HOME" in env`). */
const HOME_VARIABLE_IN_PROSE =
  /(?<=[A-Za-z,] |\()T3CODE_HOME\b|\bT3CODE_HOME(?=(?:\\?`|\\["'])? [a-z(]|["'] (?!(?:in|as|satisfies)\b)[a-z(])/;

/**
 * Upstream's app URL schemes in user docs and copy. Ours are `upcomputer://` and
 * `upcomputer-dev://` (upcomputerIdentity.ts); code elsewhere may still name upstream's.
 */
const UPSTREAM_SCHEME = /(?<![\w-])t3code(?:-dev|-preview)?:\/\//;

/**
 * Upstream's GitHub org in the apps' and packages' source, also apart from its repo name
 * (`feed.owner === "pingdotgg"`), where `pingdotgg/t3code` alone would miss it.
 */
const SHIPPED_SOURCE = /^(apps|packages)\/[\w-]+\/src\/.+\.[cm]?[jt]sx?$/;
const UPSTREAM_ORG = /\bpingdotgg\b/;

/** Upstream's npm package as a command: on a user's machine it runs T3 Code, not Up.computer. */
const UPSTREAM_NPX = /\b(?:npx|bunx|dlx)(?: -y| --yes)? t3\b/;

/** The same package behind a variable (`${runner} t3@${version}`), and T3's own GitHub app. */
const UPSTREAM_PACKAGE = /\bt3@(?=\$\{)|\bt3-code-for-github\b/;

/** Upstream's app artwork, imported by the web client. */
const WEB_SOURCE = /^apps\/web\/src\//;
const UPSTREAM_ARTWORK = /\bt3-black-[\w.-]+/;

/**
 * "T3" as a word in the server's, desktop shell's and packages' code, where errors, notices and
 * agent text say it. Lines are read whole, since a template literal can span many; names such as
 * `T3CODE_HOME` do not count, and an escape before it (`\nT3 threads`) does not hide it.
 */
const WORD_T3_FILE = /^(apps\/(server|desktop)|packages\/[\w-]+)\/src\/.+\.[cm]?[jt]sx?$/;
const WORD_T3 = /(?:(?<![A-Za-z0-9_])|(?<=\\[nrt]))T3(?![A-Za-z0-9_])/;
const TRAILING_COMMENT = /\s\/\/\s.*$/;

/** Upstream's names in the apps' and packages' source, split by a tag: `<strong>T3</strong> Code`. */
const SOURCE_FOLDER = /^(apps|packages)\/[\w-]+\/src\//;
const HTML_TAG = /<\/?[A-Za-z][^<>]*>/g;

/** The first T3 marker on this line, if any. */
export function findT3Marker(path: string, line: string): string | undefined {
  return (
    T3_MARKER.exec(line)?.[0] ??
    (SOURCE_FOLDER.test(path) ? T3_MARKER.exec(line.replace(HTML_TAG, ""))?.[0] : undefined) ??
    (SHIPPED_SOURCE.test(path)
      ? (UPSTREAM_ORG.exec(line)?.[0] ??
        UPSTREAM_NPX.exec(line)?.[0] ??
        UPSTREAM_PACKAGE.exec(line)?.[0])
      : undefined) ??
    (WEB_SOURCE.test(path) ? UPSTREAM_ARTWORK.exec(line)?.[0] : undefined) ??
    (SERVER_SOURCE.test(path)
      ? HOME_VARIABLE_IN_PROSE.exec(line.replace(TRAILING_COMMENT, ""))?.[0]
      : undefined) ??
    (WORD_T3_FILE.test(path) ? WORD_T3.exec(line.replace(TRAILING_COMMENT, ""))?.[0] : undefined) ??
    (BARE_T3_FILE.test(path) ? BARE_T3.exec(line)?.[0] : undefined) ??
    (ENGLISH_CATALOG.test(path) ? T3_IN_COPY.exec(line)?.[0] : undefined) ??
    (CLIENT_ENGLISH_CATALOG.test(path) ? LOWERCASE_T3_IN_COPY.exec(line)?.[0] : undefined) ??
    (isCopyFile(path) ? UPSTREAM_SCHEME.exec(line)?.[0] : undefined)
  );
}

/** Whether a file's text can hold a marker at all, to skip most files quickly. */
export function mayHoldT3Marker(path: string, text: string): boolean {
  return (
    T3_MARKER.test(text) ||
    (SOURCE_FOLDER.test(path) && WORD_T3.test(text)) ||
    (SHIPPED_SOURCE.test(path) &&
      (UPSTREAM_ORG.test(text) || UPSTREAM_NPX.test(text) || UPSTREAM_PACKAGE.test(text))) ||
    (WEB_SOURCE.test(path) && UPSTREAM_ARTWORK.test(text)) ||
    (SERVER_SOURCE.test(path) && HOME_VARIABLE_IN_PROSE.test(text))
  );
}

/** Vendored code, installed packages, lockfiles and generated output. */
const NOT_SCANNED = [
  /^\.repos\//,
  /(^|\/)node_modules\//,
  /(^|\/)(pnpm-lock\.yaml|package-lock\.json|yarn\.lock|bun\.lockb?|[\w.-]+\.lock)$/,
  /(^|\/)_generated\//,
  /\.gen\.[cm]?[jt]sx?$/,
] as const;

const BINARY_EXTENSION =
  /\.(png|jpe?g|gif|webp|avif|ico|icns|bmp|tiff?|heic|mp4|mov|webm|mp3|m4a|wav|ogg|woff2?|ttf|otf|eot|zip|gz|tgz|xz|bz2|7z|pdf|wasm|node|dylib|so|dll|exe|jar|keystore|car|riv|lottie)$/i;

export function isScannedFile(path: string): boolean {
  return !NOT_SCANNED.some((pattern) => pattern.test(path)) && !BINARY_EXTENSION.test(path);
}

/**
 * Tests are not scanned: nothing ships from them, and a test that pins T3 copy
 * mirrors a source line that is scanned. Copy-pass folders still run the copy
 * rules over their tests, so `apply-branding` keeps them in step with the source.
 */
const TEST_FILE =
  /\.(test|spec|e2e|integration|browser|story|testkit)\.[cm]?[jt]sx?$|_tests?\.rs$|(^|\/)(__tests__|__snapshots__|__mocks__|fixtures|testkit|test|tests|stories)\//;

export const isTestFile = (path: string): boolean => TEST_FILE.test(path);

const C_COMMENT = /^\s*(\/\/|\/\*|\*)/;
const HASH_COMMENT = /^\s*#(?!!)/;
const MARKUP_COMMENT = /^\s*<!--/;
const C_LIKE =
  /\.([cm]?[jt]sx?|swift|kt|kts|java|c|h|cc|cpp|m|mm|rs|go|css|scss|qml|gradle|jsonc)$/;
const HASH_LIKE =
  /(\.(sh|bash|zsh|ya?ml|toml|py|rb|ps1|nsh|nsi|env\w*|conf|cfg)|\/PKGBUILD|Dockerfile|\.gitignore)$/;
const MARKUP_LIKE = /\.(html?|xml|svg|plist|vue|astro|mdx?)$/;

/**
 * Comment-only lines in code, which describe upstream code and stay as upstream
 * wrote them; that also keeps them out of merge conflicts. In a patch, the comment is the patched line after its +/- marker.
 */
export function isCommentLine(path: string, line: string): boolean {
  if (path.endsWith(".patch") || path.endsWith(".diff")) {
    const patched = line.slice(1);
    return C_COMMENT.test(patched) || HASH_COMMENT.test(patched);
  }
  if (C_LIKE.test(path)) return C_COMMENT.test(line);
  if (HASH_LIKE.test(path)) return HASH_COMMENT.test(line);
  if (MARKUP_LIKE.test(path)) return MARKUP_COMMENT.test(line);
  return false;
}

export function isLocaleCatalog(path: string): boolean {
  return TRANSLATION_FILE.test(path) && !path.endsWith("/en.json");
}

// T3 as a word in any script ("T3-Team", "équipe T3", "T3 팀"), not inside T3CODE_HOME.
const T3_WORD = /(?<![A-Za-z0-9])t3(?![A-Za-z0-9])/gi;
// T3 Chat is another product, linked by name in every language ("T3-Chat-Konto").
const T3_CHAT = /(?<![A-Za-z0-9])t3[ -]?chat\b/gi;

// Counted, so "T3 home" next to a kept `npx t3` command still shows up.
const countT3 = (message: unknown): number =>
  JSON.stringify(message ?? "")
    .replace(T3_CHAT, "")
    .split(T3_WORD).length - 1;

/**
 * Keys of a translated catalog that say T3 more often than their English source. The phrase
 * rules only match English, so locale compounds need this check and a fix by hand.
 */
export function findLocaleT3Leftovers(
  catalog: Readonly<Record<string, unknown>>,
  english: Readonly<Record<string, unknown>>,
): ReadonlyArray<string> {
  return Object.entries(catalog)
    .filter(([key, message]) => countT3(message) > countT3(english[key]))
    .map(([key]) => key);
}

export function rebrandLine(line: string, path = ""): string {
  return findBrandingException(path, line) ? line : applyCopyRules(line, path);
}

/** Every copy rule needs one of these in the line; testing for them first halves the scan. */
const COPY_RULE_WORD = /t3|up\.?computer/i;

/** The copy rules alone, before exceptions. */
export function applyCopyRules(line: string, path = ""): string {
  if (!COPY_RULE_WORD.test(line)) return line;
  if (isDocFile(path)) {
    return [...DOC_RULES, ...COPY_RULES].reduce(
      (text, rule) => text.replace(rule.pattern, rule.replacement),
      line,
    );
  }
  if (C_COMMENT.test(line)) return line;
  return [
    ...(isLocaleCatalog(path)
      ? COPY_RULES.filter((rule) => rule !== ENGLISH_ARTICLE_RULE)
      : COPY_RULES),
    ...(isCliProseFile(path) ? [CLI_PROSE_RULE] : []),
    ...(isCliFile(path) ? [CLI_PRODUCT_RULE, CLI_ENV_ALIAS_RULE] : []),
    ...(isMobileFile(path) ? [MOBILE_PRODUCT_RULE, MOBILE_APP_ARGUMENT_RULE] : []),
    ...(isWebFile(path) ? [WEB_CLI_COMMAND_RULE] : []),
    ...(isRelayCopyFile(path) ? [RELAY_EMAIL_RULE, RELAY_DOMAIN_RULE] : []),
  ].reduce((text, rule) => text.replace(rule.pattern, rule.replacement), line);
}

export function rebrandText(text: string, path = ""): string {
  return text
    .split("\n")
    .map((line) => rebrandLine(line, path))
    .join("\n");
}

export function listTrackedFiles(repoRoot: string): ReadonlyArray<string> {
  return NodeChildProcess.execFileSync("git", ["ls-files", "-z"], {
    cwd: repoRoot,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  })
    .split("\0")
    .filter((path) => path.length > 0);
}

/**
 * Every place that sets the Up.computer identity, with the text that must be
 * there and the upstream text that must not come back. docs/branding.md
 * explains each entry; `scripts/check-branding.ts` enforces them.
 */
export interface BrandingRegistryEntry {
  readonly path: string;
  readonly requires?: ReadonlyArray<string>;
  readonly forbids?: ReadonlyArray<string>;
}

export const BRANDING_REGISTRY: ReadonlyArray<BrandingRegistryEntry> = [
  // Identity values, all from V1.
  {
    path: "packages/shared/src/upcomputerIdentity.ts",
    requires: [
      'UPCOMPUTER_PRODUCT_NAME = "Up.computer"',
      'UPCOMPUTER_APP_ID = "computer.up.upcomputer"',
      'UPCOMPUTER_DESKTOP_PRODUCT_NAME = "Up.computer (Alpha)"',
      'UPCOMPUTER_NIGHTLY_DESKTOP_PRODUCT_NAME = "Up.computer (Nightly)"',
      'UPCOMPUTER_USER_DATA_DIR_NAME = "Up.computer"',
      'UPCOMPUTER_DEVELOPMENT_USER_DATA_DIR_NAME = "Up.computer (Dev)"',
      'UPCOMPUTER_PROTOCOL_SCHEME = "upcomputer"',
      'UPCOMPUTER_DEVELOPMENT_PROTOCOL_SCHEME = "upcomputer-dev"',
      'UPCOMPUTER_EXECUTABLE_NAME = "upcomputer"',
      'UPCOMPUTER_HOME_DIRECTORY_NAME = ".upcomputer"',
      'UPCOMPUTER_UPDATE_REPOSITORY = "krl-gr/upcomputer"',
      'UPCOMPUTER_SITE_URL = "https://up.computer"',
      'UPCOMPUTER_LOCAL_TEST_APP_NAME = "UpComputer Local Test"',
      'UPCOMPUTER_LOCAL_TEST_APP_ID = "computer.up.upcomputer.localtest"',
      'UPCOMPUTER_LOCAL_TEST_HOME_DIRECTORY_NAME = ".upcomputer-local-test"',
      'UPCOMPUTER_DEMO_APP_ID = "computer.up.upcomputer.demo"',
      'UPCOMPUTER_DEMO_HOME_DIRECTORY_NAME = ".upcomputer-demo"',
    ],
  },
  { path: "apps/desktop/package.json", requires: ['"productName": "Up.computer (Alpha)"'] },
  {
    path: "apps/desktop/src/app/DesktopEnvironment.ts",
    requires: ["APP_BASE_NAME = UPCOMPUTER_PRODUCT_NAME", "UPCOMPUTER_APP_ID"],
    // Up.computer stays Alpha (upstream moved to Beta in 81493efb71).
    forbids: ['"com.t3tools.t3code', '"T3 Code"', '"Nightly" : "Beta"'],
  },
  {
    path: "apps/desktop/src/app/DesktopEarlyElectronStartup.ts",
    requires: ["UPCOMPUTER_APP_ID"],
    forbids: ["com.t3tools.T3Code", '"t3code"'],
  },
  {
    path: "apps/desktop/src/app/DesktopStatePaths.ts",
    requires: ["UPCOMPUTER_HOME_DIRECTORY_NAME"],
    forbids: ['".t3"'],
  },
  {
    path: "apps/desktop/src/app/DesktopUserData.ts",
    requires: ["UPCOMPUTER_USER_DATA_DIR_NAME", "UPCOMPUTER_DEVELOPMENT_USER_DATA_DIR_NAME"],
    forbids: ['"t3code-v2"', '"t3code-dev"', '"T3 Code (Alpha)"'],
  },
  {
    path: "apps/desktop/src/app/UpcomputerStartupEnvironment.ts",
    requires: ["applyUpcomputerEnvAliases(env)", "resolveUpcomputerLocalBuildIdentity"],
  },
  {
    path: "apps/desktop/src/main.ts",
    requires: ['import "./app/UpcomputerStartupEnvironmentEffect.ts";'],
  },
  {
    path: "apps/desktop/src/electron/ElectronProtocol.ts",
    requires: ["UPCOMPUTER_PROTOCOL_SCHEME", "UPCOMPUTER_DEVELOPMENT_PROTOCOL_SCHEME"],
    forbids: ['"t3code"', '"t3code-dev"'],
  },
  {
    path: "apps/desktop/src/app/DesktopAssets.ts",
    requires: ['"upcomputer-windows.ico"', '"upcomputer-blueprint-windows.ico"'],
    forbids: ['"t3-black-windows.ico"'],
  },
  {
    path: "apps/desktop/scripts/electron-launcher.mjs",
    requires: ['"computer.up.upcomputer"', '["upcomputer"]', '"Up.computer (Alpha)"'],
    forbids: ["com.t3tools", '["t3code"]', '"black-macos-1024.png"'],
  },
  {
    path: "scripts/build-desktop-artifact.ts",
    requires: [
      "DESKTOP_APP_ID = UPCOMPUTER_APP_ID",
      "resolveDesktopAppId(version)",
      '"Up.computer-${version}-${arch}.${ext}"',
      "name: UPCOMPUTER_EXECUTABLE_NAME",
      "executableName: UPCOMPUTER_EXECUTABLE_NAME",
      "protocols: resolveDesktopProtocols(version)",
      "hasMacPasskeySigningConfiguration(releaseEnv)",
      "applyUpcomputerEnvAliases(process.env)",
      "apps/desktop/resources/linux/${UPCOMPUTER_APP_ID}.metainfo.xml",
      "=/usr/share/metainfo/${UPCOMPUTER_APP_ID}.metainfo.xml",
    ],
    forbids: [
      '"com.t3tools.t3code"',
      '"T3-Code-',
      'schemes: ["t3code"',
      '"T3 Tools"',
      "com.t3tools.t3code.metainfo.xml",
    ],
  },
  {
    path: "apps/desktop/resources/linux/computer.up.upcomputer.metainfo.xml",
    requires: [
      "<id>computer.up.upcomputer</id>",
      "<name>Up.computer</name>",
      '<launchable type="desktop-id">upcomputer.desktop</launchable>',
      "https://up.computer",
      "https://github.com/krl-gr/upcomputer",
    ],
    forbids: ["T3 Code", "T3 Tools", "t3.codes", "pingdotgg", "t3code"],
  },
  {
    path: "scripts/lib/brand-assets.ts",
    requires: ["assets/prod/upcomputer-macos-1024.png", "assets/dev/upcomputer-blueprint-"],
    forbids: ['"assets/prod/black-', '"assets/prod/t3-black-', '"assets/nightly/nightly-'],
  },
  {
    path: "scripts/resolve-nightly-release.ts",
    requires: ["${UPCOMPUTER_PRODUCT_NAME} ${CHANNEL_RELEASE_LABELS[channel]}"],
    forbids: ["`T3 Code ${"],
  },
  {
    path: "scripts/resolve-previous-release-tag.ts",
    requires: ["(core-)?v", 'namespace: corePrefix ? "core" : "official"'],
  },
  { path: "scripts/dev-runner.ts", requires: ["UPCOMPUTER_HOME_DIRECTORY_NAME"] },
  // Schemes, home, hosted URL and branch names shared by server and clients.
  {
    path: "apps/server/src/httpCors.ts",
    requires: ["UPCOMPUTER_PROTOCOL_SCHEME", "UPCOMPUTER_DEVELOPMENT_PROTOCOL_SCHEME"],
    forbids: ['"t3code://app"', '"t3code-dev://app"'],
  },
  {
    path: "apps/server/src/os-jank.ts",
    requires: ["UPCOMPUTER_HOME_DIRECTORY_NAME"],
    forbids: ['homedir(), ".t3")'],
  },
  {
    path: "packages/shared/src/devHome.ts",
    requires: ["UPCOMPUTER_HOME_DIRECTORY_NAME"],
    forbids: ['worktreePath, ".t3")'],
  },
  {
    path: "packages/shared/src/codexAuthHandoff.ts",
    requires: ["UPCOMPUTER_PROTOCOL_SCHEME"],
    forbids: ['"t3code:"', '"t3code-dev"'],
  },
  {
    path: "packages/shared/src/providerAuthReturnUrl.ts",
    requires: ["UPCOMPUTER_PROTOCOL_SCHEME"],
    forbids: ['"t3code:"', '"https://app.t3.codes"'],
  },
  {
    path: "packages/shared/src/connectAuth.ts",
    requires: ["DEFAULT_HOSTED_APP_URL = UPCOMPUTER_SITE_URL"],
  },
  {
    path: "packages/shared/src/cliRelease.ts",
    requires: [
      "CLI_RELEASE_REPOSITORY = UPCOMPUTER_UPDATE_REPOSITORY",
      '=== "stable" ? "core-v" : "v"',
    ],
  },
  {
    path: "scripts/install.sh",
    requires: [
      'repo="krl-gr/upcomputer"',
      "${UPCOMPUTER_HOME:-${T3CODE_HOME:-$HOME/.upcomputer}}",
      'tag="core-v${version}"',
    ],
    forbids: ["t3.codes", "pingdotgg"],
  },
  {
    path: "packages/ssh/src/tunnel.ts",
    requires: ["$HOME/.upcomputer/", "cliReleaseTag("],
    forbids: ["$HOME/.t3"],
  },
  { path: "packages/shared/src/git.ts", requires: ['WORKTREE_BRANCH_PREFIX = "upcomputer"'] },
  {
    path: "packages/contracts/src/settings.ts",
    requires: [
      'branchNamePrefix: TrimmedString.pipe(Schema.withDecodingDefault(Effect.succeed("upcomputer")))',
    ],
  },
  {
    path: "apps/server/src/telemetry/AnalyticsService.ts",
    requires: ["Config.withDefault(UPCOMPUTER_POSTHOG_PROJECT_KEY)"],
  },
  // UPCOMPUTER_* environment aliases at the entry points.
  { path: "apps/server/src/bin.ts", requires: ["applyUpcomputerEnvAliases(process.env)"] },
  // The CLI's own name, which help and usage lines print; the desktop app installs it as `up`.
  {
    path: "apps/server/src/binCli.ts",
    requires: [
      "applyUpcomputerEnvAliases(process.env)",
      'Command.make("up", { ...sharedServerCommandFlags })',
    ],
    forbids: ['Command.make("t3", {', 'commandPath: ["t3"'],
  },
  {
    path: "apps/server/src/cli/invocation.ts",
    requires: ['resolveCommandPath("up")'],
    forbids: ['resolveCommandPath("t3")'],
  },
  {
    path: "apps/server/src/cli/up.ts",
    requires: ['Command.make("remote", {', 'command("remote")'],
    forbids: ['Command.make("up", {', 'command("up")'],
  },
  { path: "scripts/lib/public-config.ts", requires: ["applyUpcomputerEnvAliases("] },
  // Links that send users to a repository: stars, issues and help must reach ours.
  {
    path: "packages/client-runtime/src/githubStarPrompt.ts",
    requires: ["GITHUB_STAR_PROMPT_REPOSITORY = UPCOMPUTER_UPDATE_REPOSITORY"],
    forbids: ["pingdotgg/t3code"],
  },
  {
    path: "apps/web/src/lib/bootError.ts",
    requires: [
      "https://github.com/krl-gr/upcomputer/issues/new",
      'DOWNLOAD_URL = "https://up.computer/download/"',
      'FALLBACK_TRIAGE_COMMAND = "up triage"',
    ],
    forbids: ["pingdotgg/t3code", "t3.codes", "npx t3"],
  },
  {
    path: "apps/web/src/hooks/useStartTriage.ts",
    requires: ['TRIAGE_CLI_COMMAND = "up triage"'],
  },
  {
    path: "docs/user/t3-connect-troubleshooting.md",
    requires: ["https://github.com/krl-gr/upcomputer/issues"],
    forbids: ["pingdotgg/t3code"],
  },
  { path: "apps/server/src/policy/policyTemplates.ts", forbids: ["app.t3.codes"] },
  // Triage clones, searches and files issues in our repository at our release tags.
  {
    path: "apps/server/src/triage/TriageService.ts",
    requires: ['"https://github.com/krl-gr/upcomputer"', "`core-v${version}`"],
    forbids: ["app.t3.codes", "pingdotgg/t3code"],
  },
  ...["apps/server/src/triage/triagePrompt.ts", ".github/triage/PLAYBOOK.md"].map((path) => ({
    path,
    requires: [
      "https://raw.githubusercontent.com/krl-gr/upcomputer/main/.github/triage/PLAYBOOK.md",
      "core-v",
      "repos/krl-gr/upcomputer --jq .node_id",
      "https://github.com/krl-gr/upcomputer/issues/new?template=via-triage.yml",
    ],
    forbids: ["pingdotgg/t3code", "app.t3.codes", "npx t3"],
  })),
  {
    path: ".github/ISSUE_TEMPLATE/via-triage.yml",
    requires: ["up triage"],
    forbids: ["t3 triage"],
  },
  {
    path: "apps/server/src/cloud/servicePreflight.ts",
    requires: ["update the Up.computer desktop app", "up service install"],
    forbids: ["t3.codes/install.sh", "~/.local/bin/t3"],
  },
  {
    path: "packages/contracts/src/environmentHttp.ts",
    requires: [
      "https://github.com/krl-gr/upcomputer/blob/main/docs/user/t3-connect-troubleshooting.md",
    ],
    forbids: ["github.com/pingdotgg/t3code"],
  },
  // Web shell.
  {
    path: "apps/web/src/branding.ts",
    requires: ["UPCOMPUTER_PRODUCT_NAME"],
    forbids: ['"Dev" : "Beta"'],
  },
  { path: "apps/web/index.html", requires: ["<title>Up.computer (Alpha)</title>"] },
  { path: "apps/web/public/manifest.webmanifest", requires: ['"name": "Up.computer"'] },
  {
    path: "apps/web/src/components/T3Wordmark.tsx",
    requires: ['href="/apple-touch-icon.png"'],
  },
  { path: "apps/web/src/components/sidebar/SidebarChrome.tsx", requires: ["{APP_BASE_NAME}"] },
  {
    path: "apps/web/src/components/onboarding/WelcomePage.tsx",
    requires: ["Use Up.computer on your phone"],
  },
  // The phone app links: our download page and TestFlight, not upstream's store listings.
  {
    path: "apps/web/src/branding.ts",
    requires: ["MOBILE_APP_URL = `${UPCOMPUTER_SITE_URL}/download/`"],
  },
  {
    path: "apps/web/src/components/settings/MobileAppSettingsRow.tsx",
    requires: ["url: UPCOMPUTER_IOS_TESTFLIGHT_URL", "url: MOBILE_APP_URL"],
    forbids: ["apps.apple.com/us/app/t3-code", "id6787819824"],
  },
  // An extracted AppImage gets the manual update path only from our own release feed.
  {
    path: "apps/desktop/src/updates/DesktopUpdates.ts",
    requires: ["`${feed.owner}/${feed.repo}` === UPCOMPUTER_UPDATE_REPOSITORY"],
  },
  { path: "apps/docs/blume.config.ts", forbids: ["t3.codes"] },
  // The theme stored as `t3-chat` is shown as Berry; the id stays so saved choices survive.
  {
    path: "packages/shared/src/themePalettes.ts",
    requires: ['id: "t3-chat",\n  label: "Berry",'],
    forbids: ['label: "T3 Chat"'],
  },
  {
    path: "apps/mobile/src/features/settings/appearance/sections/ThemeAppearanceSection.tsx",
    requires: ['"t3-chat": msg({ context: "color theme name" })`Berry`'],
  },
  {
    path: "apps/web/src/components/desktopUpdate.logic.ts",
    requires: ["UPCOMPUTER_UPDATE_REPOSITORY", '"core-v"'],
    forbids: ["pingdotgg/t3code"],
  },
  // Packaging artwork and copy outside the codemod's scope.
  { path: "apps/desktop/resources/dmg/dmg-background-latest.svg", forbids: ["T3 Code"] },
  { path: "apps/desktop/resources/dmg/dmg-background-nightly.svg", forbids: ["T3 Code"] },
  { path: ".gitignore", requires: [".upcomputer"] },
  { path: ".env.example", forbids: ["relay.t3.codes", "T3CODE_CLERK_PUBLISHABLE_KEY=pk_"] },
  { path: "apps/web/vercel.ts", requires: ['"app.up.computer"'], forbids: ["t3.codes"] },
  {
    path: "apps/web/vite.config.ts",
    requires: ["appleAppSiteAssociationPlugin(repoEnv.T3CODE_IOS_TEAM_ID)"],
  },
  // Prompt links open the Up.computer desktop app and the hosted app at app.up.computer.
  {
    path: "packages/shared/src/promptLinks.ts",
    requires: ["UPCOMPUTER_PROTOCOL_SCHEME", "UPCOMPUTER_HOSTED_APP_URL"],
    forbids: ["/^t3code", 'scheme = "t3code"', "DEFAULT_HOSTED_APP_URL"],
  },
  {
    path: "apps/web/src/components/promptLinks/HostedPromptLinkLanding.tsx",
    forbids: ["t3.codes"],
  },
  // The mobile app: identity in its own config layer, artwork and the thread-link host.
  {
    path: "apps/mobile/app.config.ts",
    requires: ["export default applyUpcomputerAppConfig(config, APP_VARIANT, repoEnv);"],
  },
  {
    path: "apps/mobile/src/App.tsx",
    requires: ["UPCOMPUTER_HOSTED_APP_URL"],
  },
  {
    path: "apps/mobile/src/features/agent-awareness/capabilities.ts",
    requires: ["agentAwarenessPushEnabled !== false"],
  },
  { path: "apps/mobile/src/components/T3Wordmark.tsx", forbids: ["M33.4509"] },
  // The Welcome animation's mark layer is our disc; upstream's layer is the 3D "T3".
  {
    path: "apps/mobile/src/components/ui/WelcomeIntro.tsx",
    requires: ['mark: require("../../../assets/upcomputer/welcome-mark.png")'],
    forbids: ["welcome-motion/mark.png", "welcome-motion/light/mark.png"],
  },
  {
    path: "apps/mobile/modules/t3-agent-notifications/android/src/main/res/drawable/agent_activity_mark.xml",
    forbids: ["M33.4509"],
  },
  { path: "apps/mobile/src/components/brandAssets.ts", forbids: ["black-ios-1024", "nightly-ios"] },
  {
    path: "apps/mobile/src/components/CompactBrandTitle.tsx",
    requires: ['const WORDMARK_SUFFIX = "Up.computer";'],
  },
  { path: "apps/mobile/plugins/withWidgetLogoAsset.cjs", requires: ['"UpcomputerMark.svg"'] },
  {
    path: "apps/mobile/src/features/settings/lib/legal-document-url.ts",
    forbids: ['"https://t3.codes"'],
  },
  {
    path: "apps/mobile/modules/t3-composer-editor/ios/T3ComposerEditorModule.swift",
    forbids: ["app.t3.codes"],
  },
  {
    path: "apps/mobile/modules/t3-composer-editor/android/src/main/java/expo/modules/t3composereditor/T3ComposerEditorModule.kt",
    forbids: ["app.t3.codes"],
  },
  // Release and Connect workflows.
  {
    path: ".github/workflows/release.yml",
    requires: [
      'echo "tag=core-v$version"',
      "--filter=@t3tools/scripts...",
      "node scripts/build-cli-archive.ts",
    ],
    forbids: ["blacksmith-", "app.t3.codes"],
  },
  {
    path: ".github/workflows/deploy-relay.yml",
    requires: ["vars.RELAY_DOMAIN != ''", "name: Deploy UpComputer Connect relay"],
    forbids: ["runs-on: blacksmith-"],
  },
];

/** SHA-256 of V1's Up.computer PostHog project key, so a merge cannot swap it silently. */
export const UPCOMPUTER_POSTHOG_PROJECT_KEY_SHA256 =
  "ce0556183b3576c308c7bbfb98609c2490a01cdd7ec27053bf2771ac6330a4ae";

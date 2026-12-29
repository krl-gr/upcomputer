import {
  T3_CODE_DARK_THEME_COLORS,
  T3_CODE_LIGHT_THEME_COLORS,
} from "@t3tools/shared/themePalettes";
import { HTML_RENDER_MEASURE_FONTS, htmlRenderTheme } from "@t3tools/shared/htmlRender";
import { artifactDocument } from "@t3tools/tasks-contracts/artifactDocument";
import {
  TaskError,
  type ArtifactFile,
  type ArtifactThumbnailInput,
} from "@t3tools/tasks-contracts/v1";
import * as Context from "effect/Context";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";
import * as Semaphore from "effect/Semaphore";

import { HtmlRender, PreviewBrowser } from "../../../../apps/server/src/extensionApi.ts";
import { ArtifactService } from "./ArtifactService.ts";

/** The top of the page as a phone-sized sheet, drawn at twice its size for sharp screens. */
const CAPTURE = { width: 480, height: 640, scale: 2 };
/** Raise this when the same page would now look different, so kept pictures are made again. */
const REVISION = 2;

/**
 * Pictures of artifact versions, so a list never runs their pages. One is made when it is first
 * asked for and kept beside the artifact; versions do not change, so only `REVISION` makes it stale.
 */
export class ArtifactThumbnails extends Context.Service<
  ArtifactThumbnails,
  {
    /** Null while this server cannot make one: Markdown, no browser yet, or a page that fails. */
    readonly get: (input: ArtifactThumbnailInput) => Effect.Effect<ArtifactFile | null, TaskError>;
  }
>()("@t3tools/tasks-server/artifacts/ArtifactThumbnails") {}

const isTaskError = Schema.is(TaskError);

export const make = Effect.gen(function* () {
  const artifacts = yield* ArtifactService;
  const htmlRender = yield* HtmlRender.HtmlRender;
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const random = yield* SecureRandom.SecureRandom;
  const captures = yield* Semaphore.make(2);
  /** Pages the browser failed on; asking again before a restart would only fail again. */
  const failed = new Set<string>();

  const png = (bytes: Uint8Array): ArtifactFile => ({
    mediaType: "image/png",
    base64: Buffer.from(bytes).toString("base64"),
  });

  const capture = Effect.fn("ArtifactThumbnails.capture")(function* (
    input: ArtifactThumbnailInput,
    target: string,
  ) {
    // Another list may have asked for the same one while this waited.
    if (yield* fileSystem.exists(target)) return png(yield* fileSystem.readFile(target));
    const version = yield* artifacts.version(input.id, input.version);
    // The browser takes no page this large, and its files would all be in memory to find that out.
    if (
      version.assets.reduce((total, { size }) => total + size, 0) * (4 / 3) >
      HtmlRender.MAX_PAGE_BYTES
    )
      return null;
    const files = yield* Effect.forEach(version.assets, ({ name }) =>
      artifacts
        .asset(input.id, input.version, name)
        .pipe(
          Effect.map((file) => [name, `data:${file.mediaType};base64,${file.base64}`] as const),
        ),
    );
    const shot = yield* htmlRender
      .preview({
        html: artifactDocument(
          {
            version: version.version,
            content: version.content,
            data: version.data,
            state: version.state,
            assets: Object.fromEntries(files),
            theme: htmlRenderTheme(
              input.theme === "light" ? T3_CODE_LIGHT_THEME_COLORS : T3_CODE_DARK_THEME_COLORS,
              input.theme,
              HTML_RENDER_MEASURE_FONTS,
            ),
          },
          { capture: CAPTURE },
        ),
        width: CAPTURE.width * CAPTURE.scale,
        appearance: input.theme,
        localImages: false,
      })
      .pipe(
        Effect.catch((error) => {
          // The browser may still be on its way; anything else is about this page or host.
          if (error._tag !== "PreviewBrowserInstallingError") failed.add(target);
          return Effect.logWarning("Could not make an artifact thumbnail", {
            artifactId: input.id,
            version: input.version,
            reason: error._tag,
          }).pipe(Effect.as(null));
        }),
      );
    if (shot === null) return null;
    const bytes = Buffer.from(shot.png, "base64");
    yield* fileSystem.makeDirectory(path.dirname(target), { recursive: true });
    const partial = `${target}.${yield* random.uuidV4()}`;
    yield* fileSystem.writeFile(partial, bytes);
    yield* fileSystem.rename(partial, target);
    return png(bytes);
  });

  return ArtifactThumbnails.of({
    get: Effect.fn("ArtifactThumbnails.get")(
      function* (input) {
        const artifact = yield* artifacts.get(input.id);
        if (artifact.kind === "markdown") return null;
        const target = path.join(
          artifacts.directory(artifact.id),
          "thumbnails",
          `v${input.version}-${input.theme}-r${REVISION}.png`,
        );
        if (yield* fileSystem.exists(target)) return png(yield* fileSystem.readFile(target));
        if (failed.has(target)) return null;
        return yield* captures.withPermits(1)(capture(input, target));
      },
      Effect.mapError((cause) =>
        isTaskError(cause)
          ? cause
          : new TaskError({ message: "Up.computer couldn't read this thumbnail.", cause }),
      ),
    ),
  });
});

export const layer = Layer.effect(ArtifactThumbnails, make).pipe(
  Layer.provide(HtmlRender.layer.pipe(Layer.provide(PreviewBrowser.layer))),
);

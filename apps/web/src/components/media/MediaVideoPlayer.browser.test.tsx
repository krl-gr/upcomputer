import { StrictMode } from "react";
import { describe, expect, it, vi } from "vite-plus/test";
import { cdp } from "vite-plus/test/browser";

import { act, render, stubGlobal, type Screen } from "../../../test/render";
import { MediaVideoPlayer } from "./MediaVideoPlayer";

// The observer never reports the video as visible, so it keeps preload="none" and never
// requests these fake URLs; the test fires the media events itself.
class HiddenIntersectionObserver {
  observe() {}
  disconnect() {}
}

function expectVideoSrc(screen: Screen, src: string) {
  return expect.element(screen.getByLabelText("clip")).toHaveAttribute("src", src);
}

async function loadMetadata(screen: Screen) {
  await act(() => {
    screen.getByLabelText("clip").element().dispatchEvent(new Event("loadedmetadata"));
  });
}

describe("MediaVideoPlayer", () => {
  it("cancels the metadata request when the player closes", async () => {
    const session = cdp();
    // Fetch.enable can reply before interception reaches the test frame, and on a busy runner
    // CDP events arrive later than waitFor's 1s, so hold the request open and await the events.
    const sent = Promise.withResolvers<string>();
    const canceled = new Map<string, PromiseWithResolvers<void>>();
    const cancellation = (requestId: string) => {
      const pending = canceled.get(requestId) ?? Promise.withResolvers<void>();
      canceled.set(requestId, pending);
      return pending;
    };
    const onSent = (event: { requestId: string; request: { url: string } }) => {
      if (event.request.url.includes("/__test-pending/video.mp4")) sent.resolve(event.requestId);
    };
    const onFailed = (event: { requestId: string; canceled?: boolean }) => {
      if (event.canceled) cancellation(event.requestId).resolve();
    };
    session.on("Network.requestWillBeSent", onSent);
    session.on("Network.loadingFailed", onFailed);
    await session.send("Network.enable");
    try {
      await using screen = await render(
        <StrictMode>
          <MediaVideoPlayer src="/__test-pending/video.mp4" label="clip" preload="metadata" />
        </StrictMode>,
      );
      const requestId = await sent.promise;
      await expectVideoSrc(screen, "/__test-pending/video.mp4");
      await screen.unmount();
      await cancellation(requestId).promise;
    } finally {
      session.off("Network.requestWillBeSent", onSent);
      session.off("Network.loadingFailed", onFailed);
      await session.send("Network.disable");
    }
  });

  it("keeps a loaded paused video when only its URL is re-signed", async () => {
    using _observer = stubGlobal("IntersectionObserver", HiddenIntersectionObserver);
    await using screen = await render(
      <MediaVideoPlayer src="/asset/first/clip.mp4" label="clip" revision="file-1" />,
    );
    await loadMetadata(screen);

    await screen.rerender(
      <MediaVideoPlayer src="/asset/renewed/clip.mp4" label="clip" revision="file-1" />,
    );
    await expectVideoSrc(screen, "/asset/first/clip.mp4");

    await screen.rerender(
      <MediaVideoPlayer src="/asset/changed/clip.mp4" label="clip" revision="file-2" />,
    );
    await expectVideoSrc(screen, "/asset/changed/clip.mp4");

    // A second re-sign while the changed file is still loading must not restart that load.
    await screen.rerender(
      <MediaVideoPlayer src="/asset/changed-renewed/clip.mp4" label="clip" revision="file-2" />,
    );
    await expectVideoSrc(screen, "/asset/changed/clip.mp4");
  });

  it("re-mints once when its signed URL fails, then reports the video unavailable", async () => {
    using _observer = stubGlobal("IntersectionObserver", HiddenIntersectionObserver);
    const onRetry = vi.fn(async () => {});
    await using screen = await render(
      <MediaVideoPlayer src="/asset/expired/clip.mp4" label="clip" onRetry={onRetry} />,
    );
    const fail = () =>
      act(() => {
        screen.getByLabelText("clip").element().dispatchEvent(new Event("error"));
      });

    await fail();
    await expect.poll(() => onRetry.mock.calls.length).toBe(1);
    await expect.element(screen.getByLabelText("clip")).toBeInTheDocument();

    await fail();
    await expect.element(screen.getByText("Video unavailable · clip")).toBeInTheDocument();
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("re-mints on its own only once, even when a later load gets as far as metadata", async () => {
    using _observer = stubGlobal("IntersectionObserver", HiddenIntersectionObserver);
    const onRetry = vi.fn(async () => {});
    await using screen = await render(
      <MediaVideoPlayer src="/asset/broken/clip.mp4" label="clip" onRetry={onRetry} />,
    );
    const dispatch = (type: string) =>
      act(() => {
        screen.getByLabelText("clip").element().dispatchEvent(new Event(type));
      });

    await loadMetadata(screen);
    await dispatch("error");
    await expect.poll(() => onRetry.mock.calls.length).toBe(1);
    await loadMetadata(screen);
    await dispatch("error");

    await expect.element(screen.getByText("Video unavailable · clip")).toBeInTheDocument();
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("cancels a re-mint still waiting when the player unmounts", async () => {
    using _observer = stubGlobal("IntersectionObserver", HiddenIntersectionObserver);
    let signal: AbortSignal | undefined;
    const onRetry = vi.fn((abort?: AbortSignal) => {
      signal = abort;
      return new Promise<void>(() => {});
    });
    {
      await using screen = await render(
        <MediaVideoPlayer src="/asset/expired/clip.mp4" label="clip" onRetry={onRetry} />,
      );
      await act(() => {
        screen.getByLabelText("clip").element().dispatchEvent(new Event("error"));
      });
      await expect.poll(() => onRetry.mock.calls.length).toBe(1);
    }
    expect(signal?.aborted).toBe(true);
  });
});

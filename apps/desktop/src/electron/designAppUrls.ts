// Design links open native desktop apps only for exact, vetted deep-link shapes.
const PAPER_SEGMENT_ID = /^[0-9A-Za-z]+(?:-[0-9A-Za-z]+)*$/;
const PAPER_DESIGN_PATHNAME = /^\/[0-9A-HJKMNP-TV-Z]{26}(?:\/[0-9A-Za-z]+(?:-[0-9A-Za-z]+)*){0,2}$/;
const PAPER_RAW_PATH = /^paper:\/\/file(\/[^?#]*)(?:[?#].*)?$/i;

const MAINFRAME_DESIGN_PATHNAME = /^\/([23456789abcdefghijkmnpqrstuvwxyz]{10})$/;
const MAINFRAME_NODE_ID = /^[0-9A-Za-z:_-]{1,128}$/;

const hasValidPaperDesignQuery = (searchParams: URLSearchParams) => {
  const [first, second] = searchParams.entries();
  return (
    first === undefined ||
    (second === undefined && first[0] === "node" && PAPER_SEGMENT_ID.test(first[1]))
  );
};

export const isPaperDesignUrl = (url: URL, rawUrl?: string): boolean =>
  url.protocol === "paper:" &&
  url.host === "file" &&
  PAPER_DESIGN_PATHNAME.test(url.pathname) &&
  (rawUrl === undefined || PAPER_DESIGN_PATHNAME.test(PAPER_RAW_PATH.exec(rawUrl)?.[1] ?? "")) &&
  url.username.length === 0 &&
  url.password.length === 0 &&
  url.hash.length === 0 &&
  hasValidPaperDesignQuery(url.searchParams);

export const isMainframeDesignUrl = (url: URL, rawUrl?: string): boolean => {
  if (
    url.protocol !== "mainframe:" ||
    url.host !== "file" ||
    url.username.length > 0 ||
    url.password.length > 0 ||
    url.hash.length > 0
  ) {
    return false;
  }
  const id = MAINFRAME_DESIGN_PATHNAME.exec(url.pathname)?.[1];
  if (id === undefined) return false;
  const entries = [...url.searchParams.entries()];
  if (entries.length > 1) return false;
  let canonical = `mainframe://file/${id}`;
  if (entries.length === 1) {
    const [key, value] = entries[0]!;
    if (key !== "node-id" || !MAINFRAME_NODE_ID.test(value)) {
      return false;
    }
    canonical = `${canonical}?${new URLSearchParams({ "node-id": value }).toString()}`;
  }
  return rawUrl === undefined || rawUrl === canonical;
};

export const isDesignAppUrl = (url: URL, rawUrl?: string): boolean =>
  isPaperDesignUrl(url, rawUrl) || isMainframeDesignUrl(url, rawUrl);

export const isTrustedDesignAppRedirect = (
  url: URL,
  rawUrl: string | undefined,
  requesterOrigin: string | null,
): boolean =>
  (requesterOrigin === "https://app.paper.design" && isPaperDesignUrl(url, rawUrl)) ||
  (requesterOrigin === "https://mainframe.app" && isMainframeDesignUrl(url, rawUrl));

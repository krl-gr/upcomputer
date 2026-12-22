// Runs first inside every artifact frame. The host fills the placeholder in; everything the page
// may ask of the app goes through `upArtifact`, and everything the app asks comes as a message.
(() => {
  const boot = __ARTIFACT__;
  let state = boot.state ?? {};
  let theme = boot.theme;
  const post = (type, detail) => parent.postMessage({ upArtifact: type, ...detail }, "*");
  const applyTheme = (next) => {
    theme = next;
    const root = document.documentElement;
    root.style.colorScheme = next.appearance;
    root.dataset.theme = next.appearance;
    for (const [name, value] of Object.entries(next.variables)) root.style.setProperty(name, value);
    for (const image of document.querySelectorAll("img[data-asset]")) placeAsset(image);
  };
  const placeAsset = (image) => {
    const url =
      boot.assets[`${image.dataset.asset}-${theme.appearance}`] ?? boot.assets[image.dataset.asset];
    if (url && image.src !== url) image.src = url;
  };
  window.upArtifact = {
    version: boot.version,
    data: boot.data,
    getState: () => state,
    setState: (patch) => {
      state = { ...state, ...patch };
      post("state", { state });
    },
    placeAsset,
  };
  applyTheme(theme);
  document.addEventListener("DOMContentLoaded", () => {
    applyTheme(theme);
    post("ready", {});
  });

  // Annotate: outline what is under the pointer, and hand the picked element to the host.
  const box = document.createElement("div");
  const tag = document.createElement("div");
  box.style.cssText =
    "position:fixed;display:none;pointer-events:none;z-index:2147483646;border:2px solid var(--accent);border-radius:4px;background:color-mix(in srgb,var(--accent) 8%,transparent);box-sizing:border-box";
  tag.style.cssText =
    "position:fixed;display:none;pointer-events:none;z-index:2147483647;max-width:280px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;border-radius:6px;padding:4px 8px;font:600 12px/16px var(--font-sans);background:var(--accent);color:var(--accent-foreground);box-shadow:0 4px 6px -1px rgb(0 0 0/.1)";
  let annotating = false;
  let picked = null;
  const labelOf = (element) =>
    element.dataset.annotate ||
    element.getAttribute("aria-label") ||
    (element.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 48) ||
    element.tagName.toLowerCase();
  const targetOf = (node) =>
    node instanceof Element ? (node.closest("[data-annotate]") ?? node) : null;
  const draw = (element) => {
    if (!element) {
      box.style.display = tag.style.display = "none";
      return;
    }
    const rect = element.getBoundingClientRect();
    Object.assign(box.style, {
      display: "block",
      left: `${rect.x - 2}px`,
      top: `${rect.y - 2}px`,
      width: `${rect.width + 4}px`,
      height: `${rect.height + 4}px`,
    });
    tag.textContent = labelOf(element);
    Object.assign(tag.style, {
      display: "block",
      left: `${Math.max(4, rect.x - 2)}px`,
      top: `${Math.max(4, rect.y - 30)}px`,
    });
  };
  addEventListener("mousemove", (event) => {
    if (annotating && !picked) draw(targetOf(event.target));
  });
  addEventListener(
    "scroll",
    () => {
      if (picked) draw(picked);
      post("scroll", { top: document.scrollingElement?.scrollTop ?? 0 });
    },
    { passive: true },
  );
  addEventListener("resize", () => picked && draw(picked));
  for (const type of ["pointerdown", "mousedown", "click"]) {
    addEventListener(
      type,
      (event) => {
        if (!annotating) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        if (type !== "click") return;
        picked = targetOf(event.target);
        draw(picked);
        const rect = picked.getBoundingClientRect();
        post("pick", {
          label: labelOf(picked),
          text: (picked.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 400),
          html: picked.outerHTML.slice(0, 600),
          tag: picked.tagName.toLowerCase(),
          rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
        });
      },
      true,
    );
  }
  // Escape leaves annotating or comparing even while the page has the focus.
  addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !event.defaultPrevented) post("escape", {});
  });
  addEventListener("message", (event) => {
    const message = event.data;
    if (message?.upArtifact === "theme") applyTheme(message.theme);
    if (message?.upArtifact === "scroll" && document.scrollingElement) {
      document.scrollingElement.scrollTop = message.top;
    }
    if (message?.upArtifact === "annotate") {
      annotating = message.on;
      picked = null;
      document.documentElement.style.cursor = annotating ? "crosshair" : "";
      document.body.append(box, tag);
      draw(null);
    }
  });
})();

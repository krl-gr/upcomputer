/** The base sheet of every page; a page's own styles come after it. */
export const ARTIFACT_BASE_CSS = `
* {
  box-sizing: border-box;
}
html {
  font-size: 14px;
  line-height: 1.5;
  font-family: var(--font-sans);
  background: var(--background);
  color: var(--foreground);
  -webkit-font-smoothing: antialiased;
}
/* The app floats controls over the page. \`--inset-bottom\` is covered from side to side (the phone's
   composer), \`--inset-corner\` only in the bottom right corner (the menu button), and \`--inset-top\` by the
   phone's status bar. The root keeps clear of the last and the first, since pages set the body's padding. */
html {
  padding: var(--inset-top, 0px) 0 var(--inset-bottom, 0px);
}
body {
  margin: 0;
  padding: 20px;
  padding-bottom: calc(20px + max(0px, var(--inset-corner, 0px) - var(--inset-bottom, 0px)));
}
h1,
h2,
h3,
p {
  margin: 0;
}
button,
input,
select {
  font: inherit;
  color: inherit;
}
button {
  cursor: pointer;
}
:focus-visible {
  outline: 2px solid var(--ring);
  outline-offset: 2px;
}
@media (max-width: 480px) {
  body {
    padding-inline: 16px;
    padding-top: 16px;
  }
}
`;

/**
 * Runs first in every page frame, before anything the page holds. What the page may ask of the
 * app goes through `upArtifact`; what the app asks arrives as a message.
 */
export const ARTIFACT_BRIDGE = `(boot) => {
  // The policy has no say over WebRTC, and a frame the page adds would get its own copy of it. So
  // no frame may run a script. The page can replace every built-in, so what guards it is taken now.
  delete window.RTCPeerConnection;
  delete window.webkitRTCPeerConnection;
  const { apply } = Reflect;
  const soon = queueMicrotask;
  const { includes, toLowerCase } = String.prototype;
  const has = (text, part) => apply(includes, apply(toLowerCase, text, []), [part]);
  // A frame's script can only come from "srcdoc". The policy sends every such write through here.
  // Markup has to spell that name out, except XML, where an entity can hold it in any spelling.
  window.trustedTypes?.createPolicy("default", {
    createHTML: (html, _type, sink) =>
      has(sink, "srcdoc") || has(sink, "document write") || has(html, "srcdoc") || has(html, "<!entity")
        ? null
        : html,
    createScript: (code, _type, sink) => (has(sink, "location") ? null : code),
    createScriptURL: (url) => url,
  });
  // These could make a shadow root that nothing below sees, or "srcdoc" out of pieces.
  delete window.XSLTProcessor;
  for (const owner of [Document, Document.prototype, Element.prototype, ShadowRoot.prototype])
    for (const name of Object.getOwnPropertyNames(owner))
      if (/HTML(Unsafe)?$/.test(name) && !/^(inner|outer|insertAdjacent|get)HTML$/.test(name)) delete owner[name];
  Document.prototype.open = () => document;
  Document.prototype.write = Document.prototype.writeln = (...parts) => {
    const script = document.currentScript;
    (script ?? document.body).insertAdjacentHTML(script ? "beforebegin" : "beforeend", parts.join(""));
  };

  // For browsers without Trusted Types: a frame goes before its own scripts could start.
  const Observer = MutationObserver;
  const { observe } = Observer.prototype;
  const { attachShadow, remove } = Element.prototype;
  const find = Document.prototype.querySelectorAll;
  const findInShadow = DocumentFragment.prototype.querySelectorAll;
  const watch = (root) => {
    const dropFrames = () => {
      const found = apply(root === document ? find : findInShadow, root, [
        "iframe,frame,object,embed,fencedframe",
      ]);
      for (let index = 0; found[index]; index++) apply(remove, found[index], []);
    };
    apply(observe, new Observer(dropFrames), [root, { __proto__: null, childList: true, subtree: true }]);
    dropFrames();
  };
  watch(document);
  Element.prototype.attachShadow = function (init) {
    let root;
    // Asked for first: a page can leave just enough stack to attach a root, and too little to watch it.
    soon(() => root && watch(root));
    // A copy of a root would not come through here.
    root = apply(attachShadow, this, [{ ...init, clonable: false }]);
    return root;
  };

  const host = parent.parent;
  const post = (type, detail) => host.postMessage({ upArtifact: type, ...detail }, "*");
  let state = boot.state;
  // Annotate's outline and label. They keep the app's own colors, whatever the page calls its own.
  const box = document.createElement("div");
  const tag = document.createElement("div");
  box.style.cssText =
    "position:fixed;display:none;pointer-events:none;z-index:2147483646;border:2px solid var(--accent);border-radius:4px;background:color-mix(in srgb,var(--accent) 8%,transparent);box-sizing:border-box";
  tag.style.cssText =
    "position:fixed;display:none;pointer-events:none;z-index:2147483647;max-width:280px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;border-radius:6px;padding:4px 8px;font:600 12px/16px var(--font-sans);background:var(--accent);color:var(--accent-foreground);box-shadow:0 4px 6px -1px rgb(0 0 0/.1)";
  // The document's first rule: the page's own rules win over it.
  const themeRule = document.styleSheets[0].cssRules[0].cssRules[0].style;
  const broken = new Set();
  // The phone's status bar lies over the page's top edge, so the app has to know if that is dark.
  const pixel = new OffscreenCanvas(1, 1).getContext("2d", { willReadFrequently: true });
  let statusBar = false;
  let topDark;
  let topAsked = false;
  // What an element paints, topmost first. A gradient counts as the color at its top; one that
  // only fills letters or draws a pattern does not cover the element.
  const paintsOf = (style) => {
    const covers = style.webkitBackgroundClip !== "text" && !/px/.test(style.backgroundSize);
    const gradients = covers ? style.backgroundImage.split("-gradient(").slice(1) : [];
    return [
      ...gradients.map((gradient) => {
        const colors = gradient.match(/(rgba?|color|(ok)?(lab|lch))\\([^()]*\\)/g) ?? ["transparent"];
        return /^(to top|0deg)/.test(gradient) ? colors.at(-1) : colors[0];
      }),
      style.backgroundColor,
    ];
  };
  const isTopDark = () => {
    for (let node = document.elementFromPoint(innerWidth / 2, 1); node; node = node.parentElement)
      for (const color of paintsOf(getComputedStyle(node))) {
        pixel.clearRect(0, 0, 1, 1);
        pixel.fillStyle = color;
        pixel.fillRect(0, 0, 1, 1);
        const [red, green, blue, alpha] = pixel.getImageData(0, 0, 1, 1).data;
        if (alpha >= 128) return red * 0.299 + green * 0.587 + blue * 0.114 < 140;
      }
    // Nothing to go by, so the app keeps its own style.
    return null;
  };
  const reportTop = () => {
    topAsked = false;
    if (!statusBar) return;
    const dark = isTopDark();
    if (dark !== topDark) post("top", { dark: (topDark = dark) });
  };
  const askTop = () => {
    if (topAsked || !statusBar) return;
    topAsked = true;
    requestAnimationFrame(reportTop);
  };
  for (const type of ["load", "scroll", "resize", "click", "transitionend"])
    addEventListener(type, askTop, { capture: true, passive: true });
  const applyTheme = (theme) => {
    statusBar = parseFloat(theme.variables["--inset-top"]) > 0;
    askTop();
    const root = document.documentElement;
    root.style.colorScheme = theme.appearance;
    root.dataset.theme = theme.appearance;
    const variables = Object.entries(theme.variables);
    for (const [name, value] of variables)
      for (const style of [themeRule, box.style, tag.style]) style.setProperty(name, value);
    // \`--border: var(--border, #ddd)\` refers to itself, which leaves no value at all. All are read
    // before any is written: a read after a write makes the browser style the whole page again.
    const computed = getComputedStyle(root);
    const missing = variables.filter(([name]) => broken.has(name) || !computed.getPropertyValue(name));
    for (const [name, value] of missing) {
      broken.add(name);
      root.style.setProperty(name, value);
    }
  };
  const sends = new Map();
  let lastSend = 0;
  window.upArtifact = Object.freeze({
    version: boot.version,
    data: boot.data,
    getState: () => state,
    setState: (patch) => {
      // Saved as JSON, so what does not survive that must not appear to be saved.
      const saved = JSON.parse(JSON.stringify(patch));
      state = { ...state, ...saved };
      post("state", { patch: saved });
    },
    asset: (name) => boot.assets[name],
    sendMessage: (text) =>
      new Promise((resolve, reject) => {
        const id = ++lastSend;
        sends.set(id, { resolve, reject });
        post("send", { id, text: String(text) });
      }),
  });
  applyTheme(boot.theme);
  document.addEventListener("DOMContentLoaded", () => {
    // Again, now that the page's own styles are in.
    applyTheme(boot.theme);
    post("ready", {});
  });

  // The frame may not leave the page, and following a link there would only show an error.
  const { preventDefault, stopPropagation, stopImmediatePropagation } = Event.prototype;
  const linkOf = (event) =>
    event.type === "click" && !event.defaultPrevented
      ? event.composedPath().find((node) => node instanceof Element && node.matches("a[href],area[href]"))
      : undefined;
  addEventListener("click", (event) => {
    const link = linkOf(event);
    if (!link) return;
    apply(preventDefault, event, []);
    const href = link.getAttribute("href");
    if (!href.startsWith("#")) return post("link", { href });
    const id = decodeURIComponent(href.slice(1));
    (id ? document.getElementById(id) : document.documentElement)?.scrollIntoView();
  });
  // A page that stops the click before it gets here has handled the link itself, so nothing opens.
  // Left to the browser, the frame would leave the page then, and take what it just posted along.
  const handled = (event) => {
    if (linkOf(event)) apply(preventDefault, event, []);
  };
  Event.prototype.stopPropagation = function () {
    handled(this);
    return apply(stopPropagation, this, []);
  };
  Event.prototype.stopImmediatePropagation = function () {
    handled(this);
    return apply(stopImmediatePropagation, this, []);
  };
  const cancelBubble = Object.getOwnPropertyDescriptor(Event.prototype, "cancelBubble");
  Object.defineProperty(Event.prototype, "cancelBubble", {
    ...cancelBubble,
    set(value) {
      if (value) handled(this);
      apply(cancelBubble.set, this, [value]);
    },
  });

  // Annotate: outline what is under the pointer, and hand the picked element to the host.
  let annotating = false;
  let picked = null;
  const labelOf = (element) =>
    element.dataset.annotate ||
    element.getAttribute("aria-label") ||
    (element.textContent ?? "").trim().replace(/\\s+/g, " ").slice(0, 48) ||
    element.tagName.toLowerCase();
  const targetOf = (node) =>
    node instanceof Element ? (node.closest("[data-annotate]") ?? node) : null;
  const selectorOf = (element) => {
    const parts = [];
    for (let node = element; node && node !== document.body; node = node.parentElement) {
      if (node.dataset?.annotate) {
        parts.unshift(\`[data-annotate="\${CSS.escape(node.dataset.annotate)}"]\`);
        break;
      }
      if (node.id) {
        parts.unshift(\`#\${CSS.escape(node.id)}\`);
        break;
      }
      const name = node.tagName.toLowerCase();
      const alike = [...(node.parentElement?.children ?? [])].filter((child) => child.tagName === node.tagName);
      parts.unshift(alike.length > 1 ? \`\${name}:nth-of-type(\${alike.indexOf(node) + 1})\` : name);
    }
    return parts.join(" > ") || "body";
  };
  const draw = (element) => {
    if (!element) {
      box.style.display = tag.style.display = "none";
      return;
    }
    const rect = element.getBoundingClientRect();
    Object.assign(box.style, {
      display: "block",
      left: \`\${rect.x - 2}px\`,
      top: \`\${rect.y - 2}px\`,
      width: \`\${rect.width + 4}px\`,
      height: \`\${rect.height + 4}px\`,
    });
    tag.textContent = labelOf(element);
    Object.assign(tag.style, {
      display: "block",
      left: \`\${Math.max(4, rect.x - 2)}px\`,
      top: \`\${Math.max(4, rect.y - 30)}px\`,
    });
  };
  addEventListener("mousemove", (event) => {
    if (annotating && !picked) draw(targetOf(event.target));
  });
  addEventListener(
    "scroll",
    () => {
      if (picked) draw(picked);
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
          selector: selectorOf(picked),
          text: (picked.textContent ?? "").trim().replace(/\\s+/g, " ").slice(0, 400),
          html: picked.outerHTML.slice(0, 600),
          tag: picked.tagName.toLowerCase(),
          rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
        });
      },
      true,
    );
  }
  // Escape leaves annotating even while the page has the focus.
  addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !event.defaultPrevented) post("escape", {});
  });
  addEventListener("message", (event) => {
    if (event.source !== host) return;
    const message = event.data;
    if (message?.upArtifact === "theme") applyTheme(message.theme);
    if (message?.upArtifact === "sent") {
      const send = sends.get(message.id);
      sends.delete(message.id);
      if (message.error === null) send?.resolve();
      else send?.reject(new Error(message.error));
    }
    if (message?.upArtifact === "annotate") {
      annotating = message.on;
      picked = null;
      document.documentElement.style.cursor = annotating ? "crosshair" : "";
      document.body.append(box, tag);
      draw(null);
    }
  });
}`;

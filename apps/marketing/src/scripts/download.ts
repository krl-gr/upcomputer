// Makes the visitor's own platform the main download. Without this script the
// first one, macOS on Apple silicon, stays the main one.
const list = document.querySelector<HTMLElement>("[data-featured-list]");
if (list) {
  const agent = navigator.userAgent;
  const platform = /Android/i.test(agent)
    ? "android"
    : /iPhone|iPad|iPod/i.test(agent)
      ? "ios"
      : /Windows/i.test(agent)
        ? "windows"
        : /Linux|X11|CrOS/i.test(agent)
          ? "linux"
          : "macos";
  const current = list.querySelector<HTMLElement>("[data-featured]");
  const match = list.querySelector<HTMLElement>(`[data-platform="${platform}"]`);
  if (current && match && match !== current) {
    delete current.dataset.featured;
    match.dataset.featured = "";
  }
}

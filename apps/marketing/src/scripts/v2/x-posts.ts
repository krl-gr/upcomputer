// The arrows of the posts carousel (XPosts.astro). The row itself scrolls
// natively; the arrows move it by about one screen of cards.
for (const root of document.querySelectorAll<HTMLElement>('[data-xposts="carousel"]')) {
  const track = root.querySelector<HTMLElement>("[data-xposts-track]");
  const previous = root.querySelector<HTMLButtonElement>("[data-xposts-prev]");
  const next = root.querySelector<HTMLButtonElement>("[data-xposts-next]");
  if (!track || !previous || !next) continue;

  const sync = () => {
    previous.disabled = track.scrollLeft <= 4;
    next.disabled = track.scrollLeft + track.clientWidth >= track.scrollWidth - 4;
  };
  const move = (direction: number) => {
    const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    track.scrollBy({
      left: direction * Math.max(track.clientWidth * 0.8, 300),
      behavior: smooth ? "smooth" : "auto",
    });
  };

  previous.addEventListener("click", () => move(-1));
  next.addEventListener("click", () => move(1));
  track.addEventListener("scroll", sync, { passive: true });
  window.addEventListener("resize", sync);
  sync();
}

/**
 * Plays a `data-play` picture each time it comes into view. Its CSS animations stand at their
 * first frame under `is-live` and run under `is-playing`. Without this script, or with reduced
 * motion, the picture stays as it is drawn.
 */
if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
  const observer = new IntersectionObserver(
    (entries) => {
      for (const { target, isIntersecting, intersectionRatio } of entries) {
        if (intersectionRatio >= 0.6) target.classList.add("is-playing");
        else if (!isIntersecting && target.classList.contains("is-playing")) {
          target.classList.remove("is-live", "is-playing");
          // Starts the animations over.
          target.getBoundingClientRect();
          target.classList.add("is-live");
        }
      }
    },
    { threshold: [0, 0.6] },
  );
  for (const picture of document.querySelectorAll("[data-play]")) {
    picture.classList.add("is-live");
    observer.observe(picture);
  }
}

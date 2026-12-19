// Steps the app demo (AppDemo.astro). Each number is how long a step stays.
// The demo runs only while it is on screen, the tab is visible and motion is
// allowed; otherwise it rests on the step the markup was built with.
const STEP_MS = [1900, 1100, 1500, 2600, 2600, 2600, 3400, 1600, 3800];
const RESET_MS = 420;

function setup(root: HTMLElement) {
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const staticStep = Number(root.dataset.step);
  const timed = [...root.querySelectorAll<HTMLElement>("[data-from]")].map((element) => ({
    element,
    from: Number(element.dataset.from),
    until: element.dataset.until ? Number(element.dataset.until) : Number.POSITIVE_INFINITY,
  }));
  const groups = [...root.querySelectorAll<HTMLElement>("[data-group]")].map((group) => ({
    count: group.querySelector<HTMLElement>("[data-count]"),
    slot: group.querySelector<HTMLElement>("[data-slot]"),
    others: group.querySelectorAll("[data-other]").length,
  }));
  const toggle = root.querySelector<HTMLButtonElement>("[data-demo-toggle]");

  let step = staticStep;
  let timer: number | undefined;
  let onScreen = false;
  let paused = false;
  let started = false;
  let resetting = false;

  const apply = (next: number) => {
    step = next;
    root.dataset.step = String(next);
    for (const item of timed) {
      item.element.classList.toggle("on", next >= item.from && next < item.until);
    }
    for (const group of groups) {
      if (group.count) {
        group.count.textContent = String(
          group.others + (group.slot?.classList.contains("on") ? 1 : 0),
        );
      }
    }
  };

  const canRun = () => onScreen && !paused && !reduceMotion.matches && !document.hidden;

  // Back to the first step with no transitions, behind a short fade.
  const beginReset = () => {
    started = true;
    resetting = true;
    root.classList.add("is-resetting");
    timer = window.setTimeout(finishReset, RESET_MS);
  };

  const finishReset = () => {
    resetting = false;
    apply(0);
    void root.offsetWidth;
    root.classList.remove("is-resetting");
    schedule();
  };

  // Called on every change of what allows the demo to run, so it must leave
  // one timer at most and never strand the fade of a reset.
  function schedule() {
    window.clearTimeout(timer);
    if (resetting) {
      if (canRun()) timer = window.setTimeout(finishReset, RESET_MS);
      else finishReset();
      return;
    }
    if (!canRun()) return;
    if (!started) {
      beginReset();
      return;
    }
    timer = window.setTimeout(() => {
      if (step >= STEP_MS.length - 1) beginReset();
      else {
        apply(step + 1);
        schedule();
      }
    }, STEP_MS[step]);
  }

  const syncToggle = () => {
    if (!toggle) return;
    toggle.hidden = reduceMotion.matches;
    toggle.setAttribute("aria-label", paused ? "Play the demo" : "Pause the demo");
    root.classList.toggle("is-paused", paused);
  };

  toggle?.addEventListener("click", () => {
    paused = !paused;
    syncToggle();
    schedule();
  });

  reduceMotion.addEventListener("change", () => {
    if (reduceMotion.matches) {
      window.clearTimeout(timer);
      root.classList.remove("is-resetting");
      resetting = false;
      started = false;
      apply(staticStep);
    }
    syncToggle();
    schedule();
  });

  document.addEventListener("visibilitychange", schedule);

  new IntersectionObserver(
    (entries) => {
      onScreen = entries.some((entry) => entry.intersectionRatio >= 0.25);
      schedule();
    },
    { threshold: 0.25 },
  ).observe(root);

  syncToggle();
}

for (const root of document.querySelectorAll<HTMLElement>("[data-app-demo]")) setup(root);

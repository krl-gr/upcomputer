// Steps the app demo (AppDemo.astro). Each number is how long a step stays.
// The demo runs only while it is on screen, the tab is visible and motion is
// allowed; otherwise it rests on the step the markup was built with.
const STEP_MS = [2600, 900, 2300, 2800, 2600, 2600, 3800, 1500, 1400, 4200];
const RESET_MS = 420;
/** The composer opens before the first letter. */
const TYPE_DELAY_MS = 320;
const TYPE_MS = 1500;
const LETTER_MS = 55;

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
  }));
  const typed = [...root.querySelectorAll<HTMLElement>("[data-typed]")].map((element) => ({
    element,
    text: element.textContent,
  }));
  const seconds = root.querySelectorAll<HTMLElement>("[data-seconds]");
  const toggle = root.querySelector<HTMLButtonElement>("[data-demo-toggle]");

  let step = staticStep;
  let timer: number | undefined;
  let ticker: number | undefined;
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
    for (const { count, slot } of groups) {
      if (count) count.textContent = slot?.classList.contains("on") ? "2" : "1";
    }
    tick();
  };

  // The message of this step letter by letter, else the seconds a bot has worked.
  const tick = () => {
    window.clearInterval(ticker);
    const typing = typed.find(({ element }) => element.classList.contains("on"));
    if (typing) {
      const { element, text } = typing;
      const letters = Math.max(1, Math.ceil((text.length * LETTER_MS) / TYPE_MS));
      let length = -Math.ceil(TYPE_DELAY_MS / LETTER_MS) * letters;
      element.textContent = "";
      ticker = window.setInterval(() => {
        length += letters;
        element.textContent = text.slice(0, Math.max(0, length));
        if (length >= text.length) window.clearInterval(ticker);
      }, LETTER_MS);
      return;
    }
    let passed = 1;
    for (const element of seconds) element.textContent = String(passed);
    if (root.querySelector(".on > [data-seconds]")) {
      ticker = window.setInterval(() => {
        passed += 1;
        for (const element of seconds) element.textContent = String(passed);
      }, 1000);
    }
  };

  // Paused or out of sight: nothing ticks, and a message half typed is whole.
  const hold = () => {
    window.clearInterval(ticker);
    for (const { element, text } of typed) element.textContent = text;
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
    root.classList.add("is-live");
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
    if (!canRun()) {
      hold();
      return;
    }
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

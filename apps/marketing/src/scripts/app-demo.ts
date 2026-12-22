// Plays the app demo (AppDemo.astro): shows the parts of each step and moves the pointer.
// It runs only while it is on screen, the tab is visible and motion is allowed; otherwise it
// rests on the step the markup was built with. With reduced motion the beats still work as stills.
import { CHAPTERS, DESKTOP, PHONE, inSteps, planDay, type Cue } from "./app-demo-steps";

const RESET_MS = 420;
const SETTLE_MS = 90;
const PRESS_MS = 150;
/** The phone's row of tabs slides (AppDemo.astro), then rests a moment. */
const SLIDE_MS = 480;
/** The composer or the comment box opens before the first letter. */
const TYPE_DELAY_MS = 260;
const TYPE_MS = 1500;
const LETTER_MS = 40;

function setup(root: HTMLElement) {
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const phone = window.matchMedia("(max-width: 760px)");
  const staticStep = Number(root.dataset.step);
  const timed = [...root.querySelectorAll<HTMLElement>("[data-on]")];
  const typed = [...root.querySelectorAll<HTMLElement>("[data-typed]")].map((element) => {
    const text = element.textContent;
    const rest = document.createElement("span");
    rest.className = "rest";
    element.append(rest);
    return { element, text, rest, from: Number.parseInt(element.dataset.on!, 10) };
  });
  const seconds = root.querySelectorAll<HTMLElement>("[data-seconds]");
  const inner = root.querySelector<HTMLElement>("[data-window]")!;
  const composer = root.querySelector<HTMLElement>("[data-hit='composer']")!;
  const pointer = root.querySelector<HTMLElement>("[data-pointer]")!;
  const controls = root.querySelector<HTMLElement>("[data-demo-controls]");
  const toggle = root.querySelector<HTMLButtonElement>("[data-demo-toggle]");
  const chapters = [...root.querySelectorAll<HTMLButtonElement>("[data-chapter]")];

  let cues = phone.matches ? PHONE : DESKTOP;
  let index = 0;
  let timer: number | undefined;
  let ticker: number | undefined;
  let onScreen = false;
  let paused = false;
  let started = false;
  let resetting = false;

  const canRun = () => onScreen && !paused && !reduceMotion.matches && !document.hidden;
  const wait = (ms: number, then: () => void) => {
    window.clearTimeout(timer);
    timer = window.setTimeout(then, ms);
  };

  const write = ({ element, text, rest }: (typeof typed)[number], length: number) => {
    element.firstChild!.nodeValue = text.slice(0, length);
    rest.textContent = text.slice(length);
  };

  const apply = (step: number, still = false) => {
    root.dataset.step = String(step);
    root.classList.remove("is-slid");
    const height = composer.offsetHeight;
    for (const element of timed) {
      element.classList.toggle("on", inSteps(element.dataset.on!, step));
    }
    for (const name of ["is-over", "is-typing"]) {
      for (const element of root.querySelectorAll(`.${name}`)) element.classList.remove(name);
    }
    if (!still && composer.offsetHeight !== height) {
      composer.animate([{ height: `${height}px` }, { height: `${composer.offsetHeight}px` }], {
        duration: 280,
        easing: "cubic-bezier(0.22, 0.8, 0.3, 1)",
      });
    }
    const current = CHAPTERS.findLastIndex((chapter) => step >= chapter.from);
    for (const [at, button] of chapters.entries()) {
      if (at === current) button.setAttribute("aria-current", "step");
      else button.removeAttribute("aria-current");
    }
    tick(step, still);
  };

  // What this step types, letter by letter, else the seconds the bot has worked.
  const tick = (step: number, still: boolean) => {
    hold();
    if (still) return;
    const typing = typed.find(
      ({ element, from }) => from === step && element.getClientRects().length > 0,
    );
    if (typing) {
      const letters = Math.max(1, Math.ceil((typing.text.length * LETTER_MS) / TYPE_MS));
      let length = -Math.ceil(TYPE_DELAY_MS / LETTER_MS) * letters;
      write(typing, 0);
      typing.element.classList.add("is-typing");
      ticker = window.setInterval(() => {
        length += letters;
        write(typing, Math.max(0, length));
        if (length >= typing.text.length) window.clearInterval(ticker);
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
    for (const item of typed) write(item, item.text.length);
  };

  /** The part a cue names; the desktop and the phone may each have their own. */
  const find = (name: string) =>
    [...root.querySelectorAll<HTMLElement>(`[data-hit="${name}"]`)].find(
      (element) => element.getClientRects().length > 0,
    );

  // The window is under a CSS zoom: both rects are measured in the same way, whatever way the
  // browser has, and the ratio brings them back to the window's own pixels.
  let position = { x: 0, y: 0 };
  const move = ({ to, at = [0.5, 0.5], edge, ms }: Omit<Cue, "step" | "hold">) => {
    const target = to && find(to);
    if (!target) return 0;
    if (!edge) pointer.classList.remove("is-text");
    const lines = target.getClientRects();
    const box = edge
      ? lines[edge === "start" ? 0 : lines.length - 1]!
      : target.getBoundingClientRect();
    const [x, y] = edge ? [edge === "start" ? 0 : 1, 0.6] : at;
    const frame = inner.getBoundingClientRect();
    const scale = inner.offsetWidth / frame.width;
    const next = {
      x: (box.left - frame.left + box.width * x) * scale,
      y: (box.top - frame.top + box.height * y) * scale,
    };
    const distance = Math.hypot(next.x - position.x, next.y - position.y);
    position = next;
    // A finger lifts and lands: it does not glide over the screen.
    const duration =
      phone.matches || distance < 2 ? 0 : (ms ?? Math.min(780, 320 + distance * 0.7));
    pointer.style.transitionDuration = `${duration}ms`;
    pointer.style.transform = `translate(${next.x}px, ${next.y}px)`;
    return duration;
  };
  const press = () => {
    pointer.classList.remove("is-down");
    void pointer.offsetWidth;
    pointer.classList.add("is-down");
  };

  const next = () => {
    if (index >= cues.length - 1) {
      beginReset();
      return;
    }
    index += 1;
    apply(cues[index]!.step);
    play();
  };

  /** The rest of the current step: the wait, the way to the next part, the press. */
  const play = () => {
    const cue = cues[index]!;
    wait(cue.hold, () => {
      if (!cue.slide) {
        reach(cue);
        return;
      }
      root.classList.add("is-slid");
      wait(SLIDE_MS, () => reach(cue));
    });
  };
  const reach = (cue: Cue) => {
    if (!cue.to) {
      next();
      return;
    }
    wait(move(cue) + SETTLE_MS, () => {
      find(cue.to!)?.classList.add("is-over");
      if (cue.edge) pointer.classList.add("is-text");
      if (!cue.press) {
        next();
        return;
      }
      wait(cue.dwell ?? 0, () => {
        press();
        wait(PRESS_MS, next);
      });
    });
  };

  // Back to the first step with no transitions, behind a short fade.
  const beginReset = () => {
    started = true;
    resetting = true;
    root.classList.add("is-resetting");
    wait(RESET_MS, finishReset);
  };

  const finishReset = () => {
    resetting = false;
    index = 0;
    apply(cues[0]!.step, true);
    move({ to: "start", ms: 0 });
    void root.offsetWidth;
    root.classList.remove("is-resetting");
    root.classList.add("is-live");
    schedule();
  };

  // Called on every change of what allows the demo to run, so it must leave one timer at most
  // and never strand the fade of a reset.
  function schedule() {
    window.clearTimeout(timer);
    if (resetting) {
      if (canRun()) wait(RESET_MS, finishReset);
      else finishReset();
      return;
    }
    if (!canRun()) {
      hold();
      return;
    }
    if (started) play();
    else beginReset();
  }

  const jump = (chapter: (typeof CHAPTERS)[number]) => {
    if (reduceMotion.matches) {
      apply((phone.matches && chapter.phoneStill) || chapter.still, true);
      return;
    }
    started = true;
    resetting = false;
    paused = false;
    root.classList.remove("is-resetting");
    root.classList.add("is-live");
    index = cues.findIndex(({ step }) => step >= chapter.from);
    apply(cues[index]!.step);
    syncToggle();
    schedule();
  };

  const syncToggle = () => {
    if (controls) controls.hidden = false;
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
  for (const [at, button] of chapters.entries()) {
    button.addEventListener("click", () => jump(CHAPTERS[at]!));
  }

  const rest = () => {
    window.clearTimeout(timer);
    root.classList.remove("is-resetting", "is-live");
    resetting = false;
    started = false;
    apply(staticStep, true);
  };
  reduceMotion.addEventListener("change", () => {
    if (reduceMotion.matches) rest();
    syncToggle();
    schedule();
  });
  // The phone tells the story in its own way, so it starts over.
  phone.addEventListener("change", () => {
    cues = phone.matches ? PHONE : DESKTOP;
    rest();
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

  // The page may be older than today.
  for (const element of root.querySelectorAll<HTMLElement>("[data-date]")) {
    const [offset, part] = element.dataset.date!.split(" ");
    element.textContent = planDay(Number(offset))[part as keyof ReturnType<typeof planDay>];
  }
  apply(staticStep, true);
  syncToggle();
}

for (const root of document.querySelectorAll<HTMLElement>("[data-app-demo]")) setup(root);

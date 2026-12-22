// Flies the butterfly (Butterfly.astro) to its perch on the parent's top edge.
// It comes out of the meadow painting when the page has one ([data-butterfly-home]),
// passing behind the parent first, or in from the left. A pointer that comes close
// sends it to the next perch. At rest it draws nothing, apart from a slow wing beat
// every few seconds. The pause button of the app demo stops that beat too.
type Point = [number, number];
interface Pose {
  x: number;
  y: number;
  /** Height over the page, 0 to 1: moves the shadow away. */
  z: number;
  head: number;
  tilt: number;
  bank: number;
  open: number;
}

const REST = { tilt: 74, open: 66, head: 62 };
const SPEED = 270;
const SCARE_RADIUS = 58;

const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** A Catmull-Rom curve through the points, u from 0 to 1. */
function along(points: Point[], u: number): Point {
  const at = clamp(u) * (points.length - 1);
  const i = Math.min(points.length - 2, Math.floor(at));
  const t = at - i;
  const p = (j: number) => points[clamp(j, 0, points.length - 1)]!;
  const axis = (k: 0 | 1) => {
    const [a, b, c, d] = [p(i - 1)[k], p(i)[k], p(i + 1)[k], p(i + 2)[k]];
    return (
      0.5 *
      (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t)
    );
  };
  return [axis(0), axis(1)];
}

function setup(root: HTMLElement) {
  const parent = root.parentElement!;
  const body = root.querySelector<HTMLElement>("[data-body]")!;
  const shadow = root.querySelector<HTMLElement>("[data-shadow]")!;
  const perches = root.dataset.butterfly!.split(",").map(Number);
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  let perch = 0;
  let side = 1;
  let perchedAt = 0;
  let onScreen = false;
  let state: "waiting" | "flying" | "resting" = "waiting";
  let frame = 0;
  let timer: number | undefined;

  const perchPoint = (index: number): Point => [parent.clientWidth * perches[index]!, 0];

  // Points are measured from the parent's top edge, where the root sits.
  const draw = (pose: Pose) => {
    root.style.left = "0px";
    body.style.transform = `translate3d(${pose.x}px, ${pose.y}px, 0)`;
    shadow.style.transform = `translate3d(${pose.x + pose.z * 26}px, ${pose.y + pose.z * 46}px, 0)`;
    root.style.setProperty("--head", `${pose.head}deg`);
    root.style.setProperty("--tilt", `${pose.tilt}deg`);
    root.style.setProperty("--bank", `${pose.bank}deg`);
    root.style.setProperty("--open", `${pose.open}deg`);
    root.style.setProperty("--size", String(1 + pose.z * 0.18));
  };

  const resting = (open = REST.open): Pose => {
    const [x, y] = perchPoint(perch);
    return { x, y, z: 0, head: REST.head * side, tilt: REST.tilt, bank: 0, open };
  };

  /** Runs `step` on every frame until it returns false. */
  const animate = (step: (seconds: number) => boolean) => {
    cancelAnimationFrame(frame);
    const start = performance.now();
    const tick = (now: number) => {
      if (step(Math.max(0, now - start) / 1000)) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
  };

  const rest = () => {
    state = "resting";
    perchedAt = performance.now();
    draw(resting());
    scheduleBeat();
  };

  // The wings open once and close again, then nothing is drawn until the next time.
  function scheduleBeat() {
    window.clearTimeout(timer);
    if (state !== "resting" || !onScreen || reduceMotion.matches) return;
    timer = window.setTimeout(
      () => {
        if (document.hidden || document.querySelector("[data-app-demo].is-paused")) {
          scheduleBeat();
          return;
        }
        const depth = mix(26, 50, Math.random());
        animate((t) => {
          const u = t / 1.7;
          draw(resting(REST.open - depth * Math.sin(Math.PI * smooth(0, 1, u)) ** 2));
          if (u < 1) return true;
          scheduleBeat();
          return false;
        });
      },
      mix(3200, 7500, Math.random()),
    );
  }

  function fly(points: Point[], behind: boolean) {
    window.clearTimeout(timer);
    state = "flying";
    root.classList.add("is-live");
    root.style.zIndex = behind ? "0" : "";

    let length = 0;
    const headings: number[] = [];
    let previous = 0;
    for (let i = 0; i <= 120; i++) {
      const [ax, ay] = along(points, i / 120 - 0.01);
      const [bx, by] = along(points, i / 120 + 0.01);
      length += Math.hypot(bx - ax, by - ay) / 2.4;
      let angle = (Math.atan2(bx - ax, ay - by) * 180) / Math.PI;
      if (i > 0) angle = previous + ((((angle - previous) % 360) + 540) % 360) - 180;
      headings.push(angle);
      previous = angle;
    }
    const heading = (u: number) => {
      let sum = 0;
      for (let j = -9; j <= 9; j++) sum += headings[clamp(Math.round(u * 120) + j, 0, 120)]!;
      return sum / 19;
    };
    // It lands facing the way it came.
    side = points.at(-1)![0] >= points.at(-3)![0] ? 1 : -1;
    const last = heading(1);
    const landing = last + ((((REST.head * side - last) % 360) + 540) % 360) - 180;
    const first = behind ? heading(0) : REST.head * (Math.sign(points[1]![0] - points[0]![0]) || 1);
    const seconds = clamp(length / SPEED, 1.5, 5);

    animate((t) => {
      const u = clamp(t / seconds);
      const eased = 0.45 * u + 0.55 * smooth(0, 1, u);
      const [x, y] = along(points, eased);
      const air = Math.sin(Math.PI * u) ** 0.55;
      // Clear of the parent's edge: from here on it is in front.
      if (behind && y < -30) {
        behind = false;
        root.style.zIndex = "";
      }
      const beat = t * Math.PI * 2 * 7;
      const glide = 0.62 + 0.38 * Math.sin(t * 2.3 + 1);
      const flap = 26 + 50 * glide * Math.sin(beat);
      let head = mix(first, heading(eased), smooth(0, 0.14, u));
      head = mix(head, landing, smooth(0.8, 0.98, u));
      draw({
        x: x + air * (9 * Math.sin(t * 5.1) + 4 * Math.sin(t * 11.3)),
        y: y + air * (11 * Math.sin(t * 6.7 + 1) - 6 * Math.cos(beat)),
        z: air,
        head,
        tilt: mix(mix(REST.tilt, 44, smooth(0, 0.16, u)), REST.tilt, smooth(0.8, 0.98, u)),
        bank: air * 7 * Math.sin(t * 4.3),
        open: mix(mix(REST.open, flap, smooth(0, 0.05, u)), REST.open, smooth(0.94, 1, u)),
      });
      if (u < 1) return true;
      settle();
      return false;
    });
  }

  // Two small wing beats to find its balance.
  function settle() {
    state = "resting";
    perchedAt = performance.now();
    animate((t) => {
      draw(resting(REST.open - 40 * Math.exp(-t * 3.4) * Math.abs(Math.sin(t * 7.5))));
      if (t < 1.3) return true;
      rest();
      return false;
    });
  }

  function arrive() {
    const host = parent.getBoundingClientRect();
    const reach = clamp(host.width / 1000, 0.4, 1);
    const end = perchPoint(perch);
    const home = document.querySelector("[data-butterfly-home]")?.getBoundingClientRect();
    const seen = home && home.left + home.width / 2 > 0;
    // On a narrow screen its place in the painting is cropped away: it comes in from the edge.
    const start: Point = seen
      ? [home.left + home.width / 2 - host.left, home.top + home.height / 2 - host.top]
      : [-host.left - 50, home ? 90 : -10];
    const w = host.width;
    const path: Point[] = home
      ? [
          start,
          [Math.max(start[0] + 26, w * 0.1), -46],
          [w * 0.3, -86 * reach],
          [w * 0.44, 66 * reach],
          [w * 0.6, 40 * reach],
          [end[0] - 34 * reach, -74 * reach],
          end,
        ]
      : [start, [w * 0.12, -70], [w * 0.4, -30], [w * 0.7, -84], [end[0] - 20, -56], end];
    fly(path, home !== undefined);
  }

  function flee() {
    const from = perchPoint(perch);
    perch = (perch + 1) % perches.length;
    const to = perchPoint(perch);
    const reach = clamp(parent.clientWidth / 1000, 0.4, 1);
    const way = Math.sign(to[0] - from[0]) || 1;
    fly(
      [
        from,
        [from[0] + way * 34, -62],
        [mix(from[0], to[0], 0.36), -84 * reach],
        [mix(from[0], to[0], 0.6), 58 * reach],
        [to[0] - way * 30 * reach, -64 * reach],
        to,
      ],
      false,
    );
  }

  const scare = (event: PointerEvent) => {
    if (state !== "resting" || reduceMotion.matches || performance.now() - perchedAt < 700) return;
    const box = parent.getBoundingClientRect();
    const [x, y] = perchPoint(perch);
    if (Math.hypot(event.clientX - box.left - x, event.clientY - box.top - root.offsetTop - y + 18) < SCARE_RADIUS) flee();
  };

  if (reduceMotion.matches) rest();
  reduceMotion.addEventListener("change", () => {
    cancelAnimationFrame(frame);
    root.classList.add("is-live");
    root.style.zIndex = "";
    rest();
  });

  document.addEventListener("pointermove", scare, { passive: true });
  document.addEventListener("pointerdown", scare, { passive: true });
  new ResizeObserver(() => state === "resting" && draw(resting())).observe(parent);

  new IntersectionObserver(
    (entries) => {
      onScreen = entries.at(-1)!.isIntersecting;
      if (state === "waiting" && onScreen) {
        window.setTimeout(() => state === "waiting" && arrive(), 900);
      } else scheduleBeat();
    },
    // The perch, with room above it for the way in.
    { rootMargin: "0px 0px -90px" },
  ).observe(root);
}

for (const root of document.querySelectorAll<HTMLElement>("[data-butterfly]")) setup(root);

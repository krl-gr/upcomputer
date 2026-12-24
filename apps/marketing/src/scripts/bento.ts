// The live details of the bento cards: a search field that searches, bots that
// look at the pointer, and a meadow with depth.
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

function setupSearch(root: HTMLElement) {
  const input = root.querySelector("input")!;
  const list = root.querySelector<HTMLElement>(".hits")!;
  const count = root.querySelector<HTMLElement>("[data-count]")!;
  const none = root.querySelector<HTMLElement>("[data-none]")!;
  const rows = [...root.querySelectorAll<HTMLElement>("[data-title]")];
  const limit = Number(root.dataset.rows);
  const word = input.value;
  let touched = false;

  const search = () => {
    const query = input.value.trim().toLowerCase();
    list.classList.add("is-live");
    let found = 0;
    for (const row of rows) {
      const title = row.dataset.title!;
      const at = title.toLowerCase().indexOf(query);
      const shown = at >= 0 && found < limit;
      if (at >= 0) found += 1;
      row.hidden = !shown;
      row.classList.toggle("is-top", shown && found === 1);
      const name = row.querySelector("strong")!;
      if (!shown || !query) {
        name.textContent = title;
        continue;
      }
      const mark = document.createElement("mark");
      mark.textContent = title.slice(at, at + query.length);
      name.replaceChildren(title.slice(0, at), mark, title.slice(at + query.length));
    }
    none.hidden = found > 0;
    count.textContent = found === 1 ? "1 chat" : `${found} chats`;
  };

  input.addEventListener("input", () => {
    touched = true;
    count.setAttribute("aria-live", "polite");
    search();
  });
  input.addEventListener("focus", () => {
    if (!touched) {
      touched = true;
      input.value = word;
      search();
    }
    input.select();
  });

  // Types the word once, the first time the card is on screen.
  if (reduceMotion.matches || root.getBoundingClientRect().top < window.innerHeight) return;
  count.removeAttribute("aria-live");
  input.value = "";
  search();
  const observer = new IntersectionObserver(
    (entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      const type = (length: number) => {
        if (touched) return;
        input.value = word.slice(0, length);
        search();
        if (length < word.length) window.setTimeout(type, 95 + (length % 3) * 35, length + 1);
      };
      window.setTimeout(type, 450, 1);
    },
    { threshold: 0.9 },
  );
  observer.observe(root);
}

function setupBots(list: HTMLElement) {
  if (reduceMotion.matches || !window.matchMedia("(hover: hover)").matches) return;
  const card = list.closest<HTMLElement>(".card")!;
  const bots = [...list.querySelectorAll<SVGElement>(".bot")];
  let queued = false;
  card.addEventListener("pointermove", (event) => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      for (const bot of bots) {
        const box = bot.getBoundingClientRect();
        const x = event.clientX - box.left - box.width / 2;
        const y = event.clientY - box.top - box.height / 2;
        // Up to 5 of the drawing's 128 units: further and the triangle loses an eye.
        const reach = 5 / Math.max(48, Math.hypot(x, y));
        bot.style.setProperty("--look-x", `${x * reach}px`);
        bot.style.setProperty("--look-y", `${y * reach}px`);
      }
    });
  });
  card.addEventListener("pointerleave", () => {
    for (const bot of bots) {
      bot.style.removeProperty("--look-x");
      bot.style.removeProperty("--look-y");
    }
  });
}

// Goes through the computers once, the first time the card is on screen, so it is clear they can
// be picked. Any touch of the visitor's ends it.
function setupComputers(root: HTMLElement) {
  if (reduceMotion.matches) return;
  const picks = [...root.querySelectorAll<HTMLInputElement>("input[type=radio]")];
  let touched = false;
  for (const event of ["pointerdown", "pointerenter", "focusin", "change"]) {
    root.addEventListener(event, () => (touched = true), { once: true });
  }
  const observer = new IntersectionObserver(
    (entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      const pick = (step: number) => {
        if (touched) return;
        picks[step % picks.length]!.checked = true;
        if (step < picks.length) window.setTimeout(pick, 1500, step + 1);
      };
      window.setTimeout(pick, 1200, 1);
    },
    { threshold: 0.8 },
  );
  observer.observe(root);
}

// The meadow has depth: its card gets the pointer's place in it, from -1 to 1.
function setupDepth(card: HTMLElement) {
  if (reduceMotion.matches || !window.matchMedia("(hover: hover)").matches) return;
  card.addEventListener("pointermove", (event) => {
    const box = card.getBoundingClientRect();
    card.style.setProperty("--x", (((event.clientX - box.left) / box.width) * 2 - 1).toFixed(2));
    card.style.setProperty("--y", (((event.clientY - box.top) / box.height) * 2 - 1).toFixed(2));
  });
  card.addEventListener("pointerleave", () => {
    card.style.removeProperty("--x");
    card.style.removeProperty("--y");
  });
}

for (const root of document.querySelectorAll<HTMLElement>("[data-local-search]")) setupSearch(root);
for (const list of document.querySelectorAll<HTMLElement>("[data-bots]")) setupBots(list);
for (const root of document.querySelectorAll<HTMLElement>("[data-computers]")) setupComputers(root);
for (const card of document.querySelectorAll<HTMLElement>("[data-depth]")) setupDepth(card);

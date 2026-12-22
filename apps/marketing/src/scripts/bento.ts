// The live details of the bento cards: a search field that searches, bots that
// look at the pointer, and the planner's line at the visitor's own time.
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

function setupPlanner(list: HTMLElement) {
  const blocks = [...list.querySelectorAll<HTMLElement>("[data-start]")];
  const line = document.createElement("span");
  line.className = "now";
  const place = () => {
    const now = new Date();
    const minute = now.getHours() * 60 + now.getMinutes();
    // Inside a block the line sits at its share of the block, else in the gap before the next one.
    let top = blocks.at(-1)!.offsetTop + blocks.at(-1)!.offsetHeight + 4;
    for (const block of blocks) {
      const past = (minute - Number(block.dataset.start)) / Number(block.dataset.minutes);
      if (past >= 1) continue;
      // Never through the words: early in a block the line waits right under them.
      const time = block.lastElementChild as HTMLElement;
      const words = time.offsetTop + time.offsetHeight;
      top =
        past < 0
          ? block.offsetTop - 4
          : Math.max(words + 4, block.offsetTop + past * block.offsetHeight);
      break;
    }
    line.style.top = `${top}px`;
  };
  place();
  list.append(line);
  new ResizeObserver(place).observe(list);
  window.setInterval(place, 60_000);
}

for (const root of document.querySelectorAll<HTMLElement>("[data-local-search]")) setupSearch(root);
for (const list of document.querySelectorAll<HTMLElement>("[data-bots]")) setupBots(list);
for (const list of document.querySelectorAll<HTMLElement>("[data-planner]")) setupPlanner(list);

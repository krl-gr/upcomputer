/**
 * Posts from X about Up.computer, shown by XPosts.astro. To add one, copy its
 * text exactly as posted (never shorten or fix it), save the avatar as a file
 * in public/x-avatars and add an entry. To remove one, delete both.
 */
export interface XPost {
  /** The post, word for word. Line breaks are kept. */
  text: string;
  name: string;
  /** Without the @. */
  handle: string;
  /** The day it was posted (UTC), as YYYY-MM-DD. */
  date: string;
  /** The post on x.com. The whole card links here. */
  url: string;
  /** A local file under public/, never a link to X. */
  avatar: string;
}

export const xPosts: XPost[] = [
  {
    text: "andriod app is better ui than t3 itself is sick, congratulations on lunch",
    name: "zeko",
    handle: "mans_xdn",
    date: "2026-12-22",
    url: "https://x.com/mans_xdn/status/2135465564877299912",
    avatar: "/x-avatars/mans_xdn.webp",
  },
  {
    text: "This is interesting as shit!!!",
    name: "Todd Johnson 🇦🇺",
    handle: "toddajohnson93",
    date: "2026-12-23",
    url: "https://x.com/toddajohnson93/status/2135648642652668375",
    avatar: "/x-avatars/toddajohnson93.webp",
  },
  {
    text: "this is very close to what i've been looking for. t3code's power with a cleaner UI, plus bots, tasks and computer use in one place. trying it this week, thanks for open-sourcing it 🙏",
    name: "نبيل",
    handle: "ceonabz",
    date: "2026-11-11",
    url: "https://x.com/ceonabz/status/2120647349307421144",
    avatar: "/x-avatars/ceonabz.webp",
  },
  {
    text: 'Each worker agent carrying its own instructions, CLI and model, and just asking "what\'s the status?" from any thread instead of managing it: such a clean orchestration model. Nice build, Kirill 🙌',
    name: "Jean Vargas",
    handle: "JE4NVRG",
    date: "2026-10-06",
    url: "https://x.com/JE4NVRG/status/2107499498263990387",
    avatar: "/x-avatars/je4nvrg.webp",
  },
  {
    text: "oh heck this is really good.",
    name: "micah rich",
    handle: "micahbrich",
    date: "2026-11-12",
    url: "https://x.com/micahbrich/status/2120916970501771702",
    avatar: "/x-avatars/micahbrich.webp",
  },
  {
    text: "Excellent, it combines the smoothness of T3's cross-platform experience with the monos features of monocode that I like. I hope the iOS version comes out soon.",
    name: "Oooooo",
    handle: "oooo0ooooo10",
    date: "2026-11-12",
    url: "https://x.com/oooo0ooooo10/status/2120729899153625287",
    avatar: "/x-avatars/oooo0ooooo10.webp",
  },
  {
    text: "You're designing an OS mate, not just a software.",
    name: "Kai",
    handle: "MaxKaiKaiKai",
    date: "2026-11-12",
    url: "https://x.com/MaxKaiKaiKai/status/2120774434453958812",
    avatar: "/x-avatars/maxkaikaikai.webp",
  },
  {
    text: "good way dude, this is pretty great - started using it last night",
    name: "Jackson",
    handle: "jacksystems_",
    date: "2026-11-12",
    url: "https://x.com/jacksystems_/status/2120891434555347036",
    avatar: "/x-avatars/jacksystems_.webp",
  },
  {
    text: "I really like the addition of the calendar to the right!",
    name: "Pascual Merita",
    handle: "PascualMerita",
    date: "2026-11-12",
    url: "https://x.com/PascualMerita/status/2120827498330022337",
    avatar: "/x-avatars/pascualmerita.webp",
  },
  {
    text: "very nice! really clean UI",
    name: "Diego Arias",
    handle: "diegoarias941",
    date: "2026-11-12",
    url: "https://x.com/diegoarias941/status/2120709470074613856",
    avatar: "/x-avatars/diegoarias941.webp",
  },
  {
    text: "Dude I tried to build this and thought this was needed for ages man",
    name: "Alexandros Lekkas",
    handle: "aflekkas",
    date: "2026-11-12",
    url: "https://x.com/aflekkas/status/2120874377105555739",
    avatar: "/x-avatars/aflekkas.webp",
  },
  {
    text: "This looks very good and exactly what i was looking for.",
    name: "Anand Bongir",
    handle: "anand_bongir",
    date: "2026-11-27",
    url: "https://x.com/anand_bongir/status/2126239372458738124",
    avatar: "/x-avatars/anand_bongir.webp",
  },
  {
    text: "Not gonna lie, this looks really nice",
    name: "Livvux",
    handle: "Livvux",
    date: "2026-11-12",
    url: "https://x.com/Livvux/status/2120831319529632159",
    avatar: "/x-avatars/livvux.webp",
  },
  {
    text: "Building this and you saved me a lot of time",
    name: "Ed",
    handle: "edtropic",
    date: "2026-11-12",
    url: "https://x.com/edtropic/status/2120737986333778375",
    avatar: "/x-avatars/edtropic.webp",
  },
  {
    text: "This is EXACTLY what i want. Will create iOS app unless you plan to already. Lmk!",
    name: "Perry Raskin",
    handle: "perryraskin",
    date: "2026-11-12",
    url: "https://x.com/perryraskin/status/2120704143606362207",
    avatar: "/x-avatars/perryraskin.webp",
  },
];

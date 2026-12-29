import { getCollection, type CollectionEntry } from "astro:content";

export type BlogPost = CollectionEntry<"blog">;

export const SITE_URL = "https://up.computer";

/** A page of the site that the blog lists next to its posts, with a cover of its own. */
export interface BlogPage {
  path: string;
  title: string;
  description: string;
  date: Date;
  /** File name in public/blog/covers, without the width. */
  cover: string;
}

/** Newest first. Title and description are the page's own, word for word. */
export const BLOG_PAGES: readonly BlogPage[] = [
  {
    path: "/bots/threads",
    title: "Bots and threads: what’s the difference?",
    description:
      "A thread is a regular chat. A bot is one you keep, with its own instructions and memory. When to use which, and how to turn a thread into a bot.",
    date: new Date("2026-12-26"),
    cover: "bots",
  },
  {
    path: "/bots/workers",
    title: "What is a worker?",
    description:
      "A worker is a set of settings, a model and instructions for tasks that repeat. How it differs from a bot, and how it gets a task.",
    date: new Date("2026-12-26"),
    cover: "workers",
  },
  {
    path: "/bots/memory",
    title: "How a bot’s memory works",
    description:
      "A bot keeps a list of up to 200 facts next to its chat. How a fact gets on the list, and how you change it.",
    date: new Date("2026-12-26"),
    cover: "memory",
  },
];

export function blogPostPath(post: BlogPost): string {
  return `/blog/${post.id}/`;
}

/** Posts visible in this build, newest first. Drafts show only in `astro dev`. */
export async function getBlogPosts(): Promise<BlogPost[]> {
  const posts = await getCollection("blog", (post) => import.meta.env.DEV || !post.data.draft);
  return posts.sort(
    (a, b) =>
      b.data.date.getTime() - a.data.date.getTime() || a.data.title.localeCompare(b.data.title),
  );
}

/** Published posts only, for the sitemap. */
export async function getPublishedBlogPosts(): Promise<BlogPost[]> {
  return (await getBlogPosts()).filter((post) => !post.data.draft);
}

const DATE_FORMAT = new Intl.DateTimeFormat("en-US", {
  year: "numeric",
  month: "long",
  day: "numeric",
  timeZone: "UTC",
});

export function formatPostDate(date: Date): string {
  return DATE_FORMAT.format(date);
}

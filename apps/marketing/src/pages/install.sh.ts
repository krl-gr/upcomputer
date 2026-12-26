import type { APIRoute } from "astro";
import script from "../../../../scripts/install.sh?raw";

export const GET: APIRoute = () =>
  new Response(script, { headers: { "Content-Type": "text/x-shellscript; charset=utf-8" } });

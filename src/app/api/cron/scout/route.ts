/**
 * 24/7 hook. Vercel Cron (see vercel.json) calls this on a schedule with `Authorization: Bearer $CRON_SECRET`.
 * Today it runs the saved searches in OFFERSCOUT_SAVED_SEARCHES (a JSON array of search requests) and returns a summary.
 * Next step (phase 2): read saved searches per user from a database and send a digest by email.
 */
import { scout } from "@/lib/agents/orchestrator";
import { SearchRequestSchema } from "@/lib/api";
import type { SearchRequest } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 300;

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return new Response("Unauthorized", { status: 401 });
  let saved: unknown[] = [];
  try {
    saved = JSON.parse(process.env.OFFERSCOUT_SAVED_SEARCHES || "[]");
  } catch {
    return Response.json({ error: "OFFERSCOUT_SAVED_SEARCHES is not valid JSON" }, { status: 500 });
  }
  const runs = [];
  for (const s of saved.slice(0, 5)) {
    const parsed = SearchRequestSchema.safeParse(s);
    if (!parsed.success) continue;
    const { result } = await scout(parsed.data as SearchRequest);
    runs.push({ roles: parsed.data.roles, matched: result?.stats.matched ?? 0, top: (result?.jobs || []).slice(0, 10).map((j) => ({ score: j.score, company: j.company, title: j.title, url: j.url })) });
  }
  return Response.json({ ranAt: new Date().toISOString(), runs });
}

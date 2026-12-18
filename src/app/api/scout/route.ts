import { runScout } from "@/lib/agents/orchestrator";
import { errorJson, rateLimited, SearchRequestSchema } from "@/lib/api";
import type { SearchRequest } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 120;

/** Streams the orchestrator's progress as Server-Sent Events, ending with a `result` event. */
export async function POST(req: Request) {
  if (rateLimited(req, "scout", 6)) return errorJson("Too many searches in a minute. Wait a moment and try again.", 429);
  const parsed = SearchRequestSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return errorJson("Check the search filters and try again.", 400, { issues: parsed.error.issues });

  const enc = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (e: unknown) => controller.enqueue(enc.encode(`data: ${JSON.stringify(e)}\n\n`));
      try {
        for await (const e of runScout(parsed.data as SearchRequest)) send(e);
      } catch (e) {
        send({ type: "error", message: e instanceof Error ? e.message : "The search failed. Try again." });
      } finally {
        controller.close();
      }
    },
  });
  return new Response(stream, { headers: { "content-type": "text/event-stream", "cache-control": "no-store", connection: "keep-alive" } });
}

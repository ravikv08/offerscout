import { z } from "zod";
import { negotiate } from "@/lib/agents/negotiate";
import { errorJson, JobSchema, json, rateLimited, ResumeSchema } from "@/lib/api";
import { llmAvailable } from "@/lib/llm";
import type { Job, Resume } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 120;

const Body = z.object({
  resume: ResumeSchema,
  job: JobSchema,
  offer: z
    .object({
      base: z.string().max(200).optional(),
      bonus: z.string().max(200).optional(),
      equity: z.string().max(400).optional(),
      notes: z.string().max(2000).optional(),
    })
    .default({}),
});

export async function POST(req: Request) {
  if (!llmAvailable()) return errorJson("Negotiation help needs an AI model, and this server doesn't have one configured.", 503);
  if (rateLimited(req, "negotiate", 5)) return errorJson("Too many requests in a minute. Wait a moment.", 429);
  const b = Body.safeParse(await req.json().catch(() => ({})));
  if (!b.success) return errorJson("Add your resume and pick a job first.", 400, { issues: b.error.issues });
  try {
    return json(await negotiate(b.data.resume as Resume, b.data.job as Job, b.data.offer));
  } catch (e) {
    return errorJson(e instanceof Error ? e.message : "Couldn't prepare the counter. Try again.", 502);
  }
}

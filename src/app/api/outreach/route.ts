import { z } from "zod";
import { draftOutreach, outreachTargets } from "@/lib/agents/outreach";
import { errorJson, JobSchema, json, rateLimited, ResumeSchema } from "@/lib/api";
import { llmAvailable } from "@/lib/llm";
import type { Job, Resume } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 120;

const Body = z.object({ resume: ResumeSchema.nullable().optional(), job: JobSchema, facts: z.string().max(4000).optional() });

export async function POST(req: Request) {
  if (rateLimited(req, "outreach", 8)) return errorJson("Too many requests in a minute. Wait a moment.", 429);
  const b = Body.safeParse(await req.json().catch(() => ({})));
  if (!b.success) return errorJson("Pick a job first.", 400, { issues: b.error.issues });
  const job = b.data.job as Job;
  const resume = (b.data.resume ?? null) as Resume | null;

  // Finding people needs no model, so the searches work even with AI off or no resume added yet.
  if (!resume || !llmAvailable()) {
    return json({
      targets: outreachTargets(job, resume),
      drafts: null,
      warnings: [resume ? "Drafts need an AI model, and this server doesn't have one configured." : "Add your resume to get drafts written from your own experience."],
    });
  }
  try {
    return json(await draftOutreach(resume, job, b.data.facts));
  } catch (e) {
    return errorJson(e instanceof Error ? e.message : "Couldn't draft the outreach. Try again.", 502);
  }
}

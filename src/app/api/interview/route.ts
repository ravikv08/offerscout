import { z } from "zod";
import { prepareInterview } from "@/lib/agents/interview";
import { errorJson, JobSchema, json, rateLimited, ResumeSchema } from "@/lib/api";
import { llmAvailable } from "@/lib/llm";
import type { Job, Resume } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 120;

const Body = z.object({ resume: ResumeSchema, job: JobSchema, facts: z.string().max(4000).optional() });

export async function POST(req: Request) {
  if (!llmAvailable()) return errorJson("Interview prep needs an AI model, and this server doesn't have one configured.", 503);
  if (rateLimited(req, "interview", 5)) return errorJson("Too many prep requests in a minute. Wait a moment.", 429);
  const b = Body.safeParse(await req.json().catch(() => ({})));
  if (!b.success) return errorJson("Add your resume and pick a job first.", 400, { issues: b.error.issues });
  try {
    return json(await prepareInterview(b.data.resume as Resume, b.data.job as Job, b.data.facts));
  } catch (e) {
    return errorJson(e instanceof Error ? e.message : "Interview prep failed. Try again.", 502);
  }
}

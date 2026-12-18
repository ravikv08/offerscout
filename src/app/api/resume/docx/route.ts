import { z } from "zod";
import { errorJson, ResumeSchema } from "@/lib/api";
import { resumeToDocxBuffer } from "@/lib/resume/docx";
import type { Resume } from "@/lib/types";

export const runtime = "nodejs";

const Body = z.object({ resume: ResumeSchema, filename: z.string().max(120).optional() });

export async function POST(req: Request) {
  const b = Body.safeParse(await req.json().catch(() => ({})));
  if (!b.success) return errorJson("Nothing to export.");
  const buf = await resumeToDocxBuffer(b.data.resume as Resume);
  const name = (b.data.filename || `${b.data.resume.name || "Resume"}.docx`).replace(/[^\w .-]/g, "_");
  return new Response(new Uint8Array(buf), {
    headers: { "content-type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "content-disposition": `attachment; filename="${name}"` },
  });
}

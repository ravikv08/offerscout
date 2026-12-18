import { z } from "zod";
import { parseLinkedInSlug, resolveOnCompanyBoard } from "@/lib/agents/linkedin";
import { jobFromUrl, parseJobUrl } from "@/lib/agents/url";
import { errorJson, json, rateLimited } from "@/lib/api";

export const runtime = "nodejs";
export const maxDuration = 60;

const Body = z.object({ url: z.string().min(8).max(2000), title: z.string().max(200).optional(), company: z.string().max(100).optional() });

/** URL agent endpoint. LinkedIn links are resolved to the company's own posting via the LinkedIn agent. */
export async function POST(req: Request) {
  if (rateLimited(req, "job", 20)) return errorJson("Too many requests. Wait a moment.", 429);
  const b = Body.safeParse(await req.json().catch(() => ({})));
  if (!b.success) return errorJson("Paste a job link.");
  try {
    const parsed = parseJobUrl(b.data.url);
    if (parsed.kind === "linkedin") {
      const hint = b.data.title && b.data.company ? { title: b.data.title, company: b.data.company } : parseLinkedInSlug(parsed.slug);
      if (!hint) {
        return errorJson("LinkedIn doesn't let apps read its job pages. Type the job title and company, and we'll find the posting on the company's own careers page.", 422, { needs: ["title", "company"] });
      }
      const r = await resolveOnCompanyBoard(hint.title, hint.company);
      if (!r.job) return errorJson(r.message, 404, { needs: ["description"] });
      return json({ job: r.job, note: r.message });
    }
    const job = await jobFromUrl(b.data.url);
    return json({ job });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Couldn't read that link.";
    const status = /HTTP 404|not found/i.test(msg) ? 404 : 502;
    return errorJson(status === 404 ? "That posting wasn't found. It may have closed." : msg, status);
  }
}

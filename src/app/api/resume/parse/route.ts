import { errorJson, json, rateLimited } from "@/lib/api";
import { fileToText, structureResume } from "@/lib/resume/parse";

export const runtime = "nodejs";
export const maxDuration = 60;

/** Accepts multipart `file` (.docx/.pdf/.txt) or JSON {text}. Returns the text, and a structured resume when AI is on. Nothing is stored. */
export async function POST(req: Request) {
  if (rateLimited(req, "parse", 6)) return errorJson("Too many uploads. Wait a moment.", 429);
  let text = "";
  try {
    if ((req.headers.get("content-type") || "").includes("multipart/form-data")) {
      const form = await req.formData();
      const file = form.get("file");
      if (!(file instanceof File)) return errorJson("Choose a resume file.");
      if (file.size > 5_000_000) return errorJson("That file is over 5 MB.");
      text = await fileToText(file.name, new Uint8Array(await file.arrayBuffer()));
    } else {
      text = String(((await req.json().catch(() => ({}))) as { text?: string }).text || "");
    }
  } catch (e) {
    return errorJson(e instanceof Error ? e.message : "Couldn't read that file.");
  }
  text = text.trim();
  if (text.length < 200) return errorJson("That resume has almost no text. If it's a scanned PDF, upload the .docx instead.");
  try {
    return json({ text, resume: await structureResume(text) });
  } catch {
    return json({ text, resume: null, note: "Read the text, but couldn't structure it. Search and scoring still work." });
  }
}

import { COMPANIES } from "@/lib/companies";
import { llmAvailable } from "@/lib/llm";

export const dynamic = "force-dynamic";

export function GET() {
  return Response.json({ ok: true, product: "OfferScout", ai: llmAvailable(), companies: COMPANIES.length });
}

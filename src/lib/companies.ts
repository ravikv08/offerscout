/**
 * Companies OfferScout searches by default, by applicant-tracking system.
 * Tokens are the public board names in each ATS. All were checked against the live APIs on 2026-12-17. `scripts/e2e.ts` checks every one against the live API;
 * remove or fix any it reports as failing.
 * Workday tokens are "tenant/wdN/site", taken from https://{tenant}.{wdN}.myworkdayjobs.com/{site}.
 */
import type { Ats, Company, Sector, Stage } from "./types";

const c = (name: string, ats: Ats, token: string, sector: Sector, stage: Stage): Company => ({ name, ats, token, sector, stage });

export const COMPANIES: Company[] = [
  // AI labs and AI-native
  c("Anthropic", "greenhouse", "anthropic", "ai", "late"),
  c("OpenAI", "ashby", "openai", "ai", "late"),
  c("Scale AI", "greenhouse", "scaleai", "ai", "late"),
  c("Cohere", "ashby", "cohere", "ai", "late"),
  c("Perplexity", "ashby", "perplexity", "ai", "growth"),
  c("ElevenLabs", "ashby", "elevenlabs", "ai", "growth"),
  c("Harvey", "ashby", "harvey", "ai", "growth"),
  c("Runway", "ashby", "runway", "ai", "growth"),
  c("Together AI", "greenhouse", "togetherai", "ai", "growth"),
  c("Replit", "ashby", "replit", "ai", "growth"),
  c("Modal", "ashby", "modal", "ai", "growth"),
  // Data and infrastructure
  c("Databricks", "greenhouse", "databricks", "data", "late"),
  c("Datadog", "greenhouse", "datadog", "infra", "public"),
  c("Cloudflare", "greenhouse", "cloudflare", "infra", "public"),
  c("MongoDB", "greenhouse", "mongodb", "data", "public"),
  c("Elastic", "greenhouse", "elastic", "data", "public"),
  c("GitLab", "greenhouse", "gitlab", "infra", "public"),
  c("Samsara", "greenhouse", "samsara", "infra", "public"),
  c("Supabase", "ashby", "supabase", "infra", "growth"),
  c("PostHog", "ashby", "posthog", "data", "growth"),
  c("Linear", "ashby", "linear", "infra", "growth"),
  c("Notion", "ashby", "notion", "infra", "late"),
  c("Figma", "greenhouse", "figma", "infra", "public"),
  // Fintech and payments
  c("Stripe", "greenhouse", "stripe", "fintech", "late"),
  c("Plaid", "ashby", "plaid", "fintech", "late"),
  c("Ramp", "ashby", "ramp", "fintech", "late"),
  c("Brex", "greenhouse", "brex", "fintech", "late"),
  c("Coinbase", "greenhouse", "coinbase", "fintech", "public"),
  c("Robinhood", "greenhouse", "robinhood", "fintech", "public"),
  c("Affirm", "greenhouse", "affirm", "fintech", "public"),
  c("Chime", "greenhouse", "chime", "fintech", "late"),
  c("SoFi", "greenhouse", "sofi", "fintech", "public"),
  c("Carta", "greenhouse", "carta", "fintech", "late"),
  c("Gusto", "greenhouse", "gusto", "fintech", "late"),
  c("PayPal", "workday", "paypal/wd1/jobs", "fintech", "public"),
  c("Capital One", "workday", "capitalone/wd12/Capital_One", "fintech", "public"),
  c("Mastercard", "workday", "mastercard/wd1/CorporateCareers", "fintech", "public"),
  // Big tech and large public companies
  c("NVIDIA", "workday", "nvidia/wd5/NVIDIAExternalCareerSite", "bigtech", "bigtech"),
  c("Salesforce", "workday", "salesforce/wd12/External_Career_Site", "bigtech", "bigtech"),
  c("Adobe", "workday", "adobe/wd5/external_experienced", "bigtech", "bigtech"),
  c("Intel", "workday", "intel/wd1/External", "bigtech", "bigtech"),
  c("Workday", "workday", "workday/wd5/Workday", "bigtech", "public"),
  c("Airbnb", "greenhouse", "airbnb", "consumer", "public"),
  c("Pinterest", "greenhouse", "pinterest", "consumer", "public"),
  c("Reddit", "greenhouse", "reddit", "consumer", "public"),
  c("Lyft", "greenhouse", "lyft", "consumer", "public"),
  c("Instacart", "greenhouse", "instacart", "consumer", "public"),
  c("Dropbox", "greenhouse", "dropbox", "infra", "public"),
  c("Roblox", "greenhouse", "roblox", "consumer", "public"),
  c("Palantir", "lever", "palantir", "data", "public"),
  // Health and life sciences
  c("Danaher", "workday", "danaher/wd1/DanaherJobs", "health", "public"),
];

export function findCompanies(filter: { sectors?: Sector[]; stages?: Stage[]; names?: string[] }): Company[] {
  const names = (filter.names || []).map((n) => n.trim().toLowerCase()).filter(Boolean);
  if (names.length) return COMPANIES.filter((co) => names.some((n) => co.name.toLowerCase().includes(n) || co.token.toLowerCase() === n));
  return COMPANIES.filter(
    (co) => (!filter.sectors?.length || filter.sectors.includes(co.sector)) && (!filter.stages?.length || filter.stages.includes(co.stage)),
  );
}

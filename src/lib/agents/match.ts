/**
 * Match agent: filters postings to the user's targets and scores fit 0-100 with plain-language reasons.
 * Deterministic on purpose: it runs on every posting, so it must be fast, free and explainable.
 * (The tailor agent does the deep, LLM-based fit analysis for the few jobs the user picks.)
 */
import { excluded, inFamily, locationInfo, locationOk, seniorityOf, titleMatchesRole } from "../roles";
import { normTitle } from "../text";
import type { Job, LocationPref, ScoredJob, Seniority } from "../types";

/** Skills and tools worth matching between a posting and a resume. Lowercase; matched as whole words. */
export const SKILL_TERMS = [
  "python", "sql", "java", "scala", "golang", "typescript", "javascript", "rust", "c++",
  "aws", "gcp", "azure", "kubernetes", "docker", "terraform",
  "spark", "pyspark", "databricks", "snowflake", "bigquery", "redshift", "kafka", "flink", "airflow", "dbt", "iceberg", "delta lake",
  "postgres", "postgresql", "mysql", "mongodb", "elasticsearch", "redis",
  "machine learning", "deep learning", "pytorch", "tensorflow", "llm", "llms", "rag", "mcp", "agents", "agentic", "langgraph", "langchain",
  "vector search", "embeddings", "fine-tuning", "evaluation", "evals", "mlops", "feature store", "computer vision", "nlp", "generative ai", "genai",
  "data governance", "data quality", "data modeling", "etl", "elt", "data warehouse", "data lake", "lakehouse", "streaming", "real-time",
  "tableau", "looker", "power bi", "experimentation", "a/b testing", "analytics",
  "payments", "fraud", "risk", "compliance", "fintech", "pci", "kyc", "aml",
  "roadmap", "stakeholder", "strategy", "budget", "hiring", "mentoring", "cross-functional",
];

const wordRe = (term: string) => new RegExp(`(^|[^a-z0-9+])${term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^a-z0-9+])`, "i");
const TERM_RES = SKILL_TERMS.map((t) => [t, wordRe(t)] as const);

export function termsIn(text: string): string[] {
  const s = text.toLowerCase();
  return TERM_RES.filter(([, re]) => re.test(s)).map(([t]) => t);
}

const LEVEL: Record<Seniority, number> = { mid: 0, senior: 1, director: 2 };

export interface MatchOptions {
  roles: string[];
  location: LocationPref;
  hours: number;
  resumeText?: string;
  now?: number;
}

export function hoursSince(iso: string | null, now = Date.now()): number | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  return Number.isFinite(t) ? (now - t) / 36e5 : null;
}

/** Returns null when the posting is out of scope (wrong role, location, too old, excluded title). */
export function scoreJob(job: Job, o: MatchOptions): ScoredJob | null {
  if (excluded(job.title)) return null;
  const matchedRole = o.roles.find((r) => titleMatchesRole(job.title, r)) || null;
  if (!matchedRole && !inFamily(job.title)) return null;

  const info = locationInfo(job.location, job.workType);
  if (!locationOk(info, o.location, job.location)) return null;

  const age = hoursSince(job.postedAt, o.now);
  if (age !== null && age > o.hours) return null;

  const reasons: string[] = [];
  let score = 0;

  // Role (40)
  if (matchedRole) {
    score += 40;
    reasons.push(`Matches your target "${matchedRole}"`);
  } else {
    score += 18;
    reasons.push("Related title (same role family)");
  }

  // Seniority (15)
  const seniority = seniorityOf(job.title);
  const wanted = Math.max(...o.roles.map((r) => LEVEL[seniorityOf(r)]), 0);
  const gap = Math.abs(LEVEL[seniority] - wanted);
  score += gap === 0 ? 15 : gap === 1 ? 7 : 0;
  if (gap === 0) reasons.push(`${seniority === "director" ? "Director/Principal" : seniority === "senior" ? "Senior" : "Mid"}-level, as you asked`);
  else reasons.push(`Level differs from your targets (${seniority})`);

  // Location (15)
  if (info.bay) (score += 15), reasons.push("Bay Area");
  else if (info.remote) (score += 13), reasons.push("Remote");
  else if (info.us || !job.location) (score += 9), reasons.push(job.location ? "US-based" : "Location not listed");

  // Freshness (10)
  if (age === null) score += 3;
  else if (age <= 24) (score += 10), reasons.push("Posted in the last 24 hours");
  else if (age <= 72) (score += 7), reasons.push("Posted in the last 3 days");
  else if (age <= 168) score += 4;
  else score += 2;

  // Resume fit (20): share of the posting's skills that the resume also has
  const jdTerms = job.description ? termsIn(job.description) : [];
  if (o.resumeText && jdTerms.length >= 3) {
    const have = new Set(termsIn(o.resumeText));
    const hit = jdTerms.filter((t) => have.has(t));
    const ratio = hit.length / jdTerms.length;
    score += Math.round(20 * ratio);
    reasons.push(`Your resume covers ${hit.length} of ${jdTerms.length} skills it asks for${hit.length ? ` (${hit.slice(0, 4).join(", ")})` : ""}`);
    const missing = jdTerms.filter((t) => !have.has(t)).slice(0, 3);
    if (missing.length) reasons.push(`Not on your resume: ${missing.join(", ")}`);
  } else {
    score += 10;
    reasons.push(o.resumeText ? "Full description not loaded yet: skills not compared" : "Add your resume to compare skills");
  }

  return { ...job, score: Math.min(100, score), matchedRole, seniority, reasons };
}

const companyKey = (c: string) => normTitle(c).replace(/\b(inc|llc|ltd|corp|corporation|technologies|labs|ai)\b/g, "").replace(/ /g, "");

/** Merge the same role posted in several places (or several locations). Keeps the copy with the most detail. */
export function dedupe(jobs: ScoredJob[]): { jobs: ScoredJob[]; merged: number } {
  const byKey = new Map<string, ScoredJob>();
  let merged = 0;
  for (const j of jobs) {
    const k = `${companyKey(j.company)}|${normTitle(j.title)}`;
    const prev = byKey.get(k);
    if (!prev) {
      byKey.set(k, { ...j, alsoAt: [] });
      continue;
    }
    merged++;
    const keep = j.description.length > prev.description.length ? { ...j, alsoAt: prev.alsoAt } : prev;
    const other = keep === prev ? j : prev;
    keep.alsoAt = [...new Set([...(keep.alsoAt || []), other.url])].filter((u) => u !== keep.url);
    if (other.location && !keep.location.includes(other.location)) keep.location = `${keep.location}; ${other.location}`.slice(0, 200);
    keep.score = Math.max(keep.score, other.score);
    byKey.set(k, keep);
  }
  return { jobs: [...byKey.values()], merged };
}

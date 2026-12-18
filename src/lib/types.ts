/** Shared types for OfferScout. Everything that crosses an API boundary lives here. */

export type Ats = "greenhouse" | "lever" | "ashby" | "workday";
export type SourceId = Ats | "url" | "linkedin";
export type Seniority = "mid" | "senior" | "director";
export type WorkType = "remote" | "hybrid" | "onsite" | "";

/** A company whose public job board an ATS agent can read. */
export interface Company {
  name: string;
  ats: Ats;
  /** Board token (Greenhouse/Lever/Ashby) or "tenant/wdN/site" for Workday. */
  token: string;
  sector: Sector;
  stage: Stage;
}
export type Sector = "ai" | "fintech" | "bigtech" | "data" | "infra" | "health" | "consumer" | "other";
export type Stage = "bigtech" | "public" | "late" | "growth" | "early";

/** One job posting, normalised across every source. */
export interface Job {
  id: string; // `${source}:${token}:${externalId}`
  source: SourceId;
  company: string;
  title: string;
  location: string;
  workType: WorkType;
  url: string;
  postedAt: string | null; // ISO date, null when the source doesn't say
  salary: string;
  description: string; // plain text, may be empty for list-only sources
  sector?: Sector;
  stage?: Stage;
}

/** A job after the match agent has looked at it. */
export interface ScoredJob extends Job {
  score: number; // 0-100
  matchedRole: string | null;
  seniority: Seniority;
  reasons: string[]; // short, human-readable
  alsoAt?: string[]; // other URLs of the same role (merged duplicates)
}

export interface SearchRequest {
  /** Free-text goal, e.g. "Director of AI roles at Bay Area fintech startups". Optional: the planner turns it into filters. */
  goal?: string;
  roles: string[];
  locations: LocationPref;
  hours: number; // posted within N hours
  sectors?: Sector[];
  stages?: Stage[];
  companies?: string[]; // limit to these company names (case-insensitive)
  minScore?: number;
  resumeText?: string; // used only for scoring, never stored server-side
}
export type LocationPref = "us" | "bay" | "remote";

/** What the orchestrator streams to the client. */
export type AgentEvent =
  | { type: "plan"; plan: SearchPlan }
  | { type: "agent"; agent: string; status: "start" | "done" | "error"; detail?: string; found?: number }
  | { type: "result"; jobs: ScoredJob[]; stats: RunStats; linkedin: { label: string; url: string }[] }
  | { type: "error"; message: string };

export interface SearchPlan {
  roles: string[];
  locations: LocationPref;
  hours: number;
  sectors: Sector[];
  stages: Stage[];
  companies: string[];
  agents: string[]; // which specialist agents will run
  note?: string;
}

export interface RunStats {
  boardsSearched: number;
  boardsFailed: { name: string; error: string }[];
  postingsSeen: number;
  matched: number;
  duplicatesMerged: number;
  ms: number;
}

/** Structured resume. Bullets are kept verbatim from the source document. */
export interface Resume {
  name: string;
  contact: string[];
  headline: string;
  summary: string;
  experience: { company: string; title: string; dates: string; bullets: string[] }[];
  projects: string[];
  skills: { label: string; items: string }[];
  education: { text: string; sub?: string[] }[];
}

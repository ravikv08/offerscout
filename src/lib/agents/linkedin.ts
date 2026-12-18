/**
 * LinkedIn agent. LinkedIn's terms forbid automated scraping, so this agent never fetches linkedin.com. It does two things:
 * 1. Builds LinkedIn job-search links (past 24h, your seniority, newest first) that the user opens themselves.
 * 2. Resolves a pasted LinkedIn job link to the same job on the company's own careers board, where we can read it.
 */
import { COMPANIES } from "../companies";
import { pool } from "../http";
import { titleMatchesRole } from "../roles";
import { normTitle } from "../text";
import type { Ats, Company, Job, LocationPref, Seniority } from "../types";
import { ATS_AGENTS } from "./sources";

const LEVELS: Record<Seniority, string> = { mid: "3,4", senior: "4,5", director: "5,6" };

export interface LinkedInSearch {
  label: string;
  url: string;
}

export function linkedInSearchLinks(roles: string[], loc: LocationPref, hours: number, level: Seniority = "director"): LinkedInSearch[] {
  const seconds = Math.max(1, Math.round(hours)) * 3600;
  return roles.slice(0, 8).map((role) => {
    const p = new URLSearchParams({
      keywords: role,
      location: loc === "bay" ? "San Francisco Bay Area" : "United States",
      f_TPR: `r${seconds}`,
      f_E: LEVELS[level],
      sortBy: "DD",
    });
    if (loc === "remote") p.set("f_WT", "2");
    return { label: role, url: `https://www.linkedin.com/jobs/search/?${p}` };
  });
}

/** "director-of-ai-platform-at-stripe" -> { title: "director of ai platform", company: "stripe" } */
export function parseLinkedInSlug(slug: string | null): { title: string; company: string } | null {
  if (!slug) return null;
  const m = /^(.*)-at-(.+)$/.exec(slug);
  if (!m) return null;
  return { title: m[1].replace(/-/g, " "), company: m[2].replace(/-/g, " ") };
}

function candidateBoards(company: string): Company[] {
  const n = normTitle(company);
  const known = COMPANIES.filter((c) => normTitle(c.name) === n || c.token === n.replace(/ /g, ""));
  if (known.length) return known;
  // Unknown company: try the obvious board names on the three ATSs that have public list APIs.
  const guesses = [...new Set([n.replace(/ /g, ""), n.replace(/ /g, "-")])];
  return guesses.flatMap((token) => (["greenhouse", "lever", "ashby"] as Ats[]).map((ats) => ({ name: company, ats, token, sector: "other" as const, stage: "growth" as const })));
}

export interface ResolveResult {
  job: Job | null;
  tried: string[];
  message: string;
}

/** Find the official posting behind a LinkedIn job, given the title and company (from the link or typed by the user). */
export async function resolveOnCompanyBoard(title: string, company: string): Promise<ResolveResult> {
  const boards = candidateBoards(company);
  const tried: string[] = [];
  const results = await pool(boards, 6, async (b) => {
    const jobs = await ATS_AGENTS[b.ats].list(b, [title]);
    tried.push(`${b.ats}/${b.token}`);
    return jobs.filter((j) => titleMatchesRole(j.title, title));
  });
  const hits = results.flatMap((r) => (r instanceof Error ? [] : r));
  if (!hits.length) {
    return { job: null, tried, message: `Couldn't find "${title}" on ${company}'s careers board. Paste the job description text instead.` };
  }
  // Prefer the closest title, then the most recent.
  const want = normTitle(title);
  hits.sort((a, b) => Number(normTitle(b.title) === want) - Number(normTitle(a.title) === want) || String(b.postedAt).localeCompare(String(a.postedAt)));
  let job = hits[0];
  if (!job.description && job.source !== "url") {
    const ext = job.id.split(":").slice(2).join(":");
    const token = job.id.split(":")[1];
    job = await ATS_AGENTS[job.source as Ats].get(token, ext, job.company).catch(() => job);
  }
  return { job, tried, message: `Found it on ${job.company}'s own careers page.` };
}

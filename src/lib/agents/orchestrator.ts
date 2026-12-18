/**
 * Orchestrator (supervisor) agent.
 *
 *   goal + filters ─▶ planner ─▶ plan
 *                                 │
 *        ┌───────────┬───────────┼────────────┬────────────┐
 *        ▼           ▼           ▼            ▼            ▼
 *   Greenhouse     Lever       Ashby       Workday      LinkedIn
 *     agent        agent       agent        agent    (search links)
 *        └───────────┴─────┬─────┴────────────┘
 *                          ▼
 *                    match agent (filter + score) ─▶ enrich top jobs ─▶ dedupe ─▶ ranked results
 *
 * Specialists run in parallel with a shared concurrency limit and per-board timeouts; one failing board never
 * fails the run. Every step reports progress as an AgentEvent so the UI (or a scheduled 24/7 run) can follow it.
 */
import { findCompanies } from "../companies";
import { pool } from "../http";
import type { AgentEvent, Ats, Company, Job, RunStats, ScoredJob, SearchRequest } from "../types";
import { linkedInSearchLinks } from "./linkedin";
import { dedupe, scoreJob } from "./match";
import { plan as makePlan } from "./planner";
import { ATS_AGENTS } from "./sources";
import { roleWords } from "../roles";

const MAX_RESULTS = 150;
const ENRICH_TOP = 12; // fetch full descriptions for the best list-only matches (Workday) so skills can be compared

const LABEL: Record<Ats, string> = { greenhouse: "Greenhouse agent", lever: "Lever agent", ashby: "Ashby agent", workday: "Workday agent" };

/** Search queries for search-based boards (Workday): the distinctive words of the target roles. */
export function workdayQueries(roles: string[]): string[] {
  const words = roles.flatMap(roleWords).filter((w) => !/^(director|head|senior|lead|principal|staff|manager|vice|president|chief)$/.test(w));
  const counts = new Map<string, number>();
  for (const w of words) counts.set(w, (counts.get(w) || 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([w]) => (w === "machine" ? "machine learning" : w)).filter((w) => w !== "learning").slice(0, 4);
}

export async function* runScout(req: SearchRequest, deps = { agents: ATS_AGENTS, companies: undefined as Company[] | undefined }): AsyncGenerator<AgentEvent> {
  const t0 = Date.now();
  const p = await makePlan(req);
  const companies = deps.companies ?? findCompanies({ sectors: p.sectors, stages: p.stages, names: p.companies });
  const byAts = new Map<Ats, Company[]>();
  for (const c of companies) byAts.set(c.ats, [...(byAts.get(c.ats) || []), c]);
  p.agents = [...[...byAts.keys()].map((a) => LABEL[a]), "LinkedIn agent", "Match agent"];
  yield { type: "plan", plan: p };

  if (!companies.length) {
    yield { type: "error", message: "No companies match those filters. Clear the industry or company-stage filter and try again." };
    return;
  }

  const stats: RunStats = { boardsSearched: 0, boardsFailed: [], postingsSeen: 0, matched: 0, duplicatesMerged: 0, ms: 0 };
  const queries = workdayQueries(p.roles);
  const opts = { roles: p.roles, location: p.locations, hours: p.hours, resumeText: req.resumeText };

  // Fan out: one specialist per ATS, all boards in parallel (shared limit), progress events as each specialist finishes.
  const scored: ScoredJob[] = [];
  const groups = [...byAts.entries()];
  for (const [ats, cos] of groups) yield { type: "agent", agent: LABEL[ats], status: "start", detail: `${cos.length} ${cos.length === 1 ? "company" : "companies"}` };

  // Each specialist reads its boards (4 at a time) and reports as soon as it finishes, so the UI updates live.
  const pending = new Map(
    groups.map(([ats, cos]) => [
      ats,
      pool(cos, 4, (c) => deps.agents[ats].list(c, queries)).then((results) => ({ ats, cos, results })),
    ]),
  );
  while (pending.size) {
    const { ats, cos, results } = await Promise.race(pending.values());
    pending.delete(ats);
    let found = 0, failed = 0;
    results.forEach((r, i) => {
      stats.boardsSearched++;
      if (r instanceof Error) {
        failed++;
        stats.boardsFailed.push({ name: `${cos[i].name} (${ats})`, error: r.message });
        return;
      }
      stats.postingsSeen += r.length;
      for (const j of r) {
        const s = scoreJob(j, opts);
        if (s) {
          scored.push(s);
          found++;
        }
      }
    });
    yield { type: "agent", agent: LABEL[ats], status: failed === cos.length ? "error" : "done", found, detail: failed ? `${failed} of ${cos.length} boards didn't answer` : undefined };
  }

  // LinkedIn specialist: links only (see linkedin.ts for why).
  const links = linkedInSearchLinks(p.roles, p.locations, p.hours);
  yield { type: "agent", agent: "LinkedIn agent", status: "done", detail: `${links.length} search links ready` };

  // Enrich: list-only sources have no description; load it for the best matches so the resume comparison works.
  yield { type: "agent", agent: "Match agent", status: "start" };
  if (req.resumeText) {
    const thin = scored.filter((j) => !j.description && j.source in deps.agents).sort((a, b) => b.score - a.score).slice(0, ENRICH_TOP);
    const full = await pool(thin, 6, (j) => {
      const [, token, ...ext] = j.id.split(":");
      return deps.agents[j.source as Ats].get(token, ext.join(":"), j.company);
    });
    full.forEach((f, i) => {
      if (f instanceof Error) return;
      const again = scoreJob({ ...thin[i], ...f, sector: thin[i].sector, stage: thin[i].stage, postedAt: f.postedAt || thin[i].postedAt } as Job, opts);
      if (again) Object.assign(thin[i], again);
    });
  }
  const { jobs, merged } = dedupe(scored);
  stats.duplicatesMerged = merged;
  const ranked = jobs
    .filter((j) => j.score >= (req.minScore ?? 0))
    .sort((a, b) => b.score - a.score || String(b.postedAt).localeCompare(String(a.postedAt)))
    .slice(0, MAX_RESULTS);
  stats.matched = ranked.length;
  stats.ms = Date.now() - t0;
  yield { type: "agent", agent: "Match agent", status: "done", found: ranked.length };
  yield { type: "result", jobs: ranked, stats, linkedin: links };
}

/** Convenience for scheduled runs and tests: run to completion and return the final result. */
export async function scout(req: SearchRequest, deps?: Parameters<typeof runScout>[1]) {
  const events: AgentEvent[] = [];
  for await (const e of runScout(req, deps)) events.push(e);
  const result = events.find((e) => e.type === "result");
  return { events, result: result && result.type === "result" ? result : null };
}

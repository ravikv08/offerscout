# OfferScout — your AI job scout

OfferScout finds fresh roles that fit you, scores each one against your resume, and tailors your resume truthfully for the jobs you pick.

- **Finds roles at the source.** Specialist agents read company careers boards directly (Greenhouse, Lever, Ashby, Workday): 51 companies across AI labs, fintech, data platforms and big tech.
- **Scores fit honestly.** Every posting gets a 0–100 score with plain reasons: role match, level, location, freshness, and which of its skills your resume covers.
- **Tailors without inventing.** The tailor agent makes minimal edits, then code checks the guardrails: no new numbers, no buzzwords, no deleted skills, no new bullets unless you confirmed the facts.
- **Private by default.** Your resume stays in your browser. The server reads it to score and tailor, and stores nothing.

## Architecture

```
            goal + filters
                  │
                  ▼
        ┌──────────────────┐
        │   Orchestrator   │  plans the search, fans out, merges, ranks, streams progress
        └────────┬─────────┘
   ┌──────────┬──┴───────┬───────────┬────────────┐
   ▼          ▼          ▼           ▼            ▼
Greenhouse  Lever      Ashby      Workday      LinkedIn
  agent     agent      agent       agent        agent
   └──────────┴────┬─────┴───────────┘   (search links + resolve
                   ▼                       a LinkedIn job to the
             Match agent                   company's own posting)
      filter · score · dedupe · enrich
                   │
                   ▼
            ranked results ──▶ Tailor agent (per job) ──▶ .docx
```

Why this shape: an orchestrator-worker (supervisor) pattern where it pays off — the board readers are independent and run in parallel with per-board isolation, so one slow or broken board never fails a search. Everything that can be deterministic is (fetching, filtering, scoring, dedupe): fast, free and testable. The LLM is used only where judgment is needed: turning a plain-English goal into a plan, reading unknown careers pages, structuring a resume, and tailoring.

| Piece | File | LLM? |
|---|---|---|
| Orchestrator | `src/lib/agents/orchestrator.ts` | no |
| Planner (goal → plan) | `src/lib/agents/planner.ts` | yes, optional |
| ATS agents | `src/lib/agents/sources/*.ts` | no |
| URL agent (any job link) | `src/lib/agents/url.ts` | only for unknown sites |
| LinkedIn agent | `src/lib/agents/linkedin.ts` | no |
| Match agent | `src/lib/agents/match.ts` | no |
| Tailor agent | `src/lib/agents/tailor.ts` | yes |
| Company registry | `src/lib/companies.ts` | — |
| Model layer | `src/lib/llm.ts` (Vercel AI SDK + AI Gateway) | — |

**About LinkedIn:** LinkedIn's terms forbid automated scraping, so OfferScout never fetches linkedin.com. The LinkedIn agent builds filtered LinkedIn searches for you to open, and when you paste a LinkedIn job link it finds the same job on the company's own careers board.

## Run it locally

```bash
npm install
cp .env.example .env.local      # optional: add AI_GATEWAY_API_KEY and model ids for AI features
npm run dev                     # http://localhost:3000
```

Without an AI key, search, scoring, job links (known boards) and .docx export work; goal planning, resume structuring and tailoring are switched off with a clear message.

## Tests

```bash
npm test          # 38 unit + regression tests (agents, guardrails, real posting data), no network
npm run e2e       # live tests against Greenhouse, Lever, Ashby, Workday and the API handlers
npm run typecheck
```

## Deploy (Vercel)

1. Push this folder to a GitHub repo.
2. In Vercel: **Add New → Project → Import** the repo (framework: Next.js, defaults are fine).
3. Settings → Environment Variables: `OFFERSCOUT_MODEL_FAST`, `OFFERSCOUT_MODEL_SMART` (AI Gateway model ids). On Vercel, AI Gateway authenticates with OIDC, so no key is needed.
4. Protect the AI routes from abuse: add a Firewall rate-limit rule on `/api/tailor` and `/api/scout`, and set an AI Gateway budget.
5. Optional 24/7 runs: set `CRON_SECRET` and `OFFERSCOUT_SAVED_SEARCHES`; `vercel.json` runs `/api/cron/scout` daily.

## Roadmap to a 24/7 agent

The orchestrator is a plain async generator (`runScout`) with no UI dependency, so the same code runs from the web UI, the cron route, or a long-running worker.

1. **Now:** daily cron runs saved searches from an env var.
2. **Next:** sign-in + database (saved searches, seen jobs, applications per user), and an email digest of new matches.
3. **Then:** durable workflow per user (Vercel Workflow) that re-scouts on a schedule, tailors new top matches automatically, and waits for your approval before anything is sent.

## Adding a company

Add one line to `src/lib/companies.ts` with its ATS and board token, then run `npm run e2e` to confirm the board answers.

# OfferScout — your AI job scout

[![Tests](https://github.com/ravikv08/offerscout/actions/workflows/tests.yml/badge.svg)](https://github.com/ravikv08/offerscout/actions/workflows/tests.yml)

OfferScout finds fresh roles that fit you, scores each one against your resume, tailors your resume truthfully for the jobs you pick — then helps you with everything after you apply: who to contact, what the interview will ask, and how to counter the offer.

- **Finds roles at the source.** Specialist agents read company careers boards directly (Greenhouse, Lever, Ashby, Workday): 51 companies across AI labs, fintech, data platforms and big tech.
- **Scores fit honestly.** Every posting gets a 0–100 score with plain reasons: role match, level, location, freshness, and which of its skills your resume covers.
- **Tailors without inventing.** The tailor agent makes minimal edits, then code checks the guardrails: no new numbers, no buzzwords, no deleted skills, no new bullets unless you confirmed the facts.
- **Finds the people, not just the posting.** Three LinkedIn searches per job — the hiring lead, the recruiter for that team, and a first-degree connection who can refer you — with a draft for each surface that fits its real limit.
- **Prepares you for the room.** The interview agent maps the loop and builds STAR stories from your own bullets. A story whose figures aren't in your resume is dropped before you see it, and it tells you which.
- **Counters the offer with numbers you can defend.** Anchor, target and walk-away from the posted range and the figures you enter. With neither, it says so instead of inventing a market rate.
- **Keeps a directory of who you're aiming at.** Every searched employer with its industry and stage, a five-a-day slate mixing established with still-growing, your own list and your own notes, and a live count of what you've applied to there — pulled from your tracker, not asserted.
- **Tracks what you've applied to.** Stages, response and interview rates measured over every application that ever reached a stage, and a "do these today" list for anything gone quiet.
- **Private by default.** Your resume and your tracker stay in your browser. The server reads the resume to score and tailor, and stores nothing.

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
            ranked results ──▶ you pick a job
                                     │
         ┌───────────┬───────────────┼───────────────┐
         ▼           ▼               ▼               ▼
      Tailor     Outreach        Interview       Negotiate
      agent       agent            agent           agent
        │       who to contact    the loop +      anchor ·
        ▼       + per-surface      your STAR      levers ·
      .docx        drafts          stories      counter email

                    Employers (directory · today's 5 · your notes)
                    Tracker (stages · funnel · nudges, in your browser)
```

Why this shape: an orchestrator-worker (supervisor) pattern where it pays off — the board readers are independent and run in parallel with per-board isolation, so one slow or broken board never fails a search. Everything that can be deterministic is (fetching, filtering, scoring, dedupe, finding who to contact, the tracker's arithmetic): fast, free and testable. The LLM is used only where judgment is needed: turning a plain-English goal into a plan, reading unknown careers pages, structuring a resume, and writing — tailoring, outreach drafts, interview stories, the counter.

**Guardrails live in code, not in the prompt.** Every writing agent returns a zod-validated object, and then a plain function checks it against your resume: `truth.ts` rejects any figure that isn't in a bullet the model cited or in notes you typed. Interview drops whole ungrounded stories and reports them. Negotiate strips all numeric targets when there's neither a posted range nor your own numbers. Outreach enforces LinkedIn's real character limits, because a truncated InMail wastes a Premium credit. A prompt can be talked out of a rule; a function can't.

| Piece | File | LLM? |
|---|---|---|
| Orchestrator | `src/lib/agents/orchestrator.ts` | no |
| Planner (goal → plan) | `src/lib/agents/planner.ts` | yes, optional |
| ATS agents | `src/lib/agents/sources/*.ts` | no |
| URL agent (any job link) | `src/lib/agents/url.ts` | only for unknown sites |
| LinkedIn agent | `src/lib/agents/linkedin.ts` | no |
| Match agent | `src/lib/agents/match.ts` | no |
| Tailor agent | `src/lib/agents/tailor.ts` | yes |
| Outreach agent | `src/lib/agents/outreach.ts` | searches no, drafts yes |
| Interview agent | `src/lib/agents/interview.ts` | yes |
| Negotiate agent | `src/lib/agents/negotiate.ts` | yes |
| Shared grounding check | `src/lib/agents/truth.ts` | no |
| Application tracker | `src/lib/applications.ts` | no |
| Employer directory | `src/lib/employers.ts` | no |
| Company registry | `src/lib/companies.ts` | — |
| Model layer | `src/lib/llm.ts` (Vercel AI SDK + AI Gateway) | — |

**About LinkedIn:** LinkedIn's terms forbid automated scraping, so OfferScout never fetches linkedin.com. The LinkedIn agent builds filtered LinkedIn searches for you to open, and when you paste a LinkedIn job link it finds the same job on the company's own careers board.

## Run it locally

```bash
npm install
cp .env.example .env.local      # optional: add AI_GATEWAY_API_KEY and model ids for AI features
npm run dev                     # http://localhost:3000
```

Without an AI key, search, scoring, job links (known boards), the LinkedIn people searches, the employer directory, the tracker and .docx export all work; goal planning, resume structuring, tailoring, interview prep and offer help are switched off with a clear message.

## Tests

```bash
npm test          # 76 unit + regression tests (agents, guardrails, real posting data), no network
npm run e2e       # live tests against Greenhouse, Lever, Ashby, Workday and the API handlers
npm run typecheck
```

## Deploy (Vercel)

1. Push this folder to a GitHub repo.
2. In Vercel: **Add New → Project → Import** the repo (framework: Next.js, defaults are fine).
3. Settings → Environment Variables: `OFFERSCOUT_MODEL_FAST=anthropic/claude-haiku-5.5` and `OFFERSCOUT_MODEL_SMART=anthropic/claude-opus-5.6`. On Vercel, AI Gateway authenticates with OIDC, so no key is needed. Claude Opus 5.6 requires 30-day data retention; under zero data retention use `anthropic/claude-opus-5.5` instead.
4. Protect the AI routes from abuse: add a Firewall rate-limit rule on `/api/scout` and on each AI route (`/api/tailor`, `/api/interview`, `/api/negotiate`, `/api/outreach`), and set an AI Gateway budget.
5. Optional 24/7 runs: set `CRON_SECRET` and `OFFERSCOUT_SAVED_SEARCHES`; `vercel.json` runs `/api/cron/scout` daily.

## Roadmap to a 24/7 agent

The orchestrator is a plain async generator (`runScout`) with no UI dependency, so the same code runs from the web UI, the cron route, or a long-running worker.

1. **Now:** daily cron runs saved searches from an env var.
2. **Next:** sign-in + database (saved searches, seen jobs, applications per user), and an email digest of new matches.
3. **Then:** durable workflow per user (Vercel Workflow) that re-scouts on a schedule, tailors new top matches automatically, and waits for your approval before anything is sent.

## Contributing

The most useful contribution is a careers board. `src/lib/companies.ts` is one
line per company (ATS + board token); add yours and run `npm run e2e` to confirm
the board answers. Board health also runs weekly in CI, because these are
third-party APIs that change without notice.

If you change an agent, the test for it must cover the guardrail, not just the
happy path — the point of `src/lib/agents/truth.ts` is that a prompt can be
talked out of a rule and a function cannot.

## License

[MIT](LICENSE) © 2026 Ravi Vadla

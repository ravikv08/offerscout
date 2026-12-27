# OfferScout

Decided 2026-12-17: name **OfferScout** (offerscout.ai unregistered on that date; trademark not checked). Hosted web app on Vercel instead of the Claude artifact, so anyone on LinkedIn can use it and it can run 24/7.

## Architecture
- Orchestrator (supervisor): plans, fans out to specialists in parallel, merges, ranks, streams progress (`runScout`, an async generator reused by UI and cron).
- Before the application: Greenhouse, Lever, Ashby, Workday agents (public ATS APIs); URL agent (any job link: ATS links, `?gh_jid=`, schema.org JSON-LD, LLM fallback); LinkedIn agent (search links + resolve a LinkedIn job to the company's own posting — never scrapes LinkedIn); Match agent (deterministic 0–100 score with reasons, dedupe); Tailor agent (LLM, prompt rules proven on real applications + code guardrails).
- After the application: Outreach agent (deterministic LinkedIn people searches for the hiring lead, the recruiter and a referral, plus per-surface drafts within each surface's real limits); Interview agent (loop, questions, STAR stories built only from your own bullets); Negotiate agent (anchor/target/walk-away from the posted range and the numbers you enter, levers, counter email); application tracker (stages, funnel rates, nudges — pure functions, no server).
- Stack: Next.js 16, Vercel AI SDK 7 via AI Gateway (models set by env), zod, docx. Resume and tracker stay in the browser (localStorage); server stores nothing.

## What keeps it honest
Every LLM agent writes to a zod schema, and code — not the prompt — enforces the guardrails afterwards:
- `truth.ts` holds the shared grounding check: each claim cites resume bullet ids (`E0.1`), and any figure that isn't in a cited bullet or in your own notes is rejected.
- Tailor restores dropped skills and rejects invented numbers and banned buzzwords.
- Interview drops whole stories whose figures aren't yours, and tells you which it dropped — a story you can't defend in the room is worse than no story.
- Negotiate strips every numeric target when there is no posted range and no numbers from you, rather than inventing a market rate. It never values equity.
- Outreach enforces each surface's limit (300 characters for a connection note, 60 for an InMail subject) because a draft that gets truncated is a wasted Premium credit.

## Status (2026-12-27)
- **Deployed and public: https://offerscout-ivory.vercel.app** (Vercel project `offerscout`, Hobby, auto-deploys from `main`).
- 102 unit/regression tests pass, typecheck and production build pass, CI green on GitHub.
- The repo is public and MIT licensed; the predecessor repo (`soleilrise-job-copilot`) is private.
- Verified on the deployed app, not just locally: 51 boards, 10,430 postings read, 18.9s, 12 matches at minScore 60 — top OpenAI "Global Head of AI Transformation Academy" at 84.
- AI Gateway spend is capped at $10/month, scoped to this project, alerts at 50/75/100%.
- **AI features are blocked on one account step**: the Gateway returns
  `403 customer_verification_required` — "add a credit card to use free AI Gateway
  credit". OIDC auth itself works. Until a card is on file, tailoring, interview prep
  and offer help return 503 and the UI says so; search, scoring, the LinkedIn people
  searches and the tracker all work.

## Known gaps
- ~~7 of 9 Workday boards didn't answer~~ — **wrong diagnosis, corrected.** That was
  the local network, not the boards. From Vercel, Workday returned 24 matches with all
  9 boards answering. Judge board health from the deployed app or the weekly Board
  health workflow, never from a laptop.
- The catalog is 51 boards. Widening it is the single highest-leverage change to match volume.
- Nothing persists server-side: the cron route scouts and throws the result away until
  there's a store. `CRON_SECRET` is deliberately unset, so the daily cron 401s and
  cannot spend anything until there are saved searches to run.
- Preview deployments have no model ids, on purpose: a contributor's PR preview should
  not be able to spend the project's model budget.

## Next
1. Add a card to the Vercel account to unlock AI Gateway free credit, then re-test a
   live tailoring pass. Nothing else blocks the AI features.
2. Watch the $10 cap during the first round of real feedback; the app's own per-IP
   limiter does not hold across serverless invocations, and Hobby has no custom
   Firewall rate-limit rules, so the budget is the only hard stop.
3. Phase 2 for 24/7: sign-in + DB for saved searches, seen jobs and the tracker; daily
   email digest; then a durable per-user workflow with approval before anything is sent.

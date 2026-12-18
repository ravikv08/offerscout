# OfferScout (formerly SoleilRise Job Copilot)

Decided 2026-12-17: name **OfferScout** (offerscout.ai unregistered on that date; trademark not checked). Hosted web app on Vercel instead of the Claude artifact, so anyone on LinkedIn can use it and it can run 24/7.

## Architecture
- Orchestrator (supervisor): plans, fans out to specialists in parallel, merges, ranks, streams progress (`runScout`, an async generator reused by UI and cron).
- Specialists: Greenhouse, Lever, Ashby, Workday agents (public ATS APIs); URL agent (any job link: ATS links, `?gh_jid=`, schema.org JSON-LD, LLM fallback); LinkedIn agent (search links + resolve a LinkedIn job to the company's own posting — never scrapes LinkedIn); Match agent (deterministic 0–100 score with reasons, dedupe); Tailor agent (LLM, SoleilRise prompt rules + code guardrails).
- Stack: Next.js 16, Vercel AI SDK 7 via AI Gateway (models set by env), zod, docx. Resume stays in the browser (localStorage); server stores nothing.

## Status (2026-12-17)
- 38 unit/regression tests pass (incl. real Greenhouse postings), typecheck and production build pass, API routes smoke-tested on a running server.
- Live API check in a real browser: 27/28 Greenhouse, Lever (Palantir), 14 Ashby, 9 Workday boards answer; removed Marqeta, Mistral, Spotify, Deel, Mercury; Plaid moved Lever→Ashby.
- Not yet done: full live run of the deployed app (the Vercel connector can't create projects on this account) and live LLM tailoring (needs model ids / AI Gateway).

## Next
1. Push to GitHub, import into Vercel, set OFFERSCOUT_MODEL_FAST / OFFERSCOUT_MODEL_SMART, add Firewall rate limits and an AI Gateway budget.
2. Run `npm run e2e` and a live tailoring pass on the preview URL.
3. Phase 2 for 24/7: sign-in + DB for saved searches and seen jobs, daily email digest, then a durable per-user workflow with approval before anything is sent.

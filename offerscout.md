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

## Status (2026-12-26)
- 76 unit/regression tests pass (incl. real Greenhouse postings), typecheck and production build pass.
- Live run in a real browser against real boards: 51 careers boards, 9,761 postings read, 6.6s, 10 matches at minScore 60 — top was OpenAI "Global Head of AI Transformation Academy" at 84 ($347K–$405K, 3 days old).
- The LinkedIn people searches and the tracker work with no AI key; tailoring, interview prep and offer help need one.
- No SoleilRise naming anywhere in either repo's code.
- Not yet done: deployment (so no cron, no live LLM run). The local dev server reports `ai: false` because no AI Gateway key is set locally.

## Known gaps
- **7 of 9 Workday boards didn't answer** on the live run. Workday's search endpoint is the least reliable of the four; worth re-checking the host list.
- The catalog is 51 boards. Widening it is the single highest-leverage change to match volume.
- Nothing persists server-side: the cron route scouts and throws the result away until there's a store.

## Next
1. Import into Vercel, set OFFERSCOUT_MODEL_FAST / OFFERSCOUT_MODEL_SMART, add Firewall rate limits and an AI Gateway budget.
2. Run `npm run e2e` and a live tailoring pass on the preview URL.
3. Phase 2 for 24/7: sign-in + DB for saved searches, seen jobs and the tracker; daily email digest; then a durable per-user workflow with approval before anything is sent.

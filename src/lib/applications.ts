/**
 * Application tracking.
 *
 * Pure functions over a list the browser owns — no server, no database, same promise as the resume.
 * A tracker that is only a list of what you sent is a diary; what makes it worth keeping open is
 * `needsAttention`, which answers the one question that actually moves a search forward: which of
 * these is going quiet, and what should I do about it today.
 */
import type { Job } from "./types";

/** Only the fields tracking needs, so both a scored result and a pasted job link can be tracked. */
export type Trackable = Pick<Job, "id" | "company" | "title" | "url" | "location"> & { score?: number };

/** The stages a real search moves through. Order matters: it is the funnel. */
export const STAGES = ["saved", "applied", "screen", "interviewing", "final", "offer", "rejected", "withdrawn"] as const;
export type AppStage = (typeof STAGES)[number];

export const STAGE_LABEL: Record<AppStage, string> = {
  saved: "Saved",
  applied: "Applied",
  screen: "Recruiter screen",
  interviewing: "Interviewing",
  final: "Final round",
  offer: "Offer",
  rejected: "Rejected",
  withdrawn: "Withdrawn",
};

/** Stages that are still alive. Everything else is a closed outcome. */
export const OPEN_STAGES: AppStage[] = ["saved", "applied", "screen", "interviewing", "final", "offer"];
/** The funnel, in order, for conversion rates. */
export const FUNNEL: AppStage[] = ["applied", "screen", "interviewing", "final", "offer"];

/** How long a stage can sit before it is worth a nudge. Early stages go quiet fastest. */
export const NUDGE_AFTER_DAYS: Partial<Record<AppStage, number>> = { applied: 10, screen: 7, interviewing: 7, final: 5, offer: 3 };

export interface TrackedApplication {
  /** The job id, so a job can only be tracked once. */
  id: string;
  company: string;
  title: string;
  url: string;
  location: string;
  /** Match score at the time it was tracked, when the scout found it. */
  score: number | null;
  stage: AppStage;
  /** ISO. Set when the stage first becomes `applied` or later. */
  appliedAt: string | null;
  updatedAt: string;
  notes: string;
  nextStep: { what: string; due: string } | null;
  history: { stage: AppStage; at: string }[];
}

const now = () => new Date().toISOString();

export function trackJob(list: TrackedApplication[], job: Trackable, stage: AppStage = "saved"): TrackedApplication[] {
  if (list.some((a) => a.id === job.id)) return list;
  const at = now();
  return [
    {
      id: job.id,
      company: job.company,
      title: job.title,
      url: job.url,
      location: job.location,
      score: typeof job.score === "number" ? job.score : null,
      stage,
      appliedAt: stage === "saved" ? null : at,
      updatedAt: at,
      notes: "",
      nextStep: null,
      history: [{ stage, at }],
    },
    ...list,
  ];
}

export function setStage(list: TrackedApplication[], id: string, stage: AppStage): TrackedApplication[] {
  const at = now();
  return list.map((a) => {
    if (a.id !== id || a.stage === stage) return a;
    return {
      ...a,
      stage,
      // The first move out of "saved" is the application date, whichever stage it lands in.
      appliedAt: a.appliedAt || (stage === "saved" ? null : at),
      updatedAt: at,
      history: [...a.history, { stage, at }],
    };
  });
}

export function update(list: TrackedApplication[], id: string, patch: Partial<Pick<TrackedApplication, "notes" | "nextStep">>): TrackedApplication[] {
  return list.map((a) => (a.id === id ? { ...a, ...patch, updatedAt: now() } : a));
}

export const remove = (list: TrackedApplication[], id: string) => list.filter((a) => a.id !== id);

export const daysSince = (iso: string | null, ref = Date.now()) => (iso ? Math.floor((ref - Date.parse(iso)) / 864e5) : null);

export interface Attention {
  app: TrackedApplication;
  reason: string;
  /** Sorts the list: what is overdue outranks what is merely quiet. */
  urgency: number;
}

/**
 * What to act on today: steps that are due, and applications that have gone quiet long enough that
 * a follow-up is the normal thing to do rather than a pushy one.
 */
export function needsAttention(list: TrackedApplication[], ref = Date.now()): Attention[] {
  const out: Attention[] = [];
  for (const app of list) {
    if (!OPEN_STAGES.includes(app.stage)) continue;
    if (app.nextStep) {
      const over = daysSince(app.nextStep.due, ref);
      if (over !== null && over >= 0) {
        out.push({ app, reason: over === 0 ? `Due today: ${app.nextStep.what}` : `${over} day${over === 1 ? "" : "s"} overdue: ${app.nextStep.what}`, urgency: 100 + over });
        continue;
      }
    }
    const limit = NUDGE_AFTER_DAYS[app.stage];
    const quiet = daysSince(app.updatedAt, ref);
    if (limit !== undefined && quiet !== null && quiet >= limit) {
      out.push({
        app,
        reason:
          app.stage === "saved"
            ? `Saved ${quiet} days ago and not applied to yet.`
            : `No movement for ${quiet} days since ${STAGE_LABEL[app.stage].toLowerCase()} — time for a follow-up.`,
        urgency: quiet - limit,
      });
    }
  }
  // "saved" has no nudge window by default, so surface long-stale saves too.
  for (const app of list) {
    if (app.stage !== "saved" || out.some((o) => o.app.id === app.id)) continue;
    const quiet = daysSince(app.updatedAt, ref);
    if (quiet !== null && quiet >= 7) out.push({ app, reason: `Saved ${quiet} days ago and not applied to yet.`, urgency: quiet - 7 });
  }
  return out.sort((a, b) => b.urgency - a.urgency);
}

export interface Summary {
  total: number;
  open: number;
  byStage: Record<AppStage, number>;
  /** Share of applications that got any human response (screen or beyond). */
  responseRate: number | null;
  /** Share of applications that reached an interview. */
  interviewRate: number | null;
  /** Stage-to-stage conversion through the funnel. */
  funnel: { stage: AppStage; reached: number; rate: number | null }[];
}

/** Anyone who ever reached `stage` or anything after it, including closed outcomes. */
export function everReached(app: TrackedApplication, stage: AppStage): boolean {
  const want = FUNNEL.indexOf(stage);
  if (want < 0) return false;
  return app.history.some((h) => FUNNEL.indexOf(h.stage) >= want);
}

export function summarise(list: TrackedApplication[]): Summary {
  const byStage = Object.fromEntries(STAGES.map((s) => [s, 0])) as Record<AppStage, number>;
  for (const a of list) byStage[a.stage]++;

  const applied = list.filter((a) => everReached(a, "applied"));
  const reached = (s: AppStage) => applied.filter((a) => everReached(a, s)).length;
  const rate = (n: number, d: number) => (d ? n / d : null);

  const funnel = FUNNEL.map((stage, i) => {
    const count = reached(stage);
    const prev = i === 0 ? applied.length : reached(FUNNEL[i - 1]);
    return { stage, reached: count, rate: i === 0 ? (applied.length ? 1 : null) : rate(count, prev) };
  });

  return {
    total: list.length,
    open: list.filter((a) => OPEN_STAGES.includes(a.stage)).length,
    byStage,
    responseRate: rate(reached("screen"), applied.length),
    interviewRate: rate(reached("interviewing"), applied.length),
    funnel,
  };
}

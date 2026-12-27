/**
 * The employer directory: who OfferScout searches, who you have applied to, and who to talk to.
 *
 * A note on what this deliberately does NOT have. The artifact this product grew out of rated
 * every employer for stability, upside and excitement and carried a hand-written note on each,
 * and it said plainly that those were one person's judgment from public reporting. Generating
 * those for all 51 companies would mean inventing assessments of real businesses and presenting
 * them as research, which is the one thing this product promises never to do. So the ratings are
 * replaced by two things that are true by construction: notes you write yourself, and counts
 * taken from your own tracker.
 */
import { COMPANIES } from "./companies";
import type { TrackedApplication } from "./applications";
import { everReached, OPEN_STAGES } from "./applications";
import type { Company, Sector, Stage } from "./types";

export const SECTOR_LABEL: Record<Sector, string> = {
  ai: "AI labs & apps", fintech: "Fintech & payments", data: "Data platforms",
  infra: "Dev & infra tools", bigtech: "Big tech", consumer: "Consumer", health: "Health", other: "Other",
};

export const STAGE_LABEL: Record<Stage, string> = {
  bigtech: "Big tech", public: "Public", late: "Late stage", growth: "Growth stage", early: "Early stage",
};

/** The public careers page for a board, so "Careers" opens the same list OfferScout reads. */
export function careersUrl(c: Company): string {
  switch (c.ats) {
    case "greenhouse": return `https://job-boards.greenhouse.io/${c.token}`;
    case "lever": return `https://jobs.lever.co/${c.token}`;
    case "ashby": return `https://jobs.ashbyhq.com/${c.token}`;
    case "workday": {
      // Tokens are stored as "tenant/wdN/site".
      const [tenant, wd, site] = c.token.split("/");
      return `https://${tenant}.${wd}.myworkdayjobs.com/${site}`;
    }
  }
}

/** Company names from a board carry suffixes the catalogue does not ("Stripe, Inc."). */
const norm = (s: string) => s.toLowerCase().replace(/[.,]/g, "").replace(/\s+(inc|llc|ltd|corp|co|technologies|labs)$/g, "").trim();
export const sameCompany = (a: string, b: string) => norm(a) === norm(b);

/** Everything you have ever tracked at this employer, newest first. */
export function applicationsAt(apps: TrackedApplication[], company: string): TrackedApplication[] {
  return apps.filter((a) => sameCompany(a.company, company)).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

/** "Big tech · Big tech" reads like a bug, so a company whose sector and stage share a label says it once. */
export function describeEmployer(c: Company): string {
  const sector = SECTOR_LABEL[c.sector], stage = STAGE_LABEL[c.stage];
  return sector === stage ? sector : `${sector} · ${stage}`;
}

export type EmployerFilter = { q: string; sector: Sector | "any"; stage: Stage | "any"; mine: boolean };
export const NO_FILTER: EmployerFilter = { q: "", sector: "any", stage: "any", mine: false };

export function filterEmployers(list: Company[], f: EmployerFilter, watch: string[]): Company[] {
  const q = f.q.trim().toLowerCase();
  return list.filter((c) =>
    (f.sector === "any" || c.sector === f.sector) &&
    (f.stage === "any" || c.stage === f.stage) &&
    (!q || c.name.toLowerCase().includes(q)) &&
    (!f.mine || watch.includes(c.name)));
}

/**
 * Day of the year in the reader's own timezone, so the picks are the same all day and turn over
 * at local midnight. Both ends must be local dates: subtracting a local year-start from an
 * absolute timestamp made the slate change partway through the day for anyone not on UTC.
 * Math.round rather than floor, so a DST hour does not shift the count.
 */
export function dayIndex(date: Date): number {
  const start = new Date(date.getFullYear(), 0, 0).getTime();
  const midnight = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  return Math.round((midnight - start) / 864e5);
}

export type DailyPick = { slot: string; company: Company; mine: boolean };

const ESTABLISHED = (c: Company) => c.stage === "bigtech" || c.stage === "public";
const GROWING = (c: Company) => c.stage === "late" || c.stage === "growth" || c.stage === "early";
const FINTECH = (c: Company) => c.sector === "fintech";

/**
 * Five employers a day: two established, two still growing, one fintech. The mix is the point —
 * applying only to the exciting startups or only to the safe public companies is how a search
 * stalls. Your own list comes first when you have one.
 *
 * `shift` lets the user ask for different picks without waiting for tomorrow.
 */
export function todaysPicks(all: Company[], watch: string[], date = new Date(), shift = 0): DailyPick[] {
  const i = dayIndex(date) + shift;
  const at = (arr: Company[], k: number) => (arr.length ? arr[((k % arr.length) + arr.length) % arr.length] : null);

  const mine = all.filter((c) => watch.includes(c.name));
  const picks: DailyPick[] = [];
  const seen = new Set<string>();
  const add = (slot: string, c: Company | null, isMine: boolean) => {
    if (!c || seen.has(c.name)) return;
    seen.add(c.name);
    picks.push({ slot, company: c, mine: isMine });
  };

  // A list of five or more is enough on its own; a shorter one leads and the rest tops it up.
  if (mine.length) for (let k = 0; k < Math.min(5, mine.length); k++) add("On your list", at(mine, i * 5 + k), true);

  for (let k = 0; picks.length < 5 && k < all.length; k++) {
    add("Established", at(all.filter(ESTABLISHED), i * 2 + k), false);
    if (picks.length < 5) add("Still growing", at(all.filter(GROWING), i * 2 + k), false);
    if (picks.length < 5 && k === 0) add("Fintech", at(all.filter(FINTECH), i + k), false);
  }
  return picks.slice(0, 5);
}

/** What the directory header reports, all of it counted rather than asserted. */
export function summarise(all: Company[], watch: string[], apps: TrackedApplication[]) {
  // "Applied to" reads the history, not the current stage, so a rejection still counts as applied.
  const applied = new Set(apps.filter((a) => everReached(a, "applied")).map((a) => norm(a.company)));
  const open = new Set(apps.filter((a) => OPEN_STAGES.includes(a.stage)).map((a) => norm(a.company)));
  return {
    searched: all.length,
    mine: watch.length,
    appliedTo: all.filter((c) => applied.has(norm(c.name))).length,
    openAt: all.filter((c) => open.has(norm(c.name))).length,
  };
}

export const EMPLOYERS: Company[] = [...COMPANIES].sort((a, b) => a.name.localeCompare(b.name));

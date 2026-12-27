import { describe, expect, it } from "vitest";
import { trackJob, setStage, type TrackedApplication } from "../src/lib/applications";
import {
  applicationsAt, careersUrl, dayIndex, describeEmployer, EMPLOYERS, filterEmployers, NO_FILTER,
  sameCompany, summarise, todaysPicks,
} from "../src/lib/employers";
import type { Company } from "../src/lib/types";

const co = (name: string, sector: Company["sector"], stage: Company["stage"]): Company =>
  ({ name, ats: "greenhouse", token: name.toLowerCase(), sector, stage });

const SAMPLE: Company[] = [
  co("Alpha", "bigtech", "bigtech"), co("Bravo", "data", "public"), co("Charlie", "ai", "growth"),
  co("Delta", "infra", "late"), co("Echo", "fintech", "public"), co("Foxtrot", "fintech", "growth"),
  co("Golf", "consumer", "public"), co("Hotel", "ai", "late"),
];

const job = (id: string, company: string) => ({ id, company, title: "Head of Data", url: `https://x/${id}`, location: "Remote" });

describe("careers links", () => {
  it("builds the public board page for each ATS", () => {
    expect(careersUrl(co("A", "ai", "late"))).toBe("https://job-boards.greenhouse.io/a");
    expect(careersUrl({ ...co("A", "ai", "late"), ats: "lever", token: "acme" })).toBe("https://jobs.lever.co/acme");
    expect(careersUrl({ ...co("A", "ai", "late"), ats: "ashby", token: "acme" })).toBe("https://jobs.ashbyhq.com/acme");
  });

  it("reassembles a Workday tenant token into its careers host", () => {
    const wd = { ...co("Capital One", "fintech", "public"), ats: "workday" as const, token: "capitalone/wd12/Capital_One" };
    expect(careersUrl(wd)).toBe("https://capitalone.wd12.myworkdayjobs.com/Capital_One");
  });

  it("gives every catalogued employer a usable link", () => {
    for (const c of EMPLOYERS) expect(careersUrl(c)).toMatch(/^https:\/\/[a-z0-9.-]+\//i);
  });
});

describe("matching a board's company name to the catalogue", () => {
  it("ignores the suffixes boards add", () => {
    expect(sameCompany("Stripe, Inc.", "Stripe")).toBe(true);
    expect(sameCompany("Ramp", "ramp")).toBe(true);
  });

  it("does not collapse genuinely different employers", () => {
    expect(sameCompany("Scale AI", "Scale")).toBe(false);
    expect(sameCompany("Stripe", "Stripes")).toBe(false);
  });
});

describe("filters", () => {
  it("returns everything by default", () => {
    expect(filterEmployers(SAMPLE, NO_FILTER, [])).toHaveLength(SAMPLE.length);
  });

  it("narrows by sector, stage and name together", () => {
    expect(filterEmployers(SAMPLE, { ...NO_FILTER, sector: "fintech" }, [])).toHaveLength(2);
    expect(filterEmployers(SAMPLE, { ...NO_FILTER, stage: "public" }, [])).toHaveLength(3);
    expect(filterEmployers(SAMPLE, { ...NO_FILTER, sector: "fintech", stage: "growth" }, [])).toEqual([SAMPLE[5]]);
    expect(filterEmployers(SAMPLE, { ...NO_FILTER, q: "ra" }, []).map((c) => c.name)).toEqual(["Bravo"]);
  });

  it("shows only your list when you ask for it", () => {
    expect(filterEmployers(SAMPLE, { ...NO_FILTER, mine: true }, ["Delta", "Golf"]).map((c) => c.name)).toEqual(["Delta", "Golf"]);
  });
});

describe("today's five", () => {
  // Local, not UTC: "today" is the reader's day, and two UTC instants can straddle it.
  const day = new Date(2026, 11, 27, 9, 0);

  it("picks five, with no employer twice", () => {
    const picks = todaysPicks(SAMPLE, [], day);
    expect(picks).toHaveLength(5);
    expect(new Set(picks.map((p) => p.company.name)).size).toBe(5);
  });

  it("is the same all day and different tomorrow", () => {
    const names = (d: Date) => todaysPicks(SAMPLE, [], d).map((p) => p.company.name).join();
    expect(names(new Date(2026, 11, 27, 0, 1))).toBe(names(new Date(2026, 11, 27, 23, 59)));
    expect(names(day)).not.toBe(names(new Date(2026, 11, 28, 9, 0)));
  });

  it("mixes established with still-growing rather than one kind", () => {
    // The whole point of the slate: a day of only safe public companies, or only startups,
    // is the failure this replaces.
    const slots = new Set(todaysPicks(SAMPLE, [], day).map((p) => p.slot));
    expect(slots.size).toBeGreaterThan(1);
  });

  it("leads with your own list and tops it up when it is short", () => {
    const picks = todaysPicks(SAMPLE, ["Delta"], day);
    expect(picks[0]).toMatchObject({ company: { name: "Delta" }, mine: true });
    expect(picks).toHaveLength(5);
    expect(picks.filter((p) => p.mine)).toHaveLength(1);
  });

  it("uses your list alone once it has five", () => {
    const watch = ["Alpha", "Bravo", "Charlie", "Delta", "Echo"];
    const picks = todaysPicks(SAMPLE, watch, day);
    expect(picks.every((p) => p.mine)).toBe(true);
    expect(picks.map((p) => p.company.name).sort()).toEqual([...watch].sort());
  });

  it("gives a different slate when you ask for different picks", () => {
    const a = todaysPicks(SAMPLE, [], day, 0).map((p) => p.company.name).join();
    expect(todaysPicks(SAMPLE, [], day, 1).map((p) => p.company.name).join()).not.toBe(a);
  });

  it("survives a catalogue too small to fill every slot", () => {
    expect(todaysPicks([SAMPLE[0], SAMPLE[1]], [], day)).toHaveLength(2);
    expect(todaysPicks([], [], day)).toEqual([]);
  });

  it("counts the day from the year, not from the epoch", () => {
    expect(dayIndex(new Date(2026, 0, 1, 12, 0))).toBe(1);
    expect(dayIndex(new Date(2026, 11, 31, 12, 0))).toBe(365);
  });
});

describe("cross-referencing the tracker", () => {
  const withApps = (): TrackedApplication[] => {
    let list = trackJob([], job("1", "Echo"), "saved");
    list = trackJob(list, job("2", "Echo, Inc."), "saved");
    list = setStage(list, "2", "applied");
    list = trackJob(list, job("3", "Delta"), "saved");
    list = setStage(list, "3", "applied");
    list = setStage(list, "3", "rejected");
    return list;
  };

  it("gathers every application at an employer, suffixes and all", () => {
    expect(applicationsAt(withApps(), "Echo").map((a) => a.id).sort()).toEqual(["1", "2"]);
  });

  it("counts an employer as applied-to even after a rejection", () => {
    // Reading the current stage instead of the history would quietly undercount the search.
    const s = summarise(SAMPLE, [], withApps());
    expect(s.appliedTo).toBe(2);
    expect(s.openAt).toBe(1);
  });

  it("does not count a job you only saved as applied", () => {
    const saved = trackJob([], job("9", "Alpha"), "saved");
    expect(summarise(SAMPLE, [], saved).appliedTo).toBe(0);
    expect(summarise(SAMPLE, [], saved).openAt).toBe(1);
  });

  it("reports the catalogue size and your list", () => {
    expect(summarise(SAMPLE, ["Delta"], [])).toMatchObject({ searched: 8, mine: 1, appliedTo: 0, openAt: 0 });
  });
});

describe("how an employer is described", () => {
  it("says a shared label once", () => {
    // Adobe is sector "bigtech" at stage "bigtech"; "Big tech · Big tech" looks like a bug.
    expect(describeEmployer(co("Adobe", "bigtech", "bigtech"))).toBe("Big tech");
  });

  it("keeps both when they differ", () => {
    expect(describeEmployer(co("Ramp", "fintech", "late"))).toBe("Fintech & payments · Late stage");
  });
});

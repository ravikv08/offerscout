import { describe, expect, it } from "vitest";
import fx from "./fixtures/live-greenhouse-2026-12-17.json";
import { scoreJob } from "../src/lib/agents/match";
import { parseJobUrl } from "../src/lib/agents/url";
import { workdayLocation } from "../src/lib/agents/sources/workday";
import { workTypeOf } from "../src/lib/roles";
import { job } from "./helpers";

const now = Date.parse(fx.now);
const run = (roles: string[], hours: number, location: "us" | "bay" | "remote" = "us") =>
  fx.jobs
    .map(([company, title, loc, posted]) => scoreJob(job({ company, title, location: loc, postedAt: posted, workType: workTypeOf(loc) }), { roles, location, hours, now }))
    .filter((j): j is NonNullable<typeof j> => !!j);

describe("match agent on real postings (Greenhouse, 2026-12-17)", () => {
  const roles = ["AI Architect", "Director of AI", "Data Architect"];
  const kept = run(roles, 24 * 60).map((j) => j.title); // last 60 days

  it("keeps fresh US architect roles", () => {
    expect(kept).toContain("Applied AI Architect, Technology Partnerships");
    expect(kept).toContain("Manager, Delivery Solutions Architect - Financial Services"); // US states written out
  });
  it("drops sales, marketing, finance and data-center operations titles that only share a keyword", () => {
    for (const t of ["AI Sales Director", "Product Finance Director, AI Products & GPU Investment Strategy", "Principal Campaign Marketing Manager, Integrated Campaigns", "Area Lead, Data Center Security (Texas West)", "Data Center Energy Lead"])
      expect(kept).not.toContain(t);
  });
  it("drops non-US postings, including remote-in-another-country", () => {
    for (const t of ["Applied AI Architect", "Delivery Solutions Architect", "Lead Solutions Architect - Generative AI (EMEA Emerging DNB)", "Manager, Applied AI Architects Startups EMEA (New Business)"])
      expect(run(roles, 1e6).filter((j) => j.title === t && !/United States/.test(j.location)).length).toBe(0);
  });
  it("respects the posted window", () => {
    expect(run(roles, 1e6).map((j) => j.title)).toContain("Applied AI Architect, Industries");
    expect(kept).not.toContain("Applied AI Architect, Industries"); // posted in 2024
    expect(run(roles, 360).map((j) => j.title)).toEqual(["Manager, Delivery Solutions Architect - Financial Services"]); // only the Dec 3 posting is within 15 days
  });
  it("Bay Area preference keeps SF roles and drops other-state onsite roles", () => {
    const bay = run(roles, 24 * 60, "bay").map((j) => j.title);
    expect(bay).toContain("Applied AI Architect, Technology Partnerships");
    expect(bay).not.toContain("Manager, Delivery Solutions Architect - Financial Services");
  });
});

describe("live formats", () => {
  it("reads Greenhouse links on company domains (?gh_jid=)", () => {
    expect(parseJobUrl("https://stripe.com/jobs/search?gh_jid=8138044")).toEqual({ kind: "ats", ats: "greenhouse", token: "stripe", id: "8138044" });
    expect(parseJobUrl("https://www.databricks.com/company/careers/x?gh_jid=8933544002")).toMatchObject({ token: "databricks" });
  });
  it("names the first location of multi-location Workday postings", () => {
    expect(workdayLocation({ locationsText: "4 Locations", externalPath: "/job/California---San-Francisco/Head-of-TPM_JR371863-1" })).toBe("4 Locations (incl. California - San Francisco)");
    expect(workdayLocation({ locationsText: "US, CA, Santa Clara", externalPath: "/job/x/y" })).toBe("US, CA, Santa Clara");
  });
  it("prefers the ATS workplace field over location words", () => {
    expect(workTypeOf("New York, NY (HQ); Remote", "Hybrid")).toBe("hybrid");
  });
});

import { describe, expect, it } from "vitest";
import { dedupe, scoreJob, termsIn } from "../src/lib/agents/match";
import { locationInfo, locationOk, seniorityOf, titleMatchesRole } from "../src/lib/roles";
import { htmlToText } from "../src/lib/text";
import { workdayPostedToIso } from "../src/lib/agents/sources/workday";
import { hoursAgo, job } from "./helpers";

const opts = { roles: ["Director of Data", "AI Architect"], location: "us" as const, hours: 168 };

describe("roles and locations", () => {
  it("matches titles word-for-word in any order, with synonyms", () => {
    expect(titleMatchesRole("Director, Data Engineering", "Director of Data")).toBe(true);
    expect(titleMatchesRole("Senior AI/ML Architect", "AI Architect")).toBe(true);
    expect(titleMatchesRole("Director of Sales", "Director of Data")).toBe(false);
  });
  it("reads seniority", () => {
    expect(seniorityOf("Principal ML Engineer")).toBe("director");
    expect(seniorityOf("Sr. Data Engineer")).toBe("senior");
    expect(seniorityOf("Data Engineer")).toBe("mid");
  });
  it("keeps US, Bay Area and remote; drops non-US", () => {
    expect(locationOk(locationInfo("Austin, TX", "onsite"), "us", "Austin, TX")).toBe(true);
    expect(locationOk(locationInfo("London, UK", "onsite"), "us", "London, UK")).toBe(false);
    expect(locationOk(locationInfo("London, UK; New York, NY", "onsite"), "us", "London, UK; New York, NY")).toBe(true);
    expect(locationOk(locationInfo("Seattle, WA", "onsite"), "bay", "Seattle, WA")).toBe(false);
    expect(locationOk(locationInfo("Remote - US", "remote"), "bay", "Remote - US")).toBe(true);
    expect(locationOk(locationInfo("Palo Alto, CA", "onsite"), "remote", "Palo Alto, CA")).toBe(false);
  });
  it("decodes Greenhouse's escaped HTML to text", () => {
    expect(htmlToText("&lt;p&gt;Build &amp;amp; ship&lt;/p&gt;&lt;ul&gt;&lt;li&gt;Python&lt;/li&gt;&lt;/ul&gt;")).toBe("Build & ship\n• Python");
  });
  it("turns Workday 'Posted N Days Ago' into dates", () => {
    const now = Date.parse("2026-12-17T12:00:00Z");
    expect(workdayPostedToIso("Posted Today", now)).toBe("2026-12-17T12:00:00.000Z");
    expect(workdayPostedToIso("Posted 3 Days Ago", now)).toBe("2026-12-14T12:00:00.000Z");
    expect(workdayPostedToIso("Posted 30+ Days Ago", now)!.startsWith("2026-11-16")).toBe(true);
    expect(workdayPostedToIso(undefined, now)).toBeNull();
  });
});

describe("match agent", () => {
  it("scores a strong match high and explains why", () => {
    const s = scoreJob(job({ title: "Director of Data Platform", postedAt: hoursAgo(3) }), opts)!;
    expect(s.score).toBeGreaterThanOrEqual(80);
    expect(s.matchedRole).toBe("Director of Data");
    expect(s.reasons.join(" ")).toMatch(/Bay Area/);
  });
  it("filters out excluded titles, old postings and non-US roles", () => {
    expect(scoreJob(job({ title: "Director of Data Sales" }), opts)).toBeNull();
    expect(scoreJob(job({ title: "Director of Data", postedAt: hoursAgo(500) }), opts)).toBeNull();
    expect(scoreJob(job({ title: "Director of Data", location: "Berlin, Germany" }), opts)).toBeNull();
    expect(scoreJob(job({ title: "Office Manager" }), opts)).toBeNull();
  });
  it("compares skills when a resume and description are present", () => {
    const description = "We need Python, SQL, Snowflake, Kafka and Kubernetes experience. You will own the data roadmap.";
    const withResume = scoreJob(job({ title: "Director of Data", description }), { ...opts, resumeText: "Python SQL Snowflake roadmap" })!;
    expect(withResume.reasons.join(" ")).toMatch(/covers 4 of 6 skills/);
    expect(withResume.reasons.join(" ")).toMatch(/Not on your resume: kubernetes, kafka/);
    expect(termsIn("Go-to-market")).not.toContain("go");
  });
  it("merges the same role posted twice and keeps the richer copy", () => {
    const a = scoreJob(job({ title: "AI Architect", company: "Acme Inc", url: "https://a", description: "" }), opts)!;
    const b = scoreJob(job({ title: "AI Architect", company: "Acme", url: "https://b", description: "long description here", location: "Remote - US", workType: "remote" }), opts)!;
    const { jobs, merged } = dedupe([a, b]);
    expect(merged).toBe(1);
    expect(jobs).toHaveLength(1);
    expect(jobs[0].url).toBe("https://b");
    expect(jobs[0].alsoAt).toEqual(["https://a"]);
  });
});

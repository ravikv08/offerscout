import { describe, expect, it } from "vitest";
import { jobPostingFromJsonLd, parseJobUrl } from "../src/lib/agents/url";
import { parseLinkedInSlug, linkedInSearchLinks } from "../src/lib/agents/linkedin";

describe("URL agent: link routing", () => {
  it("recognises Greenhouse links (old and new hosts, embed form)", () => {
    expect(parseJobUrl("https://boards.greenhouse.io/stripe/jobs/6012345")).toEqual({ kind: "ats", ats: "greenhouse", token: "stripe", id: "6012345" });
    expect(parseJobUrl("https://job-boards.greenhouse.io/anthropic/jobs/4567890?gh_src=x")).toEqual({ kind: "ats", ats: "greenhouse", token: "anthropic", id: "4567890" });
    expect(parseJobUrl("https://boards.greenhouse.io/embed/job_app?for=figma&token=555")).toEqual({ kind: "ats", ats: "greenhouse", token: "figma", id: "555" });
  });
  it("recognises Lever, Ashby and Workday links", () => {
    expect(parseJobUrl("https://jobs.lever.co/plaid/0b1c-22/apply")).toMatchObject({ ats: "lever", token: "plaid", id: "0b1c-22" });
    expect(parseJobUrl("https://jobs.ashbyhq.com/openai/abc-123")).toMatchObject({ ats: "ashby", token: "openai", id: "abc-123" });
    expect(parseJobUrl("https://nvidia.wd5.myworkdayjobs.com/en-US/NVIDIAExternalCareerSite/job/US-CA-Santa-Clara/Director-AI_JR2001")).toEqual({
      kind: "ats", ats: "workday", token: "nvidia/wd5/NVIDIAExternalCareerSite", id: "/job/US-CA-Santa-Clara/Director-AI_JR2001",
    });
  });
  it("sends LinkedIn links to the LinkedIn agent with the id and slug", () => {
    expect(parseJobUrl("https://www.linkedin.com/jobs/view/director-of-ai-at-stripe-4012345678/")).toEqual({ kind: "linkedin", jobId: "4012345678", slug: "director-of-ai-at-stripe" });
    expect(parseJobUrl("https://www.linkedin.com/jobs/search/?currentJobId=4099999999")).toMatchObject({ kind: "linkedin", jobId: "4099999999" });
  });
  it("treats anything else as a web page and rejects non-links", () => {
    expect(parseJobUrl("https://careers.example.com/jobs/42")).toEqual({ kind: "web", url: "https://careers.example.com/jobs/42" });
    expect(() => parseJobUrl("not a url")).toThrow(/full address/);
  });
});

describe("URL agent: schema.org JobPosting", () => {
  it("reads title, company, location, salary and description from JSON-LD", () => {
    const html = `<html><script type="application/ld+json">${JSON.stringify({
      "@context": "https://schema.org", "@type": "JobPosting", title: "Head of Data", datePosted: "2026-12-10",
      hiringOrganization: { name: "Acme Bank" }, jobLocation: { address: { addressLocality: "New York", addressRegion: "NY", addressCountry: "US" } },
      baseSalary: { currency: "USD", value: { minValue: 220000, maxValue: 280000 } },
      description: "<p>Lead the data team.</p><ul><li>10+ years of experience</li></ul>",
    })}</script></html>`;
    const j = jobPostingFromJsonLd(html, "https://acme.example/jobs/1")!;
    expect(j.title).toBe("Head of Data");
    expect(j.company).toBe("Acme Bank");
    expect(j.location).toBe("New York, NY, US");
    expect(j.salary).toBe("USD 220,000–280,000");
    expect(j.description).toContain("• 10+ years of experience");
  });
  it("returns null when the page has no JobPosting", () => {
    expect(jobPostingFromJsonLd(`<script type="application/ld+json">{"@type":"Organization"}</script>`, "https://x.y")).toBeNull();
  });
});

describe("LinkedIn agent", () => {
  it("parses title and company from a LinkedIn job slug", () => {
    expect(parseLinkedInSlug("senior-director-data-platform-at-capital-one")).toEqual({ title: "senior director data platform", company: "capital one" });
    expect(parseLinkedInSlug("no-company-here")).toBeNull();
  });
  it("builds search links filtered by date, level and location", () => {
    const [l] = linkedInSearchLinks(["Head of AI"], "remote", 24);
    const u = new URL(l.url);
    expect(u.searchParams.get("keywords")).toBe("Head of AI");
    expect(u.searchParams.get("f_TPR")).toBe("r86400");
    expect(u.searchParams.get("f_WT")).toBe("2");
    expect(u.searchParams.get("f_E")).toBe("5,6");
  });
});

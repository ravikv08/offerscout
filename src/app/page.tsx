"use client";
import { useEffect, useState } from "react";
import { Applications } from "@/components/Applications";
import { Employers } from "@/components/Employers";
import { Interview } from "@/components/Interview";
import { JobLink } from "@/components/JobLink";
import { Negotiate } from "@/components/Negotiate";
import { Outreach } from "@/components/Outreach";
import { ResumePanel } from "@/components/ResumePanel";
import { Scout } from "@/components/Scout";
import { useLocal } from "@/components/store";
import { Tailor } from "@/components/Tailor";
import { type TrackedApplication, trackJob } from "@/lib/applications";
import type { Job, Resume } from "@/lib/types";

type Tab = "scout" | "link" | "resume" | "tailor" | "interview" | "outreach" | "offer" | "employers" | "tracker";

/** Tabs that act on the job you picked, so they stay disabled until there is one. */
const NEEDS_JOB: Tab[] = ["tailor", "interview", "outreach", "offer"];

export default function Home() {
  const [tab, setTab] = useState<Tab>("scout");
  const [resumeText, setResumeText] = useLocal("resumeText", "");
  const [resume, setResume] = useLocal<Resume | null>("resume", null);
  const [facts, setFacts] = useLocal("facts", "");
  const [job, setJob] = useLocal<Job | null>("job", null);
  const [apps, setApps] = useLocal<TrackedApplication[]>("applications", []);
  const [watch, setWatch] = useLocal<string[]>("watch", []);
  const [ai, setAi] = useState<boolean | null>(null);

  useEffect(() => {
    fetch("/api/health").then((r) => r.json()).then((h) => setAi(!!h.ai)).catch(() => setAi(false));
  }, []);

  const pick = (j: Job) => {
    setJob(j);
    setTab("tailor");
  };

  const tracked = !!job && apps.some((a) => a.id === job.id);
  const goToResume = () => setTab("resume");

  // Names follow the artifact's own nav where the two line up; the four agents that
  // did not exist there keep their own.
  const TABS: [Tab, string][] = [
    ["scout", "Find Jobs"],
    ["link", "Job Link"],
    ["resume", resume ? "My Profile ✓" : "My Profile"],
    ["tailor", "Resume Studio"],
    ["interview", "Interview"],
    ["outreach", "Outreach"],
    ["offer", "Offer"],
    ["employers", watch.length ? `Employers (${watch.length})` : "Employers"],
    ["tracker", apps.length ? `My Applications (${apps.length})` : "My Applications"],
  ];

  return (
    <>
      <div className="bar">
        <div className="bar-in">
          <div className="brand">
            <span className="sun" aria-hidden />
            <span className="bname">
              <span>Offer<em>Scout</em></span>
              <small>AI job scout</small>
            </span>
          </div>
          <nav className="tabs" role="tablist" aria-label="Views">
            {TABS.map(([id, label]) => (
              <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)} disabled={NEEDS_JOB.includes(id) && !job}>{label}</button>
            ))}
          </nav>
        </div>
      </div>

      <main className="wrap">
        {/* Landing view only. Repeating it above every panel pushed the actual work
            below the fold on each tab. */}
        {tab === "scout" && (
          <div className="hero">
            <h1>Fresh roles that fit you, and everything after you apply.</h1>
            <p>OfferScout&apos;s agents read company careers boards directly, score every role against your resume, tailor it truthfully, then prepare you for the interview and the offer.</p>
          </div>
        )}
        {ai === false && <div className="notice" style={{ marginBottom: 16 }}>AI features are off on this server: search, scoring and the people searches work; tailoring, interview prep and offer help need an AI key.</div>}

        {job && NEEDS_JOB.includes(tab) && (
          <div className="working">
            <span className="small muted">Working on <strong>{job.title}</strong> at {job.company}</span>
            <button className="btn" disabled={tracked} onClick={() => setApps(trackJob(apps, job))}>
              {tracked ? "Tracked ✓" : "Track this job"}
            </button>
          </div>
        )}

        {tab === "scout" && <Scout resumeText={resumeText} onTailor={pick} />}
        {tab === "link" && <JobLink onJob={pick} />}
        {tab === "resume" && <ResumePanel text={resumeText} resume={resume} facts={facts} onChange={(v) => { setResumeText(v.text); setResume(v.resume); }} onFacts={setFacts} />}
        {tab === "tailor" && job && <Tailor key={job.id} job={job} resume={resume} facts={facts} goToResume={goToResume} />}
        {tab === "interview" && job && <Interview key={job.id} job={job} resume={resume} facts={facts} goToResume={goToResume} />}
        {tab === "outreach" && job && <Outreach key={job.id} job={job} resume={resume} facts={facts} />}
        {tab === "offer" && job && <Negotiate key={job.id} job={job} resume={resume} goToResume={goToResume} />}
        {tab === "employers" && <Employers apps={apps} watch={watch} setWatch={setWatch} />}
        {tab === "tracker" && <Applications list={apps} setList={setApps} />}

        <footer>OfferScout reads public job boards (Greenhouse, Lever, Ashby, Workday). Your resume and your tracker stay in your browser. Always review anything here before you send it.</footer>
      </main>
    </>
  );
}

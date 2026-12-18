"use client";
import { useEffect, useState } from "react";
import { JobLink } from "@/components/JobLink";
import { ResumePanel } from "@/components/ResumePanel";
import { Scout } from "@/components/Scout";
import { useLocal } from "@/components/store";
import { Tailor } from "@/components/Tailor";
import type { Job, Resume } from "@/lib/types";

type Tab = "scout" | "link" | "resume" | "tailor";

export default function Home() {
  const [tab, setTab] = useState<Tab>("scout");
  const [resumeText, setResumeText] = useLocal("resumeText", "");
  const [resume, setResume] = useLocal<Resume | null>("resume", null);
  const [facts, setFacts] = useLocal("facts", "");
  const [job, setJob] = useLocal<Job | null>("job", null);
  const [ai, setAi] = useState<boolean | null>(null);

  useEffect(() => {
    fetch("/api/health").then((r) => r.json()).then((h) => setAi(!!h.ai)).catch(() => setAi(false));
  }, []);

  const pick = (j: Job) => {
    setJob(j);
    setTab("tailor");
  };

  return (
    <main className="wrap">
      <header className="top">
        <div className="logo"><span className="logo-mark" aria-hidden>◎</span>OfferScout</div>
        <span className="tag">Your AI job scout</span>
      </header>
      <div className="hero">
        <h1>Fresh roles that fit you, and a resume tailored for each.</h1>
        <p>OfferScout&apos;s agents read company careers boards directly, score every role against your resume, and rewrite your resume truthfully for the jobs you pick.</p>
      </div>
      {ai === false && <div className="notice" style={{ marginBottom: 14 }}>AI features are off on this server: search and scoring work; resume tailoring and goal planning need an AI key.</div>}
      <nav className="tabs" role="tablist">
        {([["scout", "Find jobs"], ["link", "Job link"], ["resume", resume ? "Resume ✓" : "Resume"], ["tailor", "Tailor"]] as [Tab, string][]).map(([id, label]) => (
          <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)} disabled={id === "tailor" && !job}>{label}</button>
        ))}
      </nav>
      {tab === "scout" && <Scout resumeText={resumeText} onTailor={pick} />}
      {tab === "link" && <JobLink onJob={pick} />}
      {tab === "resume" && <ResumePanel text={resumeText} resume={resume} facts={facts} onChange={(v) => { setResumeText(v.text); setResume(v.resume); }} onFacts={setFacts} />}
      {tab === "tailor" && job && <Tailor key={job.id} job={job} resume={resume} facts={facts} goToResume={() => setTab("resume")} />}
      <footer>OfferScout reads public job boards (Greenhouse, Lever, Ashby, Workday). Your resume stays in your browser. Always review a tailored resume before you send it.</footer>
    </main>
  );
}

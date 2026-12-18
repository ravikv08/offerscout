"use client";
import { useState } from "react";
import type { TailorResult } from "@/lib/agents/tailor";
import type { Job, Resume } from "@/lib/types";

interface Props {
  job: Job;
  resume: Resume | null;
  facts: string;
  goToResume: () => void;
}

export function Tailor({ job, resume, facts, goToResume }: Props) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [r, setR] = useState<TailorResult | null>(null);

  async function run() {
    setBusy(true);
    setErr("");
    try {
      const res = await fetch("/api/tailor", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ resume, job, facts }) });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error);
      setR(j);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function download() {
    if (!r) return;
    const res = await fetch("/api/resume/docx", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ resume: r.resume, filename: `${r.resume.name} - ${job.company}.docx` }) });
    const blob = await res.blob();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${r.resume.name} - ${job.company}.docx`.replace(/[^\w .-]/g, "_");
    a.click();
    URL.revokeObjectURL(a.href);
  }

  const changed = (i: number, b: string) => !!resume && !resume.experience[i]?.bullets.includes(b);

  return (
    <div className="stack">
      <section className="card stack">
        <div>
          <strong>{job.title}</strong>
          <div className="muted small">{job.company} · {job.location || "Location not listed"} {job.url && <> · <a href={job.url} target="_blank" rel="noopener noreferrer">posting ↗</a></>}</div>
        </div>
        {!resume ? (
          <div className="notice">Add your resume first. <button className="btn" onClick={goToResume}>Go to Resume</button></div>
        ) : !job.description ? (
          <div className="notice">This listing didn&apos;t include the description. Open the posting, then paste its link in the Job link tab.</div>
        ) : (
          <div className="row">
            <button className="btn primary" disabled={busy} onClick={run}>{busy ? "Tailoring (about 30 seconds)…" : r ? "Tailor again" : "Tailor my resume"}</button>
            <span className="small muted">Minimal, truthful edits. Nothing is invented: new numbers and buzzwords are rejected automatically.</span>
          </div>
        )}
        {err && <div className="notice err">{err}</div>}
      </section>

      {r && (
        <>
          <section className="card stack">
            <div className="row" style={{ gap: 24 }}>
              <div><div className="small muted">Fit before</div><div style={{ fontSize: 28, fontWeight: 750 }}>{r.scoreBefore}</div></div>
              <div><div className="small muted">Fit after</div><div style={{ fontSize: 28, fontWeight: 750, color: "var(--good)" }}>{r.scoreAfter}</div></div>
              <div style={{ flex: 1, minWidth: 220 }}>{r.analysis.verdict}</div>
              <button className="btn primary" onClick={download}>Download .docx</button>
            </div>
            <div className="kw">
              {r.keywordCoverage.map((k) => <span key={k.term} className={`pill ${k.after ? "good" : k.importance === "required" ? "bad" : "mid"}`} title={k.before ? "already on your resume" : k.after ? "added through truthful edits" : "missing"}>{k.after ? "✓" : "✗"} {k.term}</span>)}
            </div>
          </section>

          {(r.analysis.gaps.length > 0 || r.analysis.confirm.length > 0 || r.fixes.length > 0) && (
            <section className="card stack">
              {r.analysis.gaps.length > 0 && <div><strong>Gaps</strong> <span className="small muted">(not claimed — prepare to address them)</span><ul className="small">{r.analysis.gaps.map((g) => <li key={g}>{g}</li>)}</ul></div>}
              {r.analysis.confirm.length > 0 && <div><strong>Questions for you</strong> <span className="small muted">(if true, add them to Facts you&apos;ve confirmed and tailor again)</span><ul className="small">{r.analysis.confirm.map((g) => <li key={g}>{g}</li>)}</ul></div>}
              {r.fixes.length > 0 && <div><strong>Guardrails applied</strong><ul className="small muted">{r.fixes.map((g, i) => <li key={i}>{g}</li>)}</ul></div>}
            </section>
          )}

          <section className="card stack">
            <strong>Tailored resume</strong>
            <div><strong>{r.resume.headline}</strong></div>
            <p style={{ margin: 0 }}>{r.resume.summary}</p>
            {r.resume.experience.map((e, i) => (
              <div key={i}>
                <div style={{ fontWeight: 650 }}>{e.company} | {e.title} <span className="muted small">{e.dates}</span></div>
                <ul className="small">{e.bullets.map((b, k) => <li key={k} className={changed(i, b) ? "changed" : ""}>{b}</li>)}</ul>
              </div>
            ))}
            <div className="small muted">Edited lines have a green bar.</div>
          </section>
        </>
      )}
    </div>
  );
}

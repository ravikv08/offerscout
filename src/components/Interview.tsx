"use client";
import { useState } from "react";
import type { InterviewResult } from "@/lib/agents/interview";
import type { Job, Resume } from "@/lib/types";

interface Props {
  job: Job;
  resume: Resume | null;
  facts: string;
  goToResume: () => void;
}

export function Interview({ job, resume, facts, goToResume }: Props) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [r, setR] = useState<InterviewResult | null>(null);

  async function run() {
    setBusy(true);
    setErr("");
    try {
      const res = await fetch("/api/interview", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ resume, job, facts }) });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error);
      setR(j);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="stack">
      <section className="card stack">
        <div>
          <strong>Interview prep</strong>
          <div className="muted small">{job.title} · {job.company}</div>
        </div>
        {!resume ? (
          <div className="notice">Add your resume first. <button className="btn" onClick={goToResume}>Go to Resume</button></div>
        ) : !job.description ? (
          <div className="notice">This listing didn&apos;t include the description. Open the posting, then paste its link in the Job link tab.</div>
        ) : (
          <div className="row">
            <button className="btn primary" disabled={busy} onClick={run}>{busy ? "Preparing (about 40 seconds)…" : r ? "Prepare again" : "Prepare me"}</button>
            <span className="small muted">Stories are built from your own bullets. Any story with a figure your resume doesn&apos;t state is removed, not shown.</span>
          </div>
        )}
        {err && <div className="notice err">{err}</div>}
      </section>

      {r && (
        <>
          {r.rejected.length > 0 && (
            <section className="card stack">
              <div><strong>Removed before you saw them</strong> <span className="small muted">(these would have been yours to defend in the room)</span></div>
              <ul className="small muted">{r.rejected.map((x, i) => <li key={i}><em>{x.question}</em> — {x.reason}</li>)}</ul>
            </section>
          )}

          <section className="card stack">
            <strong>The loop</strong>
            {r.prep.rounds.map((x, i) => (
              <div key={i}>
                <div style={{ fontWeight: 650 }}>{x.name} <span className="pill">{x.kind}</span></div>
                <div className="small muted">{x.focus}</div>
                <div className="small">{x.prep}</div>
              </div>
            ))}
          </section>

          <section className="card stack">
            <strong>Your stories</strong>
            {r.prep.stories.map((s, i) => (
              <details key={i} open={i === 0}>
                <summary style={{ color: "var(--ink)", fontWeight: 650 }}>{s.question}</summary>
                <div className="small" style={{ marginTop: 8 }}>
                  <p style={{ margin: "0 0 6px" }}><strong>Situation.</strong> {s.situation}</p>
                  <p style={{ margin: "0 0 6px" }}><strong>Action.</strong> {s.action}</p>
                  <p style={{ margin: "0 0 6px" }}><strong>Result.</strong> {s.result}</p>
                  {s.followUps.length > 0 && <div className="muted">They&apos;ll follow up with: {s.followUps.join(" · ")}</div>}
                  <div className="muted" style={{ marginTop: 4 }}>From your resume: {s.src.join(", ")}</div>
                </div>
              </details>
            ))}
          </section>

          <section className="card stack">
            <strong>Questions to expect</strong>
            {r.prep.questions.map((q, i) => (
              <div key={i}>
                <div style={{ fontWeight: 650 }}>{q.q} <span className="pill">{q.kind}</span></div>
                <div className="small muted">They&apos;re checking: {q.why}</div>
                <div className="small">{q.approach}</div>
              </div>
            ))}
          </section>

          {r.prep.gaps.length > 0 && (
            <section className="card stack">
              <div><strong>Where you&apos;re short</strong> <span className="small muted">(say it straight — don&apos;t claim it)</span></div>
              {r.prep.gaps.map((g, i) => (
                <div key={i} className="small"><strong>{g.gap}.</strong> &ldquo;{g.say}&rdquo;</div>
              ))}
            </section>
          )}

          <section className="card stack">
            <strong>Ask them</strong>
            <ul className="small">{r.prep.askThem.map((q, i) => <li key={i}>{q}</li>)}</ul>
            <div className="notice">{r.prep.closing}</div>
          </section>
        </>
      )}
    </div>
  );
}

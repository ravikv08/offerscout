"use client";
import { useState } from "react";
import type { Resume } from "@/lib/types";

interface Props {
  text: string;
  resume: Resume | null;
  facts: string;
  onChange: (v: { text: string; resume: Resume | null }) => void;
  onFacts: (f: string) => void;
}

export function ResumePanel({ text, resume, facts, onChange, onFacts }: Props) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [paste, setPaste] = useState("");

  async function send(body: FormData | string) {
    setBusy(true);
    setMsg("");
    try {
      const res = await fetch("/api/resume/parse", typeof body === "string" ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: body }) } : { method: "POST", body });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error);
      onChange({ text: j.text, resume: j.resume });
      setMsg(j.resume ? "Resume read. It stays in this browser only." : j.note || "Resume text saved. Structuring needs AI, which is off: search scoring still works, tailoring doesn't.");
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="stack">
      <section className="card stack">
        <strong>Your resume</strong>
        <span className="small muted">Upload a .docx (best), .pdf or .txt. It&apos;s kept in this browser; OfferScout&apos;s server reads it to score and tailor, and doesn&apos;t store it.</span>
        <div className="row">
          <input type="file" accept=".docx,.pdf,.txt" aria-label="Upload resume" disabled={busy} onChange={(e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            const fd = new FormData();
            fd.append("file", f);
            send(fd);
          }} />
          {text && <button className="btn" onClick={() => { onChange({ text: "", resume: null }); setMsg("Removed."); }}>Remove</button>}
        </div>
        <details>
          <summary>Or paste the text</summary>
          <div className="stack" style={{ marginTop: 8 }}>
            <textarea value={paste} onChange={(e) => setPaste(e.target.value)} placeholder="Paste your full resume" />
            <button className="btn" disabled={busy || paste.trim().length < 200} onClick={() => send(paste)}>Use this text</button>
          </div>
        </details>
        {busy && <div className="notice">Reading your resume…</div>}
        {msg && <div className={`notice ${/fail|couldn|almost no|upload a/i.test(msg) ? "err" : ""}`}>{msg}</div>}
      </section>

      {resume && (
        <section className="card stack">
          <strong>{resume.name}</strong>
          {resume.headline && <span className="muted">{resume.headline}</span>}
          <span className="small muted">{resume.experience.length} roles · {resume.experience.reduce((n, e) => n + e.bullets.length, 0)} bullets · {resume.skills.length} skill groups</span>
          <ul className="small">{resume.experience.map((e, i) => <li key={i}>{e.title}, {e.company} ({e.dates})</li>)}</ul>
        </section>
      )}
      {!resume && text && <section className="card small muted">Resume text loaded ({text.length.toLocaleString()} characters).</section>}

      <section className="card stack">
        <strong>Facts you&apos;ve confirmed</strong>
        <span className="small muted">True things that aren&apos;t on your resume yet (a tool you used, a team size, a result). The tailor may use these, and nothing else that&apos;s new.</span>
        <textarea value={facts} onChange={(e) => onFacts(e.target.value)} placeholder="e.g. Led a team of 6 data engineers at TabaPay" />
      </section>
    </div>
  );
}

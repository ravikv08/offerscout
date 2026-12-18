"use client";
import { useState } from "react";
import type { Job } from "@/lib/types";

export function JobLink({ onJob }: { onJob: (j: Job) => void }) {
  const [url, setUrl] = useState("");
  const [title, setTitle] = useState("");
  const [company, setCompany] = useState("");
  const [needs, setNeeds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [pasteJd, setPasteJd] = useState("");

  async function load() {
    setBusy(true);
    setMsg("");
    try {
      const res = await fetch("/api/job", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ url, title: title || undefined, company: company || undefined }) });
      const j = await res.json();
      if (!res.ok) {
        setNeeds(j.needs || []);
        throw new Error(j.error);
      }
      setNeeds([]);
      onJob(j.job);
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card stack">
      <strong>Add a job by link</strong>
      <span className="small muted">Works with Greenhouse, Lever, Ashby and Workday links, most company careers pages, and LinkedIn job links (we find the same job on the company&apos;s own site).</span>
      <div className="row">
        <input type="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…" aria-label="Job link" style={{ flex: 1, minWidth: 260 }} onKeyDown={(e) => e.key === "Enter" && url && load()} />
        <button className="btn primary" disabled={!url || busy} onClick={load}>{busy ? "Reading…" : "Load job"}</button>
      </div>
      {needs.includes("title") && (
        <div className="grid2">
          <label className="f">Job title<input type="text" value={title} onChange={(e) => setTitle(e.target.value)} /></label>
          <label className="f">Company<input type="text" value={company} onChange={(e) => setCompany(e.target.value)} /></label>
        </div>
      )}
      {msg && <div className="notice err">{msg}</div>}
      <details open={needs.includes("description") || undefined}>
        <summary>Or paste the job description</summary>
        <div className="stack" style={{ marginTop: 8 }}>
          <div className="grid2">
            <label className="f">Job title<input type="text" value={title} onChange={(e) => setTitle(e.target.value)} /></label>
            <label className="f">Company<input type="text" value={company} onChange={(e) => setCompany(e.target.value)} /></label>
          </div>
          <textarea value={pasteJd} onChange={(e) => setPasteJd(e.target.value)} placeholder="Paste the responsibilities and qualifications" />
          <button className="btn" disabled={pasteJd.trim().length < 200 || !title || !company} onClick={() => onJob({ id: `paste:${Date.now()}`, source: "url", company, title, location: "", workType: "", url: url || "", postedAt: null, salary: "", description: pasteJd })}>Use this description</button>
        </div>
      </details>
    </section>
  );
}

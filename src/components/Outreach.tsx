"use client";
import { useEffect, useState } from "react";
import type { DraftOutput, OutreachResult } from "@/lib/agents/outreach";
import { LIMITS } from "@/lib/agents/outreach";
import type { Job, Resume } from "@/lib/types";

interface Props {
  job: Job;
  resume: Resume | null;
  facts: string;
}

function Copyable({ label, text, hint, limit }: { label: string; text: string; hint?: string; limit?: number }) {
  const [done, setDone] = useState(false);
  const over = limit !== undefined && text.length > limit;
  return (
    <div className="stack" style={{ gap: 6 }}>
      <div className="row" style={{ justifyContent: "space-between" }}>
        <strong>{label}</strong>
        <div className="row" style={{ gap: 8 }}>
          {limit !== undefined && <span className={`pill ${over ? "bad" : "good"}`}>{text.length}/{limit}</span>}
          <button
            className="btn"
            onClick={() => {
              navigator.clipboard?.writeText(text).then(() => {
                setDone(true);
                setTimeout(() => setDone(false), 1500);
              });
            }}
          >
            {done ? "Copied" : "Copy"}
          </button>
        </div>
      </div>
      {hint && <div className="small muted">{hint}</div>}
      <textarea readOnly value={text} style={{ minHeight: label === "Connection note" ? 90 : 150 }} />
    </div>
  );
}

export function Outreach({ job, resume, facts }: Props) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [r, setR] = useState<OutreachResult & { drafts: DraftOutput | null } | null>(null);

  // The people searches need no model, so load them as soon as the tab opens.
  useEffect(() => {
    let live = true;
    setBusy(true);
    fetch("/api/outreach", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ job, resume, facts }) })
      .then((res) => res.json().then((j) => (res.ok ? j : Promise.reject(new Error(j.error)))))
      .then((j) => live && setR(j))
      .catch((e) => live && setErr((e as Error).message))
      .finally(() => live && setBusy(false));
    return () => {
      live = false;
    };
  }, [job, resume, facts]);

  return (
    <div className="stack">
      <section className="card stack">
        <div>
          <strong>Who to contact</strong>
          <div className="muted small">{job.title} · {job.company}</div>
        </div>
        <div className="notice">
          OfferScout never reads or posts to LinkedIn. These open a LinkedIn people search in your browser — you decide who to message, and you send it yourself.
        </div>
        {busy && <div className="small muted">Working…</div>}
        {err && <div className="notice err">{err}</div>}
        {r?.warnings.map((w, i) => <div key={i} className="notice">{w}</div>)}
      </section>

      {r?.targets.map((t) => (
        <section key={t.key} className="card stack">
          <div>
            <strong>{t.label}</strong>
            <div className="small muted">{t.why}</div>
          </div>
          <div className="row">
            {t.links.map((l) => (
              <a key={l.url} className="btn" href={l.url} target="_blank" rel="noopener noreferrer">{l.label} ↗</a>
            ))}
          </div>
        </section>
      ))}

      {r?.drafts && (
        <section className="card stack">
          <div>
            <strong>What to send</strong>
            <div className="small muted">{r.drafts.angle}</div>
          </div>
          <Copyable label="Connection note" text={r.drafts.note} limit={LIMITS.note} hint="To the hiring lead. LinkedIn cuts this off at 300 characters." />
          <Copyable label="InMail subject" text={r.drafts.inmailSubject} limit={LIMITS.inmailSubject} />
          <Copyable label="InMail" text={r.drafts.inmail} hint="Costs you a Premium credit, so send it to the one best match." />
          <Copyable label="Email to the recruiter" text={r.drafts.recruiterEmail} hint="Once you've applied, and once you've found their address." />
          <Copyable label="Referral ask" text={r.drafts.referralAsk} hint="For someone who already knows you." />
          <div className="small muted">Read every draft before you send it. These are written from your resume, but the judgment about what to claim is yours.</div>
        </section>
      )}
    </div>
  );
}

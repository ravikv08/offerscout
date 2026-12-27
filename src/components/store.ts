"use client";
/** Browser-only persistence. Resumes and saved jobs stay on the user's device; the server never stores them. */
import { useEffect, useState } from "react";

export function useLocal<T>(key: string, initial: T): [T, (v: T | ((p: T) => T)) => void] {
  const [v, setV] = useState<T>(initial);
  useEffect(() => {
    try {
      const raw = localStorage.getItem("offerscout:" + key);
      if (raw) setV(JSON.parse(raw));
    } catch {
      /* storage blocked: keep in memory */
    }
  }, [key]);
  const set = (next: T | ((p: T) => T)) =>
    setV((prev) => {
      const val = typeof next === "function" ? (next as (p: T) => T)(prev) : next;
      try {
        localStorage.setItem("offerscout:" + key, JSON.stringify(val));
      } catch {
        /* full or blocked */
      }
      return val;
    });
  return [v, set];
}

export function ago(iso: string | null): string {
  if (!iso) return "date not listed";
  const h = (Date.now() - Date.parse(iso)) / 36e5;
  if (!Number.isFinite(h)) return "date not listed";
  if (h < 1) return "just posted";
  if (h < 24) return `${Math.round(h)}h ago`;
  const d = Math.round(h / 24);
  return d === 1 ? "yesterday" : `${d} days ago`;
}

/** Like `ago`, but for something the user did rather than something a board published. */
export function since(iso: string | null): string {
  if (!iso) return "never";
  const h = (Date.now() - Date.parse(iso)) / 36e5;
  if (!Number.isFinite(h)) return "never";
  if (h < 1) return "just now";
  if (h < 24) return `${Math.round(h)}h ago`;
  const d = Math.round(h / 24);
  return d === 1 ? "yesterday" : `${d} days ago`;
}

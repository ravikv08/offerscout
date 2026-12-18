/** Request validation and small helpers shared by the API routes. */
import { z } from "zod";

export const SearchRequestSchema = z.object({
  goal: z.string().max(500).optional(),
  roles: z.array(z.string().max(80)).max(10).default([]),
  locations: z.enum(["us", "bay", "remote"]).default("us"),
  hours: z.number().min(1).max(336).default(48),
  sectors: z.array(z.enum(["ai", "fintech", "bigtech", "data", "infra", "health", "consumer", "other"])).optional(),
  stages: z.array(z.enum(["bigtech", "public", "late", "growth", "early"])).optional(),
  companies: z.array(z.string().max(60)).max(20).optional(),
  minScore: z.number().min(0).max(100).optional(),
  resumeText: z.string().max(60000).optional(),
});

export const ResumeSchema = z.object({
  name: z.string(),
  contact: z.array(z.string()),
  headline: z.string(),
  summary: z.string(),
  experience: z.array(z.object({ company: z.string(), title: z.string(), dates: z.string(), bullets: z.array(z.string()) })),
  projects: z.array(z.string()),
  skills: z.array(z.object({ label: z.string(), items: z.string() })),
  education: z.array(z.object({ text: z.string(), sub: z.array(z.string()).optional() })),
});

export const JobSchema = z.object({
  id: z.string(),
  source: z.string(),
  company: z.string(),
  title: z.string(),
  location: z.string(),
  workType: z.string(),
  url: z.string(),
  postedAt: z.string().nullable(),
  salary: z.string(),
  description: z.string().max(60000),
});

export function json(data: unknown, status = 200) {
  return Response.json(data, { status });
}

export function errorJson(message: string, status = 400, extra: Record<string, unknown> = {}) {
  return Response.json({ error: message, ...extra }, { status });
}

/** Best-effort per-IP limiter for a single instance. In production, add a Vercel Firewall rate-limit rule as the real guard. */
const hits = new Map<string, number[]>();
export function rateLimited(req: Request, key: string, max: number, windowMs = 60_000): boolean {
  const ip = (req.headers.get("x-forwarded-for") || "local").split(",")[0].trim();
  const k = `${key}:${ip}`;
  const now = Date.now();
  const recent = (hits.get(k) || []).filter((t) => now - t < windowMs);
  recent.push(now);
  hits.set(k, recent);
  return recent.length > max;
}

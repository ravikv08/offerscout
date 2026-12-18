/** Small fetch helpers: timeouts, one retry on transient errors, JSON parsing. */

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

const UA = "OfferScout/1.0 (+https://offerscout.ai; job search assistant)";

export async function fetchWithTimeout(url: string, init: RequestInit = {}, timeoutMs = 15000): Promise<Response> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: ctrl.signal, headers: { "user-agent": UA, ...(init.headers || {}) } });
  } finally {
    clearTimeout(t);
  }
}

/** GET/POST JSON with one retry on network errors, 429 and 5xx. */
export async function fetchJSON<T = unknown>(url: string, init: RequestInit = {}, timeoutMs = 15000): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetchWithTimeout(url, { ...init, headers: { accept: "application/json", ...(init.headers || {}) } }, timeoutMs);
      if (res.ok) return (await res.json()) as T;
      lastErr = new HttpError(res.status, `HTTP ${res.status}`);
      if (res.status !== 429 && res.status < 500) break; // 4xx other than 429 won't fix itself
    } catch (e) {
      lastErr = e instanceof Error && e.name === "AbortError" ? new Error("timed out") : e instanceof TypeError ? new Error("couldn't connect") : e;
    }
    await new Promise((r) => setTimeout(r, 600 * (attempt + 1)));
  }
  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
}

export async function fetchText(url: string, timeoutMs = 15000): Promise<string> {
  const res = await fetchWithTimeout(url, { headers: { accept: "text/html,application/xhtml+xml" } }, timeoutMs);
  if (!res.ok) throw new HttpError(res.status, `HTTP ${res.status}`);
  return res.text();
}

/** Run async tasks with a concurrency limit, keeping order. Never rejects: errors come back as values. */
export async function pool<T, R>(items: T[], limit: number, fn: (item: T, i: number) => Promise<R>): Promise<(R | Error)[]> {
  const out: (R | Error)[] = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      try {
        out[i] = await fn(items[i], i);
      } catch (e) {
        out[i] = e instanceof Error ? e : new Error(String(e));
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

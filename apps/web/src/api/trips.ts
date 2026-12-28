/**
 * Trip atlases: a trip file's text goes to the API, which gives back a page plan, or starts a render
 * and hands back a job to poll and a PDF to fetch (`/api/trips/*`; the worker owns the parsing).
 *
 * Its own small client rather than the shared `request`: a refused trip answers 400 `{ "error": … }`
 * and that sentence is what the person needs to read, not `POST /api/… → 400: {"error":…}`.
 */

export interface TripPlan {
  title: string;
  tier: number;
  pages: number;
  budget: number;
  plan: string;
  notes: string[];
  warnings: string[];
}

export interface TripRender {
  jobId: string;
  pdfId: string;
  pages: number;
  warnings: string[];
  statusUrl: string;
  downloadUrl: string;
}

export interface TripJob {
  id: string;
  state: "rendering" | "completed" | "failed" | "cancelled" | string;
  page: number;
  pageCount: number;
  phase: string | null;
  error: string | null;
}

export interface TripInput {
  trip: string;
  format: "yaml" | "json";
  explorer?: string;
  date?: string;
}

/** The format a trip's text is most likely in: JSON starts with a brace. */
export function guessTripFormat(text: string): "yaml" | "json" {
  const body = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text; // a byte-order mark
  return body.trimStart().startsWith("{") ? "json" : "yaml";
}

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api/trips${path}`, {
      method,
      headers: body !== undefined ? { "Content-Type": "application/json" } : {},
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch (err) {
    throw new Error(`Could not reach the server: ${err instanceof Error ? err.message : String(err)}`);
  }
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    let message = `The server answered ${res.status}.`;
    try {
      const parsed = JSON.parse(text) as { error?: unknown };
      if (typeof parsed.error === "string") message = parsed.error;
    } catch {
      /* not JSON: keep the status line */
    }
    throw new Error(message);
  }
  return (await res.json()) as T;
}

function body(input: TripInput, extra: Record<string, unknown> = {}) {
  return {
    trip: input.trip,
    format: input.format,
    ...(input.explorer?.trim() ? { explorer: input.explorer.trim() } : {}),
    ...(input.date?.trim() ? { date: input.date.trim() } : {}),
    ...extra,
  };
}

export const tripsApi = {
  plan: (input: TripInput) => call<TripPlan>("POST", "/plan", body(input)),
  render: (input: TripInput, basemap: boolean) => call<TripRender>("POST", "/render", body(input, { basemap })),
  job: (jobId: string) => call<TripJob>("GET", `/jobs/${encodeURIComponent(jobId)}`),
  cancel: async (jobId: string) => {
    let res: Response;
    try {
      res = await fetch(`/api/trips/jobs/${encodeURIComponent(jobId)}`, { method: "DELETE" });
    } catch (err) {
      throw new Error(`Could not reach the server: ${err instanceof Error ? err.message : String(err)}`);
    }
    if (!res.ok) throw new Error(res.status === 404 ? "The worker no longer knows this render." : `The server answered ${res.status}.`);
  },
};

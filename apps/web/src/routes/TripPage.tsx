import { useEffect, useRef, useState } from "react";
import { guessTripFormat, tripsApi, type TripInput, type TripJob, type TripPlan, type TripRender } from "../api/trips";

/** A short trip that plans as written (coordinates are in the file, so no places list is needed). */
export const EXAMPLE_TRIP = `# Three towns and one address. Replace with your own stops.
title: Weekend Trip
tier: 2
route: [Grand Island NE, Aurora NE, Hampton NE]
places:
  - { name: Grand Island NE, kind: city, lat: 40.9250, lon: -98.3420 }
  - { name: Aurora NE, lat: 40.8672, lon: -98.0045 }
  - { name: Hampton NE, lat: 40.8806, lon: -97.8878 }
legs:
  - { from: Grand Island NE, to: Aurora NE, roads: [US-34] }
  - { from: Aurora NE, to: Hampton NE, roads: [NE-14, I-80] }
addresses:
  - label: 100 Example Rd, Testville
    near: Hampton NE
    lat: 40.8400
    lon: -97.8600
kids: { challenges: true }
`;

/** How often a running trip render is asked about, in ms. */
const POLL_MS = 2000;
/** Polls in a row that may fail before the page stops following the render. */
const MAX_POLL_FAILURES = 5;

interface TripPageProps {
  onBack: () => void;
}

export function TripPage({ onBack }: TripPageProps) {
  const [text, setText] = useState("");
  const [explorer, setExplorer] = useState("");
  const [date, setDate] = useState("");
  const [basemap, setBasemap] = useState(true);
  const [plan, setPlan] = useState<TripPlan | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [started, setStarted] = useState<TripRender | null>(null);
  const [job, setJob] = useState<TripJob | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const alive = useRef(true);

  useEffect(() => {
    // StrictMode runs an effect, its cleanup and the effect again in development: the flag must come back.
    alive.current = true;
    return () => {
    alive.current = false;
    if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  const input = (): TripInput => ({ trip: text, format: guessTripFormat(text), explorer, date });
  const running = started !== null && (job === null || job.state === "rendering");

  async function handlePlan() {
    setError(null);
    setPlan(null);
    setBusy(true);
    try {
      const result = await tripsApi.plan(input());
      if (alive.current) setPlan(result);
    } catch (err) {
      if (alive.current) setError(err instanceof Error ? err.message : "Could not plan the trip.");
    } finally {
      if (alive.current) setBusy(false);
    }
  }

  function poll(jobId: string, failures = 0) {
    timer.current = setTimeout(async () => {
      try {
        const next = await tripsApi.job(jobId);
        if (!alive.current) return;
        setJob(next);
        if (next.state === "rendering") poll(jobId);
      } catch (err) {
        if (!alive.current) return;
        // A blip while the worker is busy is not the render ending: keep asking a few times.
        if (failures + 1 < MAX_POLL_FAILURES) { poll(jobId, failures + 1); return; }
        setError(err instanceof Error ? err.message : "Lost track of the render.");
        setStarted(null);
      }
    }, POLL_MS);
  }

  async function handleGenerate() {
    setError(null);
    setPlan(null);
    setJob(null);
    setStarted(null);
    setBusy(true);
    try {
      const result = await tripsApi.render(input(), basemap);
      if (!alive.current) return;
      setStarted(result);
      poll(result.jobId);
    } catch (err) {
      if (alive.current) setError(err instanceof Error ? err.message : "Could not start the render.");
    } finally {
      if (alive.current) setBusy(false);
    }
  }

  async function handleCancel() {
    if (!started) return;
    try {
      await tripsApi.cancel(started.jobId);
    } catch (err) {
      if (alive.current) setError(err instanceof Error ? err.message : "Could not cancel the render.");
    }
  }

  const empty = text.trim().length === 0;

  return (
    <div className="min-h-screen bg-parchment-100 text-charcoal-900">
      <header className="border-b border-bark-300 bg-cream-100">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-5 py-4">
          <h1 className="font-display text-xl text-forest-800">Trip Atlas</h1>
          <button type="button" onClick={onBack} className="border border-bark-400 px-3 py-2 font-mono text-xs uppercase tracking-widest text-bark-600 hover:bg-parchment-300">
            Back
          </button>
        </div>
      </header>

      <main className="mx-auto flex max-w-4xl flex-col gap-4 px-5 py-8">
        <p className="font-mono text-xs text-bark-600">
          Paste a trip file (YAML or JSON): the towns to pass through, the roads between them and any addresses.
          Check the plan first to see the pages it needs; nothing is fetched or written until you generate.
        </p>

        <div className="flex flex-col gap-1">
          <label htmlFor="trip-text" className="font-mono text-[11px] uppercase tracking-widest text-bark-600">Trip file</label>
          <textarea
            id="trip-text"
            value={text}
            onChange={(e) => { setText(e.target.value); setPlan(null); }}
            rows={16}
            spellCheck={false}
            className="border border-bark-400 bg-cream-50 p-3 font-mono text-xs text-charcoal-900 focus:outline-none focus:ring-2 focus:ring-forest-700"
          />
          <button type="button" onClick={() => setText(EXAMPLE_TRIP)} className="self-start font-mono text-[11px] text-forest-700 hover:text-forest-600">
            Start from an example
          </button>
        </div>

        <div className="flex flex-wrap gap-4">
          <label className="flex flex-col gap-1 font-mono text-[11px] uppercase tracking-widest text-bark-600">
            Explorer name
            <input value={explorer} onChange={(e) => setExplorer(e.target.value)} maxLength={80} className="border border-bark-400 bg-cream-50 px-3 py-2 font-mono text-sm normal-case tracking-normal text-charcoal-900" />
          </label>
          <label className="flex flex-col gap-1 font-mono text-[11px] uppercase tracking-widest text-bark-600">
            Date
            <input value={date} onChange={(e) => setDate(e.target.value)} maxLength={80} className="border border-bark-400 bg-cream-50 px-3 py-2 font-mono text-sm normal-case tracking-normal text-charcoal-900" />
          </label>
          <label className="flex items-end gap-2 pb-2 font-mono text-[11px] uppercase tracking-widest text-bark-600">
            <input type="checkbox" checked={basemap} onChange={(e) => setBasemap(e.target.checked)} className="accent-forest-700" />
            Draw the map under each page
          </label>
        </div>

        <div className="flex gap-3">
          <button type="button" disabled={busy || running || empty} onClick={() => void handlePlan()} className="border border-forest-700 px-4 py-2 font-display text-sm tracking-wide text-forest-800 hover:bg-parchment-300 disabled:opacity-50">
            Check the plan
          </button>
          <button type="button" disabled={busy || running || empty} onClick={() => void handleGenerate()} className="bg-forest-700 px-4 py-2 font-display text-sm tracking-wide text-cream-50 hover:bg-forest-600 disabled:opacity-50">
            Generate PDF
          </button>
          {running && (
            <button type="button" onClick={() => void handleCancel()} className="border border-bark-400 px-4 py-2 font-mono text-sm text-bark-600 hover:bg-parchment-300">
              Cancel
            </button>
          )}
        </div>

        <div aria-live="polite" className="flex flex-col gap-3">
          {error && <p role="alert" className="whitespace-pre-wrap font-mono text-sm text-campfire-600">{error}</p>}

          {plan && (
            <section className="border border-bark-300 bg-cream-100 p-4">
              <p className="font-mono text-sm">
                {plan.title}: about {plan.pages} PDF pages planned, budget {plan.budget}.
              </p>
              {[...plan.warnings, ...plan.notes].map((line) => (
                <p key={line} className="font-mono text-xs text-campfire-700">{line}</p>
              ))}
              <pre className="mt-2 overflow-x-auto whitespace-pre font-mono text-[11px]">{plan.plan}</pre>
            </section>
          )}

          {started && (
            <section className="border border-bark-300 bg-cream-100 p-4 font-mono text-sm">
              {started.warnings.map((line) => (
                <p key={line} className="text-xs text-campfire-700">{line}</p>
              ))}
              {!job || job.state === "rendering" ? (
                <p>Rendering{job && job.pageCount > 0 ? `: ${job.page} of ${job.pageCount} pages` : "…"}</p>
              ) : job.state === "completed" ? (
                <p>
                  Done.{" "}
                  <a href={started.downloadUrl} className="text-forest-700 underline" download>
                    Download the PDF
                  </a>
                </p>
              ) : job.state === "cancelled" ? (
                <p>Cancelled.</p>
              ) : (
                <p role="alert" className="text-campfire-600">The render failed: {job.error ?? "no reason given"}</p>
              )}
            </section>
          )}
        </div>
      </main>
    </div>
  );
}

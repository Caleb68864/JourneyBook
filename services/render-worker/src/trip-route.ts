import path from "node:path";
import fs from "node:fs";
import type { FastifyInstance, FastifyPluginOptions } from "fastify";
import {
  loadPlaces,
  MAX_TRIP_FILE_BYTES,
  parseTripDocument,
  prepareTripFile,
  renderAtlas,
  tileBaseUrlError,
  tripPlanText,
  type PreparedTrip,
  type TripPrepareOptions,
} from "@journeybook/render-cli";
import { JobStore } from "./jobs.js";
import { classify } from "./render-route.js";

/**
 * Trip atlases over HTTP: the `journeybook trip` command's two halves.
 *
 *  - `POST /trip-plan` is `trip --dry-run`: parse, validate, resolve and plan. Pure arithmetic,
 *    no network, nothing written, answered in the same request.
 *  - `POST /render-trip` is `trip --out`: the same plan, then a render job on the worker's job
 *    store, so progress, cancel and `GET /jobs/:id` are the ones `/render` already has.
 *
 * The body carries the trip as text (YAML or JSON, at most 1 MB, the command line's own limit)
 * rather than as a parsed object, so there is one parser and one validator (`parseTripDocument`)
 * and a trip file means the same thing on every path in.
 */

interface TripWorkerOptions extends FastifyPluginOptions {
  /** Directory finished PDFs are written under. `outputPath` is relative to it. */
  generatedDir: string;
  cacheDir?: string;
  tileBaseUrlAllowlist?: readonly string[];
  jobs?: JobStore;
  maxActiveJobs?: number;
  /** Places list override (tests); default is the repository's `data/places/us-places.tsv` when present. */
  placesPath?: string;
}

const optionProperties = {
  trip: { type: "string", minLength: 1, maxLength: MAX_TRIP_FILE_BYTES },
  // "yaml" or "json": picks the reader the way a file extension does on the command line.
  format: { type: "string", enum: ["yaml", "json"] },
  explorer: { type: "string", maxLength: 80 },
  date: { type: "string", maxLength: 80 },
} as const;

const planBodySchema = {
  type: "object",
  required: ["trip"],
  additionalProperties: false,
  properties: optionProperties,
} as const;

const renderBodySchema = {
  type: "object",
  required: ["trip", "outputPath"],
  additionalProperties: false,
  properties: {
    ...optionProperties,
    outputPath: { type: "string", minLength: 1 },
    basemap: { type: "boolean" },
    tileBaseUrl: { type: "string", pattern: "^https?://" },
    tileSourceId: { type: "string", minLength: 1 },
    tileMaxZoom: { type: "integer", minimum: 0, maximum: 24 },
  },
} as const;

interface TripBody {
  trip: string;
  format?: "yaml" | "json";
  explorer?: string;
  date?: string;
  outputPath?: string;
  basemap?: boolean;
  tileBaseUrl?: string;
  tileSourceId?: string;
  tileMaxZoom?: number;
}

/** A request for a plan the caller got wrong: the message is the validator's own, and it is a 400. */
class TripInputError extends Error {}

export async function tripRoute(app: FastifyInstance, opts: TripWorkerOptions): Promise<void> {
  const generatedDir = path.resolve(opts.generatedDir);
  const cacheDir = opts.cacheDir ? path.resolve(opts.cacheDir) : undefined;
  const allowlist = opts.tileBaseUrlAllowlist ?? [];
  const jobs = opts.jobs ?? new JobStore();
  const maxActiveJobs = opts.maxActiveJobs ?? 4;

  // The places list is read once, on first use, not on every request.
  let places: ReturnType<typeof loadPlaces> | undefined;
  let placesRead = false;
  function placesList(): ReturnType<typeof loadPlaces> {
    if (!placesRead) { places = loadPlaces(opts.placesPath); placesRead = true; }
    return places;
  }

  function prepare(body: TripBody): PreparedTrip {
    let trip;
    try {
      trip = parseTripDocument(body.trip, body.format === "json" ? "trip.json" : "trip.yaml");
    } catch (err) {
      throw new TripInputError(err instanceof Error ? err.message : String(err));
    }
    const options: TripPrepareOptions = {
      places: placesList(),
      ...(body.explorer ? { explorer: body.explorer } : {}),
      ...(body.date ? { date: body.date } : {}),
      ...(body.basemap ? { basemap: true } : {}),
      ...(body.tileBaseUrl ? { tileBaseUrl: body.tileBaseUrl } : {}),
      ...(body.tileSourceId ? { tileSourceId: body.tileSourceId } : {}),
      ...(body.tileMaxZoom !== undefined ? { tileMaxZoom: body.tileMaxZoom } : {}),
    };
    try {
      return prepareTripFile(trip, options);
    } catch (err) {
      // resolveTrip/buildTripAtlas name what is wrong with the trip ("Unknown place", "too many pages")
      // in plain Errors. A TypeError or RangeError is a fault in this process, not in the trip.
      if (err instanceof TypeError || err instanceof RangeError || !(err instanceof Error)) throw err;
      throw new TripInputError(err.message);
    }
  }

  // The API sends JSON, which can escape every character of a 1 MB trip to six bytes.
  const bodyLimit = MAX_TRIP_FILE_BYTES * 8;

  // Fastify's ajv runs with removeAdditional, which would silently drop an unknown field (render-route.ts
  // explains). Name it back to the caller instead.
  const accepted: Record<string, ReadonlySet<string>> = {
    "/trip-plan": new Set(Object.keys(planBodySchema.properties)),
    "/render-trip": new Set(Object.keys(renderBodySchema.properties)),
  };
  app.addHook("preValidation", async (req, reply) => {
    const allowed = req.method === "POST" ? accepted[req.url.split("?")[0]!] : undefined;
    if (!allowed || typeof req.body !== "object" || req.body === null || Array.isArray(req.body)) return;
    const unknown = Object.keys(req.body).filter((key) => !allowed.has(key));
    if (unknown.length > 0) return reply.status(400).send({ error: `Invalid trip request: unsupported field(s) ${unknown.join(", ")}.` });
  });

  app.post("/trip-plan", { bodyLimit, schema: { body: planBodySchema }, attachValidation: true }, async (req, reply) => {
    if (req.validationError) return reply.status(400).send({ error: `Invalid trip request: ${req.validationError.message}` });
    try {
      const prepared = prepare(req.body as TripBody);
      return reply.status(200).send({
        title: prepared.atlas.title,
        tier: prepared.atlas.tier,
        pages: prepared.estimate.total,
        budget: prepared.estimate.budget,
        plan: tripPlanText(prepared),
        notes: prepared.notes,
        warnings: prepared.warnings,
      });
    } catch (err) {
      if (err instanceof TripInputError) return reply.status(400).send({ error: err.message });
      app.log.error({ err }, "Trip planning failed unexpectedly");
      return reply.status(500).send({ error: "Internal trip error" });
    }
  });

  app.post("/render-trip", { bodyLimit, schema: { body: renderBodySchema }, attachValidation: true }, async (req, reply) => {
    if (req.validationError) return reply.status(400).send({ error: `Invalid trip request: ${req.validationError.message}` });
    const body = req.body as TripBody;

    const tileUrlError = tileBaseUrlError(body.tileBaseUrl, { allowlist, refuseNonRoutableHosts: true });
    if (tileUrlError !== null) return reply.status(400).send({ error: tileUrlError });

    const requestedRelPath = body.outputPath as string;
    if (path.isAbsolute(requestedRelPath)) return reply.status(400).send({ error: "outputPath must be a relative path" });
    const fullOutputPath = path.resolve(generatedDir, requestedRelPath);
    const normalizedDir = generatedDir.endsWith(path.sep) ? generatedDir : generatedDir + path.sep;
    if (!fullOutputPath.startsWith(normalizedDir)) return reply.status(400).send({ error: "outputPath traversal rejected" });

    let prepared: PreparedTrip;
    try {
      prepared = prepare(body);
    } catch (err) {
      if (err instanceof TripInputError) return reply.status(400).send({ error: err.message });
      app.log.error({ err }, "Trip planning failed unexpectedly");
      return reply.status(500).send({ error: "Internal trip error" });
    }

    // One slot stays free for project renders, which fail outright on a 429 where a trip can just wait.
    const tripSlots = Math.max(1, maxActiveJobs - 1);
    if (jobs.activeCount() >= tripSlots) {
      return reply.status(429).send({ error: `Render worker is already running ${jobs.activeCount()} jobs; retry when one finishes.` });
    }

    await fs.promises.mkdir(path.dirname(fullOutputPath), { recursive: true });
    const partialPath = `${fullOutputPath}.part`;
    const { id: jobId, signal } = jobs.create();
    const start = Date.now();

    void (async () => {
      try {
        // Written beside the final name and renamed when whole, so the download URL never serves half a PDF.
        const result = await renderAtlas({
          ...prepared.input,
          outputPath: partialPath,
          // Never from the wire: the operator's cache, set last so the spread cannot lose to the body.
          ...(cacheDir ? { cacheDir } : {}),
          onProgress: (p) => jobs.progress(jobId, p),
          signal,
        });
        await fs.promises.rename(partialPath, fullOutputPath);
        jobs.complete(jobId, requestedRelPath, result.pageCount, result.attribution, result.deliveredDpi, result.tileCoverage);
        app.log.info({ jobId, outputPath: requestedRelPath, pageCount: result.pageCount, kind: "trip", outcome: "success", elapsedMs: Date.now() - start });
      } catch (err) {
        await fs.promises.rm(partialPath, { force: true }).catch(() => undefined);
        const kind = classify(err);
        jobs.fail(jobId, kind, err instanceof Error ? err.message : String(err));
        app.log[kind === "upstream" ? "warn" : "info"]({ jobId, outputPath: requestedRelPath, kind: "trip", outcome: kind === "cancelled" ? "cancelled" : "error", errorKind: kind, elapsedMs: Date.now() - start });
        if (kind === "internal") app.log.error({ err }, "Unexpected trip render error");
      }
    })();

    return reply.status(202).header("Location", `/jobs/${jobId}`).send({
      jobId,
      state: "rendering",
      statusUrl: `/jobs/${jobId}`,
      pages: prepared.estimate.total,
      warnings: prepared.warnings,
    });
  });
}

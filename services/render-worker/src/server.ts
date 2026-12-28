import fs from "node:fs";
import Fastify from "fastify";
import { parseTileBaseUrlAllowlist } from "@journeybook/render-cli";
import { renderRoute } from "./render-route.js";
import { packageRoute } from "./package-route.js";
import { tripRoute } from "./trip-route.js";
import { JobStore } from "./jobs.js";

const parsedPort = Number.parseInt(process.env["PORT"] ?? "8090", 10);
const PORT = Number.isInteger(parsedPort) && parsedPort > 0 && parsedPort < 65536 ? parsedPort : 8090;
const GENERATED_DIR = process.env["GENERATED_DIR"] ?? "data/generated";
// Where this process may write tile bytes — an operator setting, never a request
// field. Unset means "render without a disk cache", which is what the deployed
// topology does today: `docker-compose.yml` mounts no cache into the worker and
// the C# proxy owns the shared cache.
const TILE_CACHE_DIR = process.env["TILE_CACHE_DIR"];
// Which tile base URLs this worker may be pointed at, comma- or
// whitespace-separated. An operator setting for the same reason as
// TILE_CACHE_DIR: the request body must not choose where this process sends
// outbound HTTP. Unset means no allowlist — the weaker structural rules in
// `tile-url.ts` still apply. `infra/compose/docker-compose.yml` sets it to the
// api's tile proxy, which is the only destination the API ever sends.
const TILE_BASE_URL_ALLOWLIST = parseTileBaseUrlAllowlist(process.env["TILE_BASE_URL_ALLOWLIST"]);
// Where offline packages are written (Stage 7). Unset means this worker makes none and
// `POST /package` answers 503. Compose points it at the shared `data/map-packages`.
const PACKAGES_DIR = process.env["PACKAGES_DIR"];

// Most renders in flight at once. `POST /render` no longer holds its connection
// open for the render (ADR 0007), so the HTTP layer's own back-pressure is gone;
// this replaces it. The API sends one render at a time, so any value above 1 is
// headroom for a second client rather than a concurrency policy.
const parsedMaxJobs = Number.parseInt(process.env["MAX_ACTIVE_JOBS"] ?? "4", 10);
const MAX_ACTIVE_JOBS = Number.isInteger(parsedMaxJobs) && parsedMaxJobs > 0 ? parsedMaxJobs : 4;

// Cap request bodies (render inputs are tiny) and bound request time.
//
// `requestTimeout` is no longer a bound on a render: since the job protocol,
// POST /render answers as soon as the job is accepted and every other request
// here is a status read. It still stops a slow client from pinning a connection.
const app = Fastify({
  logger: true,
  bodyLimit: 64 * 1024,
  requestTimeout: 120_000,
});

// One registry for the process, so shutdown can reach every render in flight.
const jobs = new JobStore();

app.get("/health", async (_req, _reply) => {
  return { status: "ok" };
});

await app.register(renderRoute, {
  generatedDir: GENERATED_DIR,
  ...(TILE_CACHE_DIR ? { cacheDir: TILE_CACHE_DIR } : {}),
  tileBaseUrlAllowlist: TILE_BASE_URL_ALLOWLIST,
  jobs,
  maxActiveJobs: MAX_ACTIVE_JOBS,
});

await app.register(tripRoute, {
  generatedDir: GENERATED_DIR,
  ...(TILE_CACHE_DIR ? { cacheDir: TILE_CACHE_DIR } : {}),
  tileBaseUrlAllowlist: TILE_BASE_URL_ALLOWLIST,
  jobs,
  maxActiveJobs: MAX_ACTIVE_JOBS,
});

await app.register(packageRoute, {
  ...(PACKAGES_DIR ? { packagesDir: PACKAGES_DIR } : {}),
  tileBaseUrlAllowlist: TILE_BASE_URL_ALLOWLIST,
});

app.log.info(
  { tileBaseUrlAllowlist: TILE_BASE_URL_ALLOWLIST },
  TILE_BASE_URL_ALLOWLIST.length > 0
    ? "tile base URL allowlist active"
    : "no TILE_BASE_URL_ALLOWLIST set — any routable http(s) tile base is accepted",
);

async function start(): Promise<void> {
  try {
    // Fail fast at startup if the artifact directory can't be created, rather
    // than turning every render into an opaque 500.
    await fs.promises.mkdir(GENERATED_DIR, { recursive: true });
    await app.listen({ port: PORT, host: "0.0.0.0" });
  } catch (err) {
    app.log.error({ err }, "render-worker failed to start");
    process.exit(1);
  }
}

// Graceful shutdown. Renders are detached from their requests now, so closing
// the server no longer stops them: abort every job in flight first, or the
// process lingers fetching tiles for an atlas nobody will ever be able to read.
// The abort is the same signal a DELETE /jobs/{id} sends, so each job records
// itself as `cancelled` on the way out.
for (const signal of ["SIGTERM", "SIGINT"] as const) {
  process.on(signal, () => {
    app.log.info({ signal }, "shutting down render-worker");
    jobs.abortAll();
    void app.close().then(() => process.exit(0));
  });
}

await start();

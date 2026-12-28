import { useCallback, useEffect, useState } from "react";
import {
  DEFAULT_MAP_TIER,
  DEFAULT_SCALE_PRESET_ID,
  MAX_ATLAS_PAGES,
  SCALE_PRESETS,
  enclosingBBox,
} from "@journeybook/atlas-core";
import type { BBox, LngLat, MapTier } from "@journeybook/atlas-core";
import { estimatePages, toPageSpec } from "../lib/page-estimate";
import {
  DEFAULT_RENDER_OPTIONS,
  type PanelFormat,
  type RenderOptionsState,
} from "../lib/render-options";
import { RenderHistory } from "../components/RenderHistory";
import { api, type Location, type Project, type GeneratedPdf } from "../api/client";
import { MapPreview } from "../components/MapPreview";
import { ScalePicker } from "../components/ScalePicker";
import { TierPicker } from "../components/TierPicker";
import { LocationList } from "../components/LocationList";
import { GeocodeSearch } from "../components/GeocodeSearch";
import type { GeocodeResult } from "../api/client";
import { GenerateButton } from "../components/GenerateButton";
import { LandmarkImportControl } from "../components/LandmarkImportControl";
import { WorksheetLegsEditor } from "../components/WorksheetLegsEditor";
import { PageSetup, type PageSetupValue } from "../components/PageSetup";
import { PrintCheckLink } from "../components/PrintCheckLink";
import { TitlePageFields, type TitlePageValue } from "../components/TitlePageFields";
import { BasemapOptions } from "../components/BasemapOptions";
import { panelStepChoices, type PanelZoomStep } from "../lib/panel-resolution";

interface ProjectEditorPageProps {
  projectId: string;
  onBack: () => void;
}

type DrawMode = "none" | "bbox-first" | "bbox-second" | "location";

export function ProjectEditorPage({ projectId, onBack }: ProjectEditorPageProps) {
  const [project, setProject] = useState<Project | null>(null);
  const [locations, setLocations] = useState<Location[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [drawMode, setDrawMode] = useState<DrawMode>("none");
  const [bboxFirst, setBboxFirst] = useState<LngLat | null>(null);
  const [saving, setSaving] = useState(false);
  // Tier is chosen at render time (the API has no project-level tier field); it is
  // carried in the render request body when Generate is clicked.
  const [tier, setTier] = useState<MapTier>(DEFAULT_MAP_TIER);
  // Route-atlas opt-in. When set, Generate sends route:true so the worker adds
  // corridor (R#) pages alongside the location (L#) pages. Carried in the render
  // request body, like tier.
  const [route, setRoute] = useState(false);
  // The line of the last track imported this visit, and whether the route pages follow it.
  // Kept in memory only (Decided by agent, owner may revisit: saving it needs a migration).
  const [trackLine, setTrackLine] = useState<LngLat[] | null>(null);
  const [followTrack, setFollowTrack] = useState(true);
  // Cover extent: only meaningful with no saved extent, since an extent already
  // defines the grid (the engine ignores cover in that case).
  const [cover, setCover] = useState(false);
  // Include-landmarks toggle (default on). Generate sends includeLandmarks so the
  // worker draws landmark furniture from the project's imported landmarks; unchecking
  // it generates a clean map without them. Carried in the render body, like route.
  const [includeLandmarks, setIncludeLandmarks] = useState(true);
  // Table-of-contents toggle (default on). Generate sends tableOfContents; when
  // off, the PDF skips the front-matter locations contents page.
  const [tableOfContents, setTableOfContents] = useState(true);
  // Front-matter overview page, reference-grid border, and notes area toggles.
  const [overview, setOverview] = useState(true);
  const [referenceGrid, setReferenceGrid] = useState(true);
  const [notes, setNotes] = useState(true);
  const [cropMarks, setCropMarks] = useState(false);
  const [locatorInset, setLocatorInset] = useState(false);
  const [worksheet, setWorksheet] = useState(false);
  const [challenge, setChallenge] = useState(false);
  // Per visit, not saved: ramp the challenge levels in one book, and how far ahead the questions look.
  const [challengeRamp, setChallengeRamp] = useState(false);
  const [challengeSpacing, setChallengeSpacing] = useState(1);
  const [worksheetLandmarks, setWorksheetLandmarks] = useState(false);
  const [worksheetLegs, setWorksheetLegs] = useState<{ from: string; to: string }[]>([]);
  // The project's landmarks, for the hand-picked legs' ends; fetched once the worksheet is on.
  const [landmarkNames, setLandmarkNames] = useState<string[]>([]);
  // Until the list arrives a landmark leg cannot be told apart from one whose landmark is gone.
  const [landmarksLoaded, setLandmarksLoaded] = useState(false);
  useEffect(() => {
    if (!worksheet) return;
    let cancelled = false;
    api.landmarks
      .list(projectId)
      .then((list) => {
        if (cancelled) return;
        setLandmarkNames(list.map((l) => l.name));
        setLandmarksLoaded(true);
      })
      .catch(() => {
        if (!cancelled) setLandmarkNames([]);
      });
    return () => {
      cancelled = true;
    };
  }, [worksheet, projectId]);
  // Hand-picked legs are kept by location id ("loc:<id>") and landmark ("lm:<name>"), not by
  // position: "L3" kept as text rebinds to another place when a location is deleted. They are
  // turned into the engine's positional "L3" only for the request, and a leg whose place is
  // gone (or whose landmark is no longer included) is dropped, not sent.
  const legEnds = [
    ...locations.map((loc, i) => ({ ref: `loc:${loc.id}`, label: `L${i + 1} ${loc.name}` })),
    ...(includeLandmarks ? landmarkNames.map((name) => ({ ref: `lm:${name}`, label: `${name} (landmark)` })) : []),
  ];
  const endRefs = new Set(legEnds.map((e) => e.ref));
  const validLegs = worksheetLegs.filter((l) => endRefs.has(l.from) && endRefs.has(l.to));
  // Saved legs that are not shown, and so not sent with the render, each with why: said out
  // loud rather than left to vanish from the list (and the worksheet) without a word.
  const hiddenLegs = worksheetLegs
    .filter((l) => !validLegs.includes(l))
    .map((l) => {
      const ends = [l.from, l.to];
      const name = (ref: string) => (ref.startsWith("lm:") ? ref.slice(3) : (legEnds.find((e) => e.ref === ref)?.label ?? "a deleted location"));
      const label = `${name(l.from)} to ${name(l.to)}`;
      const goneLoc = ends.some((r) => r.startsWith("loc:") && !endRefs.has(r));
      const lm = ends.find((r) => r.startsWith("lm:"));
      const reason = goneLoc
        ? "its location was deleted"
        : !includeLandmarks
          ? "Include Landmarks is off, so landmarks are not sent with the render"
          : landmarksLoaded && lm && !landmarkNames.includes(lm.slice(3))
            ? `no landmark named "${lm.slice(3)}" is in this project now (renamed or removed)`
            : null;
      return { leg: l, label, reason };
    })
    .filter((h): h is { leg: { from: string; to: string }; label: string; reason: string } => h.reason !== null);
  const toWire = (ref: string) =>
    ref.startsWith("loc:") ? `L${locations.findIndex((l) => `loc:${l.id}` === ref) + 1}` : ref.slice("lm:".length);
  const wireLegs = validLegs.map((l) => ({ from: toWire(l.from), to: toWire(l.to) }));
  // Basemap knobs, chosen at render time like tier. `basemap` was hardcoded true
  // on the wire until the API grew a member for it, so there was no way to ask
  // for the fast line-art proof the CLI has always had. null format/quality mean
  // "send nothing and let the engine decide", which is how the per-preset panel
  // widths and the engine's own defaults stay reachable now a control exists.
  const [basemap, setBasemap] = useState(DEFAULT_RENDER_OPTIONS.basemap);
  const [panelFormat, setPanelFormat] = useState<PanelFormat | null>(DEFAULT_RENDER_OPTIONS.panelFormat);
  const [panelQuality, setPanelQuality] = useState<number | null>(DEFAULT_RENDER_OPTIONS.panelQuality);
  // Panel resolution as a tile-zoom step, not pixels: 0 sends no width at all.
  // Kept as a step so a later change of scale or page setup re-derives the width
  // instead of carrying a pixel count sized for the old one.
  const [panelZoomStep, setPanelZoomStep] = useState<PanelZoomStep>(0);
  // Render history (past generated PDFs).
  const [pdfHistory, setPdfHistory] = useState<GeneratedPdf[]>([]);

  async function refreshPdfHistory() {
    try {
      setPdfHistory(await api.generatedPdfs.list(projectId));
    } catch {
      // history is non-critical; ignore load failures
    }
  }

  async function handleRename() {
    const name = window.prompt("Rename atlas", project?.name ?? "");
    if (!name || !name.trim() || !project) return;
    try {
      const updated = await api.projects.rename(project, name.trim());
      setProject((p) => (p ? { ...p, name: updated.name } : p));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to rename.");
    }
  }

  // Manual bbox entry
  const [bboxInputs, setBboxInputs] = useState({ west: "", south: "", east: "", north: "" });
  // A drawn/entered bbox awaiting confirmation. Shown as a box on the map; only
  // written to the project (PUT /extent) when the user confirms it.
  const [pendingBbox, setPendingBbox] = useState<BBox | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([api.projects.get(projectId), api.locations.list(projectId)])
      .then(([proj, locs]) => {
        if (cancelled) return;
        setProject(proj);
        setLocations(locs);
        // The legs saved with the project (by place, so they survive renumbering).
        setWorksheetLegs(proj.worksheetLegs);
        // The render choices saved with the project.
        if (proj.mapTier !== null) setTier(proj.mapTier);
        setWorksheet(proj.worksheet);
        setChallenge(proj.challenge);
        setWorksheetLandmarks(proj.worksheetLandmarks);
        void refreshPdfHistory();
        if (proj.extent) {
          const [w, s, e, n] = proj.extent;
          setBboxInputs({
            west: String(w),
            south: String(s),
            east: String(e),
            north: String(n),
          });
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Failed to load project.");
      })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [projectId]);

  /**
   * Persist the map scale. `scalePresetId` lives on the project's page grid and is
   * what the render endpoint reads, so a picker that only changed local state
   * meant the user set the headline setting, got the scale they started with, and
   * had no way back but creating a new project. PUT /api/projects/{id} has always
   * accepted the field (it is how rename works); nothing was calling it.
   *
   * Applied optimistically so the footprint readout and preview track the picker,
   * then rolled back if the write fails — a scale the server did not accept must
   * not keep sitting in the picker looking saved.
   */
  async function handleScaleChange(scalePresetId: string) {
    if (!project || scalePresetId === project.scalePresetId) return;
    const previous = project;
    setError(null);
    setProject({ ...project, scalePresetId });
    setSaving(true);
    try {
      setProject(await api.projects.setScale(previous, scalePresetId));
    } catch (err) {
      setProject(previous);
      setError(err instanceof Error ? err.message : "Failed to save scale.");
    } finally {
      setSaving(false);
    }
  }

  /**
   * Persist orientation / overlap / margins / gutter.
   *
   * Same shape as `handleScaleChange` and for the same reason: these live on the
   * project's page grid, `PUT /api/projects/{id}` replaces every grid field, and
   * `api.projects.patch` resends the ones this call is not changing. Applied
   * optimistically so the page-count readout tracks the control, rolled back if
   * the write fails — a setup the server did not accept must not sit in the form
   * looking saved while the renderer uses the old one.
   */
  /** Change the hand-picked legs and save them with the project; a failed save puts them back. */
  async function saveWorksheetLegs(shown: { from: string; to: string }[], drop?: { from: string; to: string }) {
    const before = worksheetLegs;
    // The editor only shows legs whose ends are on offer now; a saved leg to a landmark while
    // Include Landmarks is off is hidden, not deleted, so keep it when saving the shown ones
    // (unless it is the one being deleted from the hidden-legs note).
    const hidden = worksheetLegs.filter((l) => !validLegs.includes(l) && l !== drop);
    const next = [...shown, ...hidden];
    setWorksheetLegs(next);
    if (!project) return;
    try {
      setProject(await api.projects.patch(project, { worksheetLegs: next }));
    } catch (err) {
      setWorksheetLegs(before);
      setError(err instanceof Error ? err.message : "Failed to save the worksheet legs.");
    }
  }

  /**
   * Change a render choice saved with the project (tier, worksheet switch, landmark legs). It
   * applies at once; if saving fails it still applies on this page, and the message says it
   * was not saved (unlike page setup, nothing printed depends on the server having it).
   */
  async function saveRenderChoice(changes: { mapTier?: MapTier; worksheet?: boolean; worksheetLandmarks?: boolean; challenge?: boolean }) {
    if (!project) return;
    try {
      setProject(await api.projects.patch(project, changes));
    } catch (err) {
      setError(`This choice applies here but was not saved with the project (${err instanceof Error ? err.message : "save failed"}).`);
    }
  }

  async function handlePageSetupChange(next: PageSetupValue | TitlePageValue) {
    if (!project) return;
    const previous = project;
    setError(null);
    setProject({ ...project, ...next });
    setSaving(true);
    try {
      setProject(await api.projects.patch(previous, next));
    } catch (err) {
      setProject(previous);
      setError(err instanceof Error ? err.message : "Failed to save page setup.");
    } finally {
      setSaving(false);
    }
  }

  // Typed bbox → preview box (not saved until confirmed).
  function previewBboxInputs() {
    const w = parseFloat(bboxInputs.west);
    const s = parseFloat(bboxInputs.south);
    const e = parseFloat(bboxInputs.east);
    const n = parseFloat(bboxInputs.north);
    if ([w, s, e, n].some(isNaN)) {
      setError("Enter all four bounding-box fields (west, south, east, north) as numbers.");
      return;
    }
    if (w >= e || s >= n) {
      setError("Bounding box must have west < east and south < north.");
      return;
    }
    setError(null);
    setPendingBbox([w, s, e, n]);
  }

  // Commit the previewed box to the project.
  async function confirmPendingExtent() {
    if (!pendingBbox) return;
    setError(null);
    setSaving(true);
    try {
      const updated = await api.projects.setExtent(projectId, pendingBbox);
      setProject(updated);
      setPendingBbox(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save extent.");
    } finally {
      setSaving(false);
    }
  }

  // Box → location: save the previewed box's centre as an important location
  // instead of as the project extent.
  async function saveBoxAsLocation() {
    if (!pendingBbox) return;
    const [w, s, e, n] = pendingBbox;
    setError(null);
    setSaving(true);
    try {
      const loc = await api.locations.create(
        projectId,
        `Area ${locations.length + 1}`,
        (w + e) / 2,
        (s + n) / 2,
      );
      setLocations((l) => [...l, loc]);
      setPendingBbox(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save location.");
    } finally {
      setSaving(false);
    }
  }

  // Locations → bbox: enclose all saved locations in a box (padded so points
  // aren't on the edge / a single point still yields a usable box), shown as a
  // pending box for review before it becomes the project extent.
  function encloseLocations() {
    if (locations.length === 0) return;
    // Same helper the CLI's --cover uses, so both produce the same grid for the same stops.
    const bbox: BBox = enclosingBBox(locations.map((loc) => ({ lng: loc.lng, lat: loc.lat })));
    setError(null);
    setBboxInputs({ west: String(bbox[0]), south: String(bbox[1]), east: String(bbox[2]), north: String(bbox[3]) });
    setPendingBbox(bbox);
  }

  // Discard the previewed box and restore the inputs to the saved extent.
  function cancelPendingExtent() {
    setPendingBbox(null);
    setError(null);
    if (project?.extent) {
      const [w, s, e, n] = project.extent;
      setBboxInputs({ west: String(w), south: String(s), east: String(e), north: String(n) });
    } else {
      setBboxInputs({ west: "", south: "", east: "", north: "" });
    }
  }

  const handleMapClick = useCallback(
    async (lngLat: LngLat) => {
      if (drawMode === "bbox-first") {
        setBboxFirst(lngLat);
        setDrawMode("bbox-second");
      } else if (drawMode === "bbox-second" && bboxFirst) {
        const bbox: BBox = [
          Math.min(bboxFirst.lng, lngLat.lng),
          Math.min(bboxFirst.lat, lngLat.lat),
          Math.max(bboxFirst.lng, lngLat.lng),
          Math.max(bboxFirst.lat, lngLat.lat),
        ];
        setDrawMode("none");
        setBboxFirst(null);
        // Show the drawn box for review; don't save until the user confirms.
        const [w, s, e, n] = bbox;
        setBboxInputs({ west: String(w), south: String(s), east: String(e), north: String(n) });
        setPendingBbox(bbox);
      } else if (drawMode === "location") {
        setDrawMode("none");
        const name = `Location ${locations.length + 1}`;
        try {
          const loc = await api.locations.create(projectId, name, lngLat.lng, lngLat.lat);
          setLocations((l) => [...l, loc]);
        } catch (err) {
          setError(err instanceof Error ? err.message : "Failed to save location.");
        }
      }
    },
    [drawMode, bboxFirst, projectId, locations.length],
  );

  async function handleAddLocation(
    name: string,
    lng: number,
    lat: number,
    scalePresetId?: string | null,
  ) {
    const loc = await api.locations.create(projectId, name, lng, lat, undefined, scalePresetId);
    setLocations((l) => [...l, loc]);
  }

  /**
   * PUT /locations/{id} replaces the whole record, so every edit must send the
   * fields it is not changing. Routing all of them through one helper keeps that
   * true — omitting a field here silently clears it (which is how changing a
   * location's scale used to wipe its custom pin).
   */
  async function updateLocation(
    loc: Location,
    changes: Partial<Pick<Location, "scalePresetId" | "pinShape" | "pinColor" | "zoomLevels">>,
    failureMessage: string,
  ) {
    try {
      const updated = await api.locations.update(loc.id, {
        name: loc.name,
        lng: loc.lng,
        lat: loc.lat,
        notes: loc.notes,
        // The record's OWN classification, echoed back. The client used to send
        // "Other"/"Unknown" here because `Location` had no field to read them
        // from, so every pin-colour or zoom-ladder change reset them.
        category: loc.category,
        sourceConfidence: loc.sourceConfidence,
        scalePresetId: loc.scalePresetId,
        pinShape: loc.pinShape,
        pinColor: loc.pinColor,
        zoomLevels: loc.zoomLevels,
        ...changes,
      });
      setLocations((l) => l.map((x) => (x.id === loc.id ? updated : x)));
    } catch (err) {
      setError(err instanceof Error ? err.message : failureMessage);
    }
  }

  const handleSetLocationScale = (loc: Location, scalePresetId: string | null) =>
    updateLocation(loc, { scalePresetId }, "Failed to update location scale.");

  const handleSetLocationPin = (loc: Location, pinShape: string, pinColor: string) =>
    updateLocation(loc, { pinShape, pinColor }, "Failed to update pin.");

  const handleSetLocationZoomLevels = (loc: Location, zoomLevels: string[] | null) =>
    updateLocation(loc, { zoomLevels }, "Failed to update zoom ladder.");

  // Address search → location: create at the geocoded position, recording the
  // original query + provider as provenance.
  async function handleGeocodePick(result: GeocodeResult, query: string) {
    const name = result.displayName.split(",")[0]?.trim() || result.displayName;
    const loc = await api.locations.create(
      projectId,
      name,
      result.lng,
      result.lat,
      undefined,
      undefined,
      query,
      "nominatim",
    );
    setLocations((l) => [...l, loc]);
  }

  async function handleImportCsv(csv: string): Promise<number> {
    const result = await api.locations.import(projectId, csv);
    setLocations((l) => [...l, ...result.locations]);
    return result.imported;
  }

  async function handleDeleteLocation(id: string) {
    try {
      await api.locations.delete(id);
      setLocations((l) => l.filter((x) => x.id !== id));
      // The held line belongs to the stops that import made; with one gone it no longer matches them.
      setTrackLine(null);
    } catch (err) {
      // Don't drop it from the UI if the server delete failed.
      setError(err instanceof Error ? err.message : "Failed to delete location.");
    }
  }

  const scale = SCALE_PRESETS.find((s) => s.id === (project?.scalePresetId ?? DEFAULT_SCALE_PRESET_ID));
  // Static copy only — the ground footprint is fixed by the chosen preset, whose
  // label comes straight from atlas-core's SCALE_PRESETS. The web app performs no
  // projection/scale arithmetic (ADR 0004 — atlas-core owns all geometry).
  const footprintLabel = scale ? scale.label : "";

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-parchment-200">
        <p className="font-mono text-sm text-bark-600">Loading project…</p>
      </div>
    );
  }

  if (!project) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-parchment-200">
        <p className="font-mono text-sm text-campfire-600">{error ?? "Project not found."}</p>
      </div>
    );
  }

  const hasGeometry = project.extent !== null || locations.length > 0;

  // Page count for a bbox at the project's scale — comes straight from the engine
  // (pageGridSize), not reimplemented here (ADR 0004). Used to warn/block before a
  // too-large extent is confirmed or rendered (the render caps at MAX_ATLAS_PAGES).
  //
  // This used to call `buildPageGrid` and catch — which threw away the answer in
  // exactly the over-limit case the warning is for, making every flag below
  // provably false. `estimatePages` measures without building and without
  // throwing; `page-estimate.test.ts` pins that.
  //
  // The page spec is the PROJECT's, not Letter portrait: margins, gutter and
  // orientation are now reachable, and they move the printed map box. An
  // estimate that ignored them would show the page count of a layout the user is
  // not asking for — and it is the page count that gates Confirm and Generate.
  const pageSpec = toPageSpec(project);
  const pendingEstimate = estimatePages(pendingBbox, scale, project.overlap ?? 0, pageSpec);
  const savedEstimate = estimatePages(project.extent, scale, project.overlap ?? 0, pageSpec);
  const pendingPageCount = pendingEstimate.pages;
  const pendingOverLimit = pendingEstimate.overLimit;
  const savedPageCount = savedEstimate.pages;
  const savedOverLimit = savedEstimate.overLimit;

  // The panel-resolution steps for THIS project's scale and page, with what each
  // delivers at its latitude (extent centre, else the first location).
  const projectLat =
    project.extent !== null ? (project.extent[1] + project.extent[3]) / 2 : (locations[0]?.lat ?? null);
  const panelChoices = scale ? panelStepChoices(scale, pageSpec, projectLat) : [];
  const panelWidthPx = panelChoices.find((c) => c.step === panelZoomStep)?.panelWidthPx ?? null;
  const mixedScales = locations.some(
    (l) =>
      (l.scalePresetId != null && l.scalePresetId !== project.scalePresetId) ||
      (l.zoomLevels?.length ?? 0) > 0,
  );

  const drawActive = drawMode !== "none";
  const drawCursor = drawMode === "bbox-first"
    ? "Click first corner"
    : drawMode === "bbox-second"
    ? "Click opposite corner"
    : drawMode === "location"
    ? "Click to drop location"
    : null;

  return (
    <div className="relative min-h-screen bg-parchment-200 text-charcoal-900">
      {/* Header */}
      <header className="flex items-center gap-4 border-b border-bark-400/50 bg-cream-100 px-5 py-3">
        <button
          type="button"
          onClick={onBack}
          className="font-mono text-[11px] uppercase tracking-widest text-bark-600 hover:text-charcoal-900"
        >
          ← Projects
        </button>
        <span className="font-display text-lg text-forest-700">{project.name}</span>
        <button
          type="button"
          onClick={() => void handleRename()}
          className="font-mono text-[11px] uppercase tracking-widest text-bark-500 underline hover:text-forest-700"
        >
          Rename
        </button>
        {/* Saving… and the header error both appear and vanish asynchronously and
            were announced to nobody. `contents` keeps the header's flex layout. */}
        <span aria-live="polite" className="contents">
          {saving && <span className="font-mono text-[11px] text-bark-500">Saving…</span>}
          {error && <span className="font-mono text-[11px] text-campfire-600">{error}</span>}
        </span>
      </header>

      <div className="mx-auto flex max-w-7xl flex-col gap-0 lg:flex-row">
        {/* Map panel */}
        <div className="relative flex-1 border-r border-bark-300">
          {drawCursor && (
            <div className="absolute left-1/2 top-3 z-10 -translate-x-1/2 bg-forest-700 px-4 py-1 font-mono text-xs text-cream-50 shadow">
              {drawCursor}
            </div>
          )}
          <div className="h-[calc(100vh-3.5rem)]">
            <MapPreview
              extent={project.extent}
              pendingBbox={pendingBbox}
              locations={locations}
              onMapClick={drawActive ? handleMapClick : undefined}
              drawMode={drawActive}
            />
          </div>
        </div>

        {/* Sidebar */}
        <aside className="w-full overflow-y-auto bg-parchment-100 p-5 lg:w-80">
          <div className="flex flex-col gap-6">
            {/* Scale & tier */}
            <section className="flex flex-col gap-4 border-b border-bark-300 pb-5">
              <ScalePicker
                value={project.scalePresetId}
                onChange={(id) => void handleScaleChange(id)}
              />
              <TierPicker
                value={tier}
                onChange={(next) => {
                  setTier(next);
                  void saveRenderChoice({ mapTier: next });
                }}
              />
              {footprintLabel && (
                <p className="font-mono text-[10px] text-bark-500">
                  Ground footprint fixed by the {footprintLabel} preset (Letter portrait)
                </p>
              )}
              <p className="font-mono text-[10px] italic text-bark-400">
                Preview uses Web Mercator; printed pages are true-scale at the chosen preset.
              </p>
              <p className="font-mono text-[10px] italic text-bark-400">
                Scale is saved to the project as soon as you pick it; the tier you
                pick is applied to the atlas when you click Generate.
              </p>
            </section>

            <TitlePageFields
              value={{ explorerName: project.explorerName, atlasDate: project.atlasDate }}
              onChange={(next) => void handlePageSetupChange(next)}
              disabled={saving}
            />

            {/* Page setup — orientation, margins, gutter, overlap. Persisted on
                the project, and the one group of settings that changes the
                printed footprint, so it changes scale and page count. */}
            <PageSetup
              value={{
                orientation: project.orientation,
                overlap: project.overlap ?? 0,
                margins: project.margins,
              }}
              onChange={(next) => void handlePageSetupChange(next)}
              disabled={saving}
              // Derivation stays in the engine (ADR 0004). The component asks
              // "how many pages would THIS setup cost", the editor answers with
              // the real `pageGridSize`, measured on the extent the user has —
              // not an average, which would be a statement about other people's
              // boxes.
              estimatePagesFor={(candidate) =>
                estimatePages(
                  project.extent,
                  scale,
                  candidate.overlap,
                  toPageSpec(candidate),
                ).pages
              }
            />

            {/* Bounding box */}
            <section className="flex flex-col gap-3 border-b border-bark-300 pb-5">
              <span className="font-mono text-[11px] uppercase tracking-widest text-bark-600">
                Bounding Box
              </span>
              <div className="grid grid-cols-2 gap-2">
                {(["west", "south", "east", "north"] as const).map((key) => (
                  <div key={key} className="flex flex-col gap-0.5">
                    <label htmlFor={`bbox-${key}`} className="font-mono text-[10px] uppercase text-bark-500">{key}</label>
                    <input
                      id={`bbox-${key}`}
                      type="text"
                      value={bboxInputs[key]}
                      onChange={(e) =>
                        setBboxInputs((b) => ({ ...b, [key]: e.target.value }))
                      }
                      placeholder={key === "west" || key === "east" ? "-96.00" : "41.00"}
                      className="border border-bark-400 bg-cream-50 px-2 py-1 font-mono text-xs text-charcoal-900 focus:outline-none focus:ring-1 focus:ring-forest-700"
                    />
                  </div>
                ))}
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={previewBboxInputs}
                  disabled={saving}
                  className="flex-1 border border-forest-700 bg-cream-50 px-3 py-1.5 font-mono text-xs text-forest-700 hover:bg-parchment-200 disabled:opacity-50"
                >
                  Preview Box
                </button>
                <button
                  type="button"
                  onClick={() => { setPendingBbox(null); setDrawMode("bbox-first"); }}
                  className="flex-1 border border-bark-400 bg-cream-50 px-3 py-1.5 font-mono text-xs text-bark-700 hover:bg-parchment-200"
                >
                  Draw on Map
                </button>
              </div>
              {locations.length > 0 && (
                <button
                  type="button"
                  onClick={encloseLocations}
                  disabled={saving}
                  className="border border-forest-700 bg-cream-50 px-3 py-1.5 font-mono text-xs text-forest-700 hover:bg-parchment-200 disabled:opacity-50"
                  title="Set the bounding box to enclose every saved location"
                >
                  Enclose {locations.length} Location{locations.length === 1 ? "" : "s"}
                </button>
              )}
              {pendingBbox && (
                <div className="flex flex-col gap-2 border border-campfire-600/40 bg-campfire-50/40 p-2">
                  <p className="font-mono text-[10px] text-bark-600">
                    Review the highlighted box on the map. It isn't saved until you confirm.
                  </p>
                  {pendingPageCount !== null && (
                    <p className={`font-mono text-[10px] ${pendingOverLimit ? "font-bold text-campfire-700" : "text-bark-600"}`}>
                      {pendingOverLimit ? "⚠ " : ""}This box ≈ {pendingPageCount} page{pendingPageCount === 1 ? "" : "s"}
                      {pendingEstimate.columns !== null
                        ? ` (${pendingEstimate.columns} × ${pendingEstimate.rows})`
                        : ""}
                      {pendingOverLimit
                        ? ` — over the ${MAX_ATLAS_PAGES}-page limit. Draw a smaller box or pick a coarser scale.`
                        : "."}
                    </p>
                  )}
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => void confirmPendingExtent()}
                      disabled={saving || pendingOverLimit}
                      title={pendingOverLimit ? `Box exceeds the ${MAX_ATLAS_PAGES}-page limit` : undefined}
                      className="flex-1 bg-forest-700 px-3 py-1.5 font-mono text-xs text-cream-50 hover:bg-forest-600 disabled:opacity-50"
                    >
                      {saving ? "Saving…" : pendingOverLimit ? "Too Large" : "Confirm Box"}
                    </button>
                    <button
                      type="button"
                      onClick={cancelPendingExtent}
                      disabled={saving}
                      className="flex-1 border border-bark-400 bg-cream-50 px-3 py-1.5 font-mono text-xs text-bark-700 hover:bg-parchment-200 disabled:opacity-50"
                    >
                      Cancel
                    </button>
                  </div>
                  {/* Box → location: keep the box's centre as a saved place instead. */}
                  <button
                    type="button"
                    onClick={() => void saveBoxAsLocation()}
                    disabled={saving}
                    className="border border-bark-400 bg-cream-50 px-3 py-1.5 font-mono text-[11px] text-bark-700 hover:bg-parchment-200 disabled:opacity-50"
                    title="Save this box's centre as an important location instead of the project extent"
                  >
                    Save Centre as Location
                  </button>
                </div>
              )}
            </section>

            {/* Locations */}
            <section className="flex flex-col gap-3 border-b border-bark-300 pb-5">
              <GeocodeSearch viewbox={project.extent} onPick={handleGeocodePick} />
              <LocationList
                locations={locations}
                scalePresets={SCALE_PRESETS}
                projectScaleId={project?.scalePresetId ?? DEFAULT_SCALE_PRESET_ID}
                onAdd={handleAddLocation}
                onDelete={handleDeleteLocation}
                onSetScale={handleSetLocationScale}
                onSetPin={handleSetLocationPin}
                onSetZoomLevels={handleSetLocationZoomLevels}
                onImport={handleImportCsv}
                onTrackPath={setTrackLine}
                onStartDrop={() => setDrawMode("location")}
              />
            </section>

            {/* Landmarks */}
            <section className="border-b border-bark-300 pb-5">
              <LandmarkImportControl
                projectId={projectId}
                extent={project.extent}
              />
            </section>

            {/* Generate */}
            <section>
              {/* Cover extent — only offered when there is no saved bounding box,
                  because an extent already tiles the grid. */}
              {project.extent === null && locations.length > 0 && (
                <label className="mb-3 flex items-start gap-2">
                  <input
                    type="checkbox"
                    checked={cover}
                    onChange={(e) => setCover(e.target.checked)}
                    className="mt-0.5 accent-forest-700"
                  />
                  <span className="flex flex-col gap-0.5">
                    <span className="font-mono text-[11px] uppercase tracking-widest text-bark-600">
                      Cover All Locations
                    </span>
                    <span className="font-mono text-[10px] text-bark-500">
                      Adds a page grid over the whole area containing your {locations.length} location
                      {locations.length === 1 ? "" : "s"}, before the location (L#) pages.
                    </span>
                  </span>
                </label>
              )}

              <label className="mb-3 flex items-start gap-2">
                <input
                  type="checkbox"
                  checked={route}
                  onChange={(e) => setRoute(e.target.checked)}
                  className="mt-0.5 accent-forest-700"
                />
                <span className="flex flex-col gap-0.5">
                  <span className="font-mono text-[11px] uppercase tracking-widest text-bark-600">
                    Generate Route Atlas
                  </span>
                  <span className="font-mono text-[10px] text-bark-500">
                    Adds corridor (R#) pages connecting your locations in order, alongside the location (L#) pages.
                  </span>
                </span>
              </label>
              {trackLine && (
                <label className="mb-3 ml-6 flex items-start gap-2">
                  <input
                    type="checkbox"
                    checked={followTrack}
                    disabled={!route}
                    onChange={(e) => setFollowTrack(e.target.checked)}
                    className="mt-0.5 accent-forest-700"
                  />
                  <span className="flex flex-col gap-0.5">
                    <span className="font-mono text-[11px] uppercase tracking-widest text-bark-600">
                      Follow the imported track
                    </span>
                    <span className="font-mono text-[10px] text-bark-500">
                      Corridor pages and the route line follow the {trackLine.length}-point line of the track you imported
                      instead of straight lines between stops. Kept until you delete a location or leave this page.
                    </span>
                  </span>
                </label>
              )}
              <label className="mb-3 flex items-start gap-2">
                <input
                  type="checkbox"
                  checked={challenge}
                  disabled={tier === 4 || locations.length < 2}
                  onChange={(e) => {
                    const on = e.target.checked;
                    setChallenge(on);
                    void saveRenderChoice({ challenge: on });
                  }}
                  className="mt-0.5 accent-forest-700"
                />
                <span className="flex flex-col gap-0.5">
                  <span className="font-mono text-[11px] uppercase tracking-widest text-bark-600">Explorer Challenge</span>
                  {tier === 4 ? <span className="font-mono text-[10px] text-bark-500">Not available at level 4.</span> : null}
                  {locations.length < 2 ? <span className="font-mono text-[10px] text-bark-500">Needs at least two locations.</span> : null}
                  <span className="font-mono text-[10px] text-bark-500">Adds three questions to each map page, and an answer key at the end. Levels 1 to 3.</span>
                </span>
              </label>
              {challenge && tier <= 3 ? (
                <div className="mb-3 ml-6 flex flex-col gap-2">
                  {tier >= 2 ? (
                    <label className="flex items-center gap-2">
                      <input type="checkbox" checked={challengeRamp} onChange={(e) => setChallengeRamp(e.target.checked)} className="accent-forest-700" />
                      <span className="font-mono text-[10px] text-bark-600">Start easy and get harder (levels 1 to {tier} in one book)</span>
                    </label>
                  ) : null}
                  <label className="flex items-center gap-2">
                    <span className="font-mono text-[10px] text-bark-600">Ask about the stop</span>
                    <select
                      aria-label="Challenge question reach"
                      value={Math.min(challengeSpacing, Math.max(1, locations.length - 1))}
                      onChange={(e) => setChallengeSpacing(Number(e.target.value))}
                      className="rounded border border-bark-300 bg-white px-1 font-mono text-[10px]"
                    >
                      <option value={1}>next</option>
                      <option value={2}>two ahead</option>
                      <option value={3}>three ahead</option>
                    </select>
                  </label>
                </div>
              ) : null}
              <label className="mb-3 flex items-start gap-2">
                <input
                  type="checkbox"
                  checked={includeLandmarks}
                  onChange={(e) => setIncludeLandmarks(e.target.checked)}
                  className="mt-0.5 accent-forest-700"
                />
                <span className="flex flex-col gap-0.5">
                  <span className="font-mono text-[11px] uppercase tracking-widest text-bark-600">
                    Include Landmarks
                  </span>
                  <span className="font-mono text-[10px] text-bark-500">
                    Draws your imported landmarks as map furniture, distinct from the L# location markers.
                  </span>
                </span>
              </label>
              <label className="mb-3 flex items-start gap-2">
                <input
                  type="checkbox"
                  checked={tableOfContents}
                  onChange={(e) => setTableOfContents(e.target.checked)}
                  className="mt-0.5 accent-forest-700"
                />
                <span className="flex flex-col gap-0.5">
                  <span className="font-mono text-[11px] uppercase tracking-widest text-bark-600">
                    Table of Contents
                  </span>
                  <span className="font-mono text-[10px] text-bark-500">
                    Opens the PDF with a contents page listing your locations and their page numbers.
                  </span>
                </span>
              </label>
              <label className="mb-3 flex items-start gap-2">
                <input type="checkbox" checked={overview} onChange={(e) => setOverview(e.target.checked)} className="mt-0.5 accent-forest-700" />
                <span className="flex flex-col gap-0.5">
                  <span className="font-mono text-[11px] uppercase tracking-widest text-bark-600">Overview Map</span>
                  <span className="font-mono text-[10px] text-bark-500">
                    A whole-trip index page showing every page's area, the route, and your stops.
                  </span>
                </span>
              </label>
              <label className="mb-3 flex items-start gap-2">
                <input type="checkbox" checked={referenceGrid} onChange={(e) => setReferenceGrid(e.target.checked)} className="mt-0.5 accent-forest-700" />
                <span className="flex flex-col gap-0.5">
                  <span className="font-mono text-[11px] uppercase tracking-widest text-bark-600">Reference Grid</span>
                  <span className="font-mono text-[10px] text-bark-500">
                    Draws an A–F / 1–8 locator grid on each page so you can write down grid coordinates.
                  </span>
                </span>
              </label>
              <label className="mb-3 flex items-start gap-2">
                <input type="checkbox" checked={notes} onChange={(e) => setNotes(e.target.checked)} className="mt-0.5 accent-forest-700" />
                <span className="flex flex-col gap-0.5">
                  <span className="font-mono text-[11px] uppercase tracking-widest text-bark-600">Notes Area</span>
                  <span className="font-mono text-[10px] text-bark-500">
                    Adds a foot-of-page notes strip (your saved notes + blank lines to write on).
                  </span>
                </span>
              </label>
              <label className="mb-3 flex items-start gap-2">
                <input type="checkbox" checked={cropMarks} onChange={(e) => setCropMarks(e.target.checked)} className="mt-0.5 accent-forest-700" />
                <span className="flex flex-col gap-0.5">
                  <span className="font-mono text-[11px] uppercase tracking-widest text-bark-600">Crop Marks</span>
                  <span className="font-mono text-[10px] text-bark-500">
                    Small corner marks just outside each map, to trim a sheet to its map and tape it to the next. The map itself does not change.
                  </span>
                </span>
              </label>
              <label className="mb-3 flex items-start gap-2">
                <input type="checkbox" checked={locatorInset} onChange={(e) => setLocatorInset(e.target.checked)} className="mt-0.5 accent-forest-700" />
                <span className="flex flex-col gap-0.5">
                  <span className="font-mono text-[11px] uppercase tracking-widest text-bark-600">Page Locator</span>
                  <span className="font-mono text-[10px] text-bark-500">
                    A tiny map of all the pages in each map's bottom-right corner, with this page filled in. Covers about an inch of map.
                  </span>
                </span>
              </label>
              <label className="mb-3 flex items-start gap-2">
                <input
                  type="checkbox"
                  checked={tier === 4 && worksheet}
                  disabled={tier !== 4}
                  onChange={(e) => {
                    const on = e.target.checked;
                    setWorksheet(on);
                    void saveRenderChoice({ worksheet: on });
                  }}
                  className="mt-0.5 accent-forest-700"
                />
                <span className="flex flex-col gap-0.5">
                  <span className="font-mono text-[11px] uppercase tracking-widest text-bark-600">Azimuth Worksheet</span>
                  {tier !== 4 ? (
                    <span className="font-mono text-[10px] text-bark-500">
                      Needs Tier 4: the worksheet is measured on the grid with the G-M angle, which only Tier 4 pages print.
                    </span>
                  ) : null}
                  <span className="font-mono text-[10px] text-bark-500">
                    Adds a practice page: measure the grid and magnetic azimuth and distance between your stops in order, with an answer key on its own page. Needs two or more locations.
                  </span>
                </span>
              </label>
              {tier === 4 && worksheet ? (
                <div className="mb-3 ml-5 flex flex-col gap-2">
                  {/* Landmark legs need the landmarks sent with the render, which only happens
                      with Include Landmarks on; offering them otherwise made a render the
                      worker then refused. */}
                  <label className="flex items-start gap-2">
                    <input
                      type="checkbox"
                      checked={includeLandmarks && worksheetLandmarks}
                      disabled={!includeLandmarks}
                      onChange={(e) => {
                        const on = e.target.checked;
                        setWorksheetLandmarks(on);
                        void saveRenderChoice({ worksheetLandmarks: on });
                      }}
                      className="mt-0.5 accent-forest-700"
                    />
                    <span className="flex flex-col gap-0.5">
                      <span className="font-mono text-[11px] uppercase tracking-widest text-bark-600">Legs To Nearby Landmarks</span>
                      {!includeLandmarks ? (
                        <span className="font-mono text-[10px] text-bark-500">Turn on Include Landmarks to use landmarks in the worksheet.</span>
                      ) : null}
                    </span>
                  </label>
                  <WorksheetLegsEditor ends={legEnds} value={validLegs} onChange={(next) => void saveWorksheetLegs(next)} />
                  {hiddenLegs.length > 0 ? (
                    <div role="status" className="flex flex-col gap-1 border-l-2 border-amber-600 pl-2 font-mono text-[10px] text-bark-600">
                      <span className="uppercase tracking-widest">
                        {hiddenLegs.length === 1 ? "1 saved leg is not in the worksheet" : `${hiddenLegs.length} saved legs are not in the worksheet`}
                      </span>
                      <ul className="flex flex-col gap-1">
                        {hiddenLegs.map((h, i) => (
                          <li key={`${h.leg.from}>${h.leg.to}-${i}`}>
                            {h.label}: left out because {h.reason}.{" "}
                            <button
                              type="button"
                              className="underline"
                              aria-label={`Delete saved leg ${h.label}`}
                              onClick={() => void saveWorksheetLegs(validLegs, h.leg)}
                            >
                              Delete
                            </button>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                </div>
              ) : null}
              <div className="mb-3">
                <BasemapOptions
                  value={{ basemap, panelFormat, panelQuality, panelZoomStep }}
                  panelChoices={panelChoices}
                  mixedScales={mixedScales}
                  onChange={(next) => {
                    setBasemap(next.basemap);
                    setPanelFormat(next.panelFormat);
                    setPanelQuality(next.panelQuality);
                    setPanelZoomStep(next.panelZoomStep);
                  }}
                />
              </div>
              <GenerateButton
                projectId={projectId}
                options={{
                  tier,
                  route,
                  cover,
                  includeLandmarks,
                  tableOfContents,
                  overview,
                  referenceGrid,
                  notes,
                  basemap,
                  panelFormat,
                  panelQuality,
                  panelWidthPx,
                  cropMarks,
                  locatorInset,
                  worksheet: tier === 4 && worksheet,
                  challenge,
                  challengeRamp,
                  challengeSpacing: Math.min(challengeSpacing, Math.max(1, locations.length - 1)),
                  worksheetLandmarks: includeLandmarks && worksheetLandmarks,
                  worksheetLegs: wireLegs,
                  routePath: followTrack ? trackLine : null,
                } satisfies RenderOptionsState}
                disabled={!hasGeometry || savedOverLimit}
              />
              {!hasGeometry && (
                <p className="mt-1 font-mono text-[10px] text-bark-500">
                  Set a bounding box or add a location to generate an atlas.
                </p>
              )}
              {savedOverLimit && (
                <p className="mt-1 font-mono text-[10px] font-bold text-campfire-700">
                  ⚠ The current bounding box ≈ {savedPageCount} pages, over the {MAX_ATLAS_PAGES}-page limit. Shrink the box before generating.
                </p>
              )}
            </section>

            {/* Render history — its own component so what it draws can be
                tested (this page imports MapPreview, which jsdom cannot load),
                including the resolution each finished atlas actually printed at. */}
            <RenderHistory pdfs={pdfHistory} onRefresh={() => void refreshPdfHistory()} />
            <PrintCheckLink />
          </div>
        </aside>
      </div>
    </div>
  );
}

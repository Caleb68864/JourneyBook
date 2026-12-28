// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, act, waitFor, fireEvent } from "@testing-library/react";
import type { Project } from "../api/client";
import type { PageSetupProps, PageSetupValue } from "../components/PageSetup";
import type { BasemapOptionsProps } from "../components/BasemapOptions";
import type { RenderOptionsState } from "../lib/render-options";

/**
 * The editor is the one hop the component tests cannot see. `PageSetup` and
 * `BasemapOptions` are each tested up to their callbacks, and `api.projects.patch`
 * and `GenerateButton` are tested from their inputs. What sits between them is
 * `ProjectEditorPage`: it feeds the saved project into `PageSetup`, sends
 * `PageSetup`'s change to `patch`, and copies `BasemapOptions` state into the
 * `options` that `GenerateButton` posts. Drop any one of those props and every
 * other suite stays green.
 *
 * The children are replaced with probes that record their props, so this tests
 * the editor's wiring only. The children's own behaviour is covered in their
 * own files.
 */

const seen = vi.hoisted(() => ({
  pageSetup: [] as PageSetupProps[],
  basemap: [] as BasemapOptionsProps[],
  generate: [] as { options: RenderOptionsState }[],
}));

vi.mock("../components/PageSetup", () => ({
  PageSetup: (props: PageSetupProps) => {
    seen.pageSetup.push(props);
    return <div data-testid="page-setup-probe" />;
  },
}));
vi.mock("../components/BasemapOptions", () => ({
  BasemapOptions: (props: BasemapOptionsProps) => {
    seen.basemap.push(props);
    return <div data-testid="basemap-probe" />;
  },
}));
vi.mock("../components/GenerateButton", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../components/GenerateButton")>();
  return {
  ...actual,
  GenerateButton: (props: { options: RenderOptionsState; projectId: string; disabled?: boolean }) => {
    seen.generate.push(props);
    return <actual.GenerateButton {...props} />;
  },
  };
});
// The map is maplibre and needs WebGL; nothing here is about it.
vi.mock("../components/MapPreview", () => ({ MapPreview: () => <div /> }));

const PROJECT: Project = {
  id: "p1",
  name: "Sandhills",
  scalePresetId: "usgs-7-5-min",
  orientation: "Landscape",
  overlap: 0.1,
  explorerName: null,
  atlasDate: null,
  margins: { top: 0.75, right: 0.6, bottom: 0.8, left: 0.9, gutter: 0.3 },
  extent: [-98, 41, -97.9, 41.1],
  createdAt: "2026-09-09T00:00:00Z",
  updatedAt: "2026-09-09T00:00:00Z",
  worksheetLegs: [],
  mapTier: null,
  worksheet: false,
  worksheetLandmarks: false,
  challenge: false,
};

const { api } = await import("../api/client");
const { toPageSpec } = await import("../lib/page-estimate");
const { LETTER_PORTRAIT, SCALE_PRESETS, panelWidthPxFor } = await import("@journeybook/atlas-core");
const { ProjectEditorPage } = await import("./ProjectEditorPage");

beforeEach(() => {
  seen.pageSetup.length = 0;
  seen.basemap.length = 0;
  seen.generate.length = 0;
  vi.spyOn(api.projects, "get").mockResolvedValue(PROJECT);
  vi.spyOn(api.locations, "list").mockResolvedValue([]);
  vi.spyOn(api.generatedPdfs, "list").mockResolvedValue([]);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

async function renderEditor() {
  render(<ProjectEditorPage projectId="p1" onBack={() => {}} />);
  await screen.findByTestId("page-setup-probe");
  await screen.findByTestId("basemap-probe");
}

describe("ProjectEditorPage wires page setup", () => {
  it("[BEHAVIORAL] hands PageSetup the saved project's setup", async () => {
    await renderEditor();
    expect(seen.pageSetup.at(-1)!.value).toEqual({
      orientation: "Landscape",
      overlap: 0.1,
      margins: { top: 0.75, right: 0.6, bottom: 0.8, left: 0.9, gutter: 0.3 },
    });
  });

  it("[BEHAVIORAL] saves a PageSetup change through api.projects.patch", async () => {
    const next: PageSetupValue = {
      orientation: "Portrait",
      overlap: 0.05,
      margins: { top: 0.5, right: 0.5, bottom: 0.5, left: 0.5, gutter: 0.25 },
    };
    const patch = vi
      .spyOn(api.projects, "patch")
      .mockImplementation(async (p, changes) => ({ ...p, ...changes }) as Project);
    await renderEditor();

    await act(async () => seen.pageSetup.at(-1)!.onChange(next));

    expect(patch).toHaveBeenCalledTimes(1);
    expect(patch.mock.calls[0]![0].id).toBe("p1");
    expect(patch.mock.calls[0]![1]).toEqual(next);
    // And the saved value comes back into the control.
    await waitFor(() => expect(seen.pageSetup.at(-1)!.value).toEqual(next));
  });

  it("[BEHAVIORAL] asks the engine for the page count of the candidate setup", async () => {
    await renderEditor();
    const estimate = seen.pageSetup.at(-1)!.estimatePagesFor!;
    const portrait = estimate({ ...seen.pageSetup.at(-1)!.value, orientation: "Portrait" });
    const landscape = estimate(seen.pageSetup.at(-1)!.value);
    expect(portrait).toBeGreaterThan(0);
    expect(landscape).toBeGreaterThan(0);
  });
});

describe("ProjectEditorPage wires Explorer Challenge", () => {
  it("T06: starts unchecked and saves the choice when clicked", async () => {
    vi.spyOn(api.locations, "list").mockResolvedValue([
      { id: "a", projectId: "p1", name: "First", lng: -96.7, lat: 40.8, label: "L1" },
      { id: "b", projectId: "p1", name: "Second", lng: -96.68, lat: 40.81, label: "L2" },
    ] as never);
    const patch = vi.spyOn(api.projects, "patch").mockImplementation(async (p, changes) => ({ ...p, ...changes }));
    await renderEditor();
    const checkbox = screen.getByRole("checkbox", { name: /explorer challenge/i }) as HTMLInputElement;
    expect(checkbox.checked).toBe(false);
    fireEvent.click(checkbox);
    await waitFor(() => expect(patch).toHaveBeenCalledWith(expect.anything(), { challenge: true }));
    expect(seen.generate.at(-1)!.options.challenge).toBe(true);
  });

  it("T07: loads a saved challenge as checked", async () => {
    vi.spyOn(api.projects, "get").mockResolvedValue({ ...PROJECT, challenge: true });
    await renderEditor();
    expect((screen.getByRole("checkbox", { name: /explorer challenge/i }) as HTMLInputElement).checked).toBe(true);
  });

  it("T08: explains and disables the choice at level 4 and with fewer than two locations", async () => {
    vi.spyOn(api.projects, "get").mockResolvedValue({ ...PROJECT, mapTier: 4 });
    await renderEditor();
    expect((screen.getByRole("checkbox", { name: /explorer challenge/i }) as HTMLInputElement).disabled).toBe(true);
    expect(screen.getByText("Not available at level 4.")).toBeTruthy();

    cleanup();
    vi.spyOn(api.projects, "get").mockResolvedValue(PROJECT);
    vi.spyOn(api.locations, "list").mockResolvedValue([{ id: "a", projectId: "p1", name: "Only", lng: -96.7, lat: 40.8, label: "L1" }] as never);
    await renderEditor();
    expect((screen.getByRole("checkbox", { name: /explorer challenge/i }) as HTMLInputElement).disabled).toBe(true);
    expect(screen.getByText("Needs at least two locations.")).toBeTruthy();
  });

  it("T09: clicking Generate sends challenge in the render request", async () => {
    vi.spyOn(api.locations, "list").mockResolvedValue([
      { id: "a", projectId: "p1", name: "First", lng: -96.7, lat: 40.8, label: "L1" },
      { id: "b", projectId: "p1", name: "Second", lng: -96.68, lat: 40.81, label: "L2" },
    ] as never);
    vi.spyOn(api.projects, "get").mockResolvedValue({ ...PROJECT, challenge: true });
    const fetchMock = vi.fn(async (url: string, _init?: RequestInit) => String(url).includes("/render")
      ? new Response(JSON.stringify({ generatedPdfId: "pdf1", status: "Pending", downloadUrl: "/download", statusUrl: "/status" }), { status: 202, headers: { "Content-Type": "application/json" } })
      : new Response(JSON.stringify({ id: "pdf1", status: "Completed", errorMessage: null }), { status: 200, headers: { "Content-Type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("open", vi.fn());
    await renderEditor();
    fireEvent.click(screen.getByRole("button", { name: /generate atlas pdf/i }));
    await waitFor(() => expect(fetchMock.mock.calls.some(([url]) => url.includes("/render"))).toBe(true));
    const renderCall = fetchMock.mock.calls.find(([url]) => url.includes("/render"))!;
    expect(JSON.parse(String(renderCall[1]?.body))).toMatchObject({ tier: 1, challenge: true });
  });
});

describe("ProjectEditorPage wires the basemap options", () => {
  it("[CONTROL] starts from the engine's defaults", async () => {
    await renderEditor();
    expect(seen.basemap.at(-1)!.value).toEqual({ basemap: true, panelFormat: null, panelQuality: null, panelZoomStep: 0 });
    expect(seen.generate.at(-1)!.options).toMatchObject({
      basemap: true,
      panelFormat: null,
      panelQuality: null,
      panelWidthPx: null,
    });
  });

  it("[BEHAVIORAL] a BasemapOptions change reaches what Generate posts", async () => {
    await renderEditor();

    await act(async () =>
      seen.basemap.at(-1)!.onChange({ basemap: true, panelFormat: "jpeg", panelQuality: 60, panelZoomStep: 0 }),
    );

    expect(seen.basemap.at(-1)!.value).toEqual({ basemap: true, panelFormat: "jpeg", panelQuality: 60, panelZoomStep: 0 });
    expect(seen.generate.at(-1)!.options).toMatchObject({ basemap: true, panelFormat: "jpeg", panelQuality: 60 });

    await act(async () =>
      seen.basemap.at(-1)!.onChange({ basemap: false, panelFormat: "jpeg", panelQuality: 60, panelZoomStep: 0 }),
    );
    expect(seen.generate.at(-1)!.options.basemap).toBe(false);
  });

  it("[BEHAVIORAL] a resolution step reaches Generate as a width sized for the project's own page", async () => {
    await renderEditor();
    // The project is Landscape with non-default margins and a gutter, at 1:24,000.
    const page = toPageSpec(PROJECT);
    const base = panelWidthPxFor(SCALE_PRESETS.find((s) => s.id === "usgs-7-5-min")!, page);
    expect(base).not.toBe(panelWidthPxFor(SCALE_PRESETS.find((s) => s.id === "usgs-7-5-min")!, LETTER_PORTRAIT));

    // The choices handed to the control are this project's, at its extent's latitude.
    expect(seen.basemap.at(-1)!.panelChoices.map((c) => c.panelWidthPx)).toEqual([Math.ceil(base / 2), null, base * 2]);
    expect(seen.basemap.at(-1)!.panelChoices.find((c) => c.step === 0)!.note).toMatch(/41°N/);

    await act(async () =>
      seen.basemap.at(-1)!.onChange({ basemap: true, panelFormat: null, panelQuality: null, panelZoomStep: -1 }),
    );
    expect(seen.generate.at(-1)!.options.panelWidthPx).toBe(Math.ceil(base / 2));
  });
});

describe("ProjectEditorPage wires the Stage 1D furniture", () => {
  it("[BEHAVIORAL] Crop Marks and Page Locator start off and reach what Generate posts", async () => {
    await renderEditor();
    expect(seen.generate.at(-1)!.options).toMatchObject({ cropMarks: false, locatorInset: false });

    fireEvent.click(screen.getByRole("checkbox", { name: /crop marks/i }));
    expect(seen.generate.at(-1)!.options).toMatchObject({ cropMarks: true, locatorInset: false });

    fireEvent.click(screen.getByRole("checkbox", { name: /page locator/i }));
    expect(seen.generate.at(-1)!.options).toMatchObject({ cropMarks: true, locatorInset: true });

    expect(seen.generate.at(-1)!.options).toMatchObject({ worksheet: false });
    fireEvent.change(screen.getByLabelText("Map Tier"), { target: { value: "4" } });
    fireEvent.click(screen.getByRole("checkbox", { name: /azimuth worksheet/i }));
    expect(seen.generate.at(-1)!.options).toMatchObject({ worksheet: true });
  });
});

describe("ProjectEditorPage wires the worksheet's legs", () => {
  it("[BEHAVIORAL] the landmark-legs box and a hand-picked leg reach what Generate posts", async () => {
    vi.spyOn(api.locations, "list").mockResolvedValue([
      { id: "a", projectId: "p1", name: "Capitol", lng: -96.7, lat: 40.81, label: "L1" },
      { id: "b", projectId: "p1", name: "Haymarket", lng: -96.71, lat: 40.82, label: "L2" },
    ] as never);
    const landmarks = vi.spyOn(api.landmarks, "list").mockResolvedValue([{ id: "w", projectId: "p1", name: "Water Tower", lng: -96.7, lat: 40.81, category: "Tower" }] as never);
    await renderEditor();

    // Nothing to pick until the worksheet is on; then the landmarks are fetched.
    expect(screen.queryByLabelText("Leg start")).toBeNull();
    fireEvent.change(screen.getByLabelText("Map Tier"), { target: { value: "4" } });
    fireEvent.click(screen.getByRole("checkbox", { name: /azimuth worksheet/i }));
    await waitFor(() => expect(landmarks).toHaveBeenCalledWith("p1"));
    // Both selects offer it (start and finish).
    expect(await screen.findAllByRole("option", { name: "Water Tower (landmark)" })).toHaveLength(2);

    fireEvent.click(screen.getByRole("checkbox", { name: /legs to nearby landmarks/i }));
    // Options carry the location's id and the landmark's name; the request gets "L2" for the
    // location's current position, so deleting another location cannot rebind the leg.
    fireEvent.change(screen.getByLabelText("Leg start"), { target: { value: "loc:b" } });
    fireEvent.change(screen.getByLabelText("Leg finish"), { target: { value: "lm:Water Tower" } });
    fireEvent.click(screen.getByRole("button", { name: "Add leg" }));

    expect(seen.generate.at(-1)!.options).toMatchObject({
      worksheet: true,
      worksheetLandmarks: true,
      worksheetLegs: [{ from: "L2", to: "Water Tower" }],
    });
  });

  it("[BEHAVIORAL] with Include Landmarks off, no landmark legs are offered or sent", async () => {
    vi.spyOn(api.locations, "list").mockResolvedValue([
      { id: "a", projectId: "p1", name: "Capitol", lng: -96.7, lat: 40.81, label: "L1" },
      { id: "b", projectId: "p1", name: "Haymarket", lng: -96.71, lat: 40.82, label: "L2" },
    ] as never);
    vi.spyOn(api.landmarks, "list").mockResolvedValue([{ id: "w", projectId: "p1", name: "Water Tower", lng: -96.7, lat: 40.81, category: "Tower" }] as never);
    await renderEditor();
    fireEvent.change(screen.getByLabelText("Map Tier"), { target: { value: "4" } });
    fireEvent.click(screen.getByRole("checkbox", { name: /azimuth worksheet/i }));
    expect(await screen.findAllByRole("option", { name: "Water Tower (landmark)" })).toHaveLength(2);
    fireEvent.change(screen.getByLabelText("Leg finish"), { target: { value: "lm:Water Tower" } });
    fireEvent.click(screen.getByRole("button", { name: "Add leg" }));
    fireEvent.click(screen.getByRole("checkbox", { name: /legs to nearby landmarks/i }));

    fireEvent.click(screen.getByRole("checkbox", { name: /include landmarks/i }));

    expect(screen.queryAllByRole("option", { name: "Water Tower (landmark)" })).toHaveLength(0);
    expect((screen.getByRole("checkbox", { name: /legs to nearby landmarks/i }) as HTMLInputElement).disabled).toBe(true);
    expect(seen.generate.at(-1)!.options).toMatchObject({ worksheetLandmarks: false, worksheetLegs: [] });
  });

  it("[BEHAVIORAL] below Tier 4 the worksheet is off and cannot be turned on", async () => {
    await renderEditor();
    fireEvent.change(screen.getByLabelText("Map Tier"), { target: { value: "3" } });
    const box = screen.getByRole("checkbox", { name: /azimuth worksheet/i }) as HTMLInputElement;
    expect(box.disabled).toBe(true);
    expect(screen.getByText(/Needs Tier 4/)).toBeTruthy();
    expect(seen.generate.at(-1)!.options).toMatchObject({ worksheet: false });
  });

  it("[BEHAVIORAL] loads the legs saved with the project, and saves a new one with it", async () => {
    // The landmark leg is hidden (Include Landmarks is off), and must survive the save.
    vi.spyOn(api.projects, "get").mockResolvedValue({ ...PROJECT, worksheetLegs: [{ from: "loc:b", to: "loc:a" }, { from: "loc:a", to: "lm:Water Tower" }] });
    vi.spyOn(api.locations, "list").mockResolvedValue([
      { id: "a", projectId: "p1", name: "Capitol", lng: -96.7, lat: 40.81, label: "L1" },
      { id: "b", projectId: "p1", name: "Haymarket", lng: -96.71, lat: 40.82, label: "L2" },
    ] as never);
    vi.spyOn(api.landmarks, "list").mockResolvedValue([]);
    const patch = vi.spyOn(api.projects, "patch").mockImplementation(async (p, changes) => ({ ...p, ...changes }));
    await renderEditor();
    fireEvent.change(screen.getByLabelText("Map Tier"), { target: { value: "4" } });
    fireEvent.click(screen.getByRole("checkbox", { name: /azimuth worksheet/i }));

    // The saved leg is there after a reload, and goes to the engine by current position.
    expect(await screen.findByText(/L2 Haymarket to L1 Capitol/)).toBeTruthy();
    expect(seen.generate.at(-1)!.options).toMatchObject({ worksheetLegs: [{ from: "L2", to: "L1" }] });

    fireEvent.change(screen.getByLabelText("Leg start"), { target: { value: "loc:a" } });
    fireEvent.change(screen.getByLabelText("Leg finish"), { target: { value: "loc:b" } });
    fireEvent.click(screen.getByRole("button", { name: "Add leg" }));
    await waitFor(() =>
      expect(patch).toHaveBeenCalledWith(expect.anything(), {
        worksheetLegs: [{ from: "loc:b", to: "loc:a" }, { from: "loc:a", to: "loc:b" }, { from: "loc:a", to: "lm:Water Tower" }],
      }),
    );
  });

  it("[BEHAVIORAL] opens with the tier and worksheet switches saved with the project, and saves a change", async () => {
    vi.spyOn(api.projects, "get").mockResolvedValue({ ...PROJECT, mapTier: 4, worksheet: true, worksheetLandmarks: true });
    vi.spyOn(api.landmarks, "list").mockResolvedValue([]);
    const patch = vi.spyOn(api.projects, "patch").mockImplementation(async (p, changes) => ({ ...p, ...changes }));
    await renderEditor();
    await waitFor(() => expect(seen.generate.at(-1)!.options).toMatchObject({ tier: 4, worksheet: true, worksheetLandmarks: true }));
    expect((screen.getByRole("checkbox", { name: /azimuth worksheet/i }) as HTMLInputElement).checked).toBe(true);

    fireEvent.change(screen.getByLabelText("Map Tier"), { target: { value: "3" } });
    await waitFor(() => expect(patch).toHaveBeenCalledWith(expect.anything(), { mapTier: 3 }));
    fireEvent.change(screen.getByLabelText("Map Tier"), { target: { value: "4" } });
    fireEvent.click(screen.getByRole("checkbox", { name: /legs to nearby landmarks/i }));
    await waitFor(() => expect(patch).toHaveBeenCalledWith(expect.anything(), { worksheetLandmarks: false }));
    fireEvent.click(screen.getByRole("checkbox", { name: /azimuth worksheet/i }));
    await waitFor(() => expect(patch).toHaveBeenCalledWith(expect.anything(), { worksheet: false }));
  });

  it("[BEHAVIORAL] says which saved legs are left out and why, and can delete one", async () => {
    vi.spyOn(api.projects, "get").mockResolvedValue({
      ...PROJECT,
      mapTier: 4,
      worksheet: true,
      worksheetLegs: [{ from: "loc:a", to: "lm:Old Mill" }, { from: "loc:a", to: "loc:a" }],
    });
    vi.spyOn(api.locations, "list").mockResolvedValue([{ id: "a", projectId: "p1", name: "Capitol", lng: -96.7, lat: 40.81, label: "L1" }] as never);
    vi.spyOn(api.landmarks, "list").mockResolvedValue([{ id: "w", projectId: "p1", name: "Water Tower", lng: -96.7, lat: 40.81, category: "Tower" }] as never);
    const patch = vi.spyOn(api.projects, "patch").mockImplementation(async (p, changes) => ({ ...p, ...changes }));
    await renderEditor();

    // Its landmark is gone (renamed or removed): said, not silently dropped.
    const note = await screen.findByRole("status");
    expect(note.textContent).toMatch(/1 saved leg is not in the worksheet/);
    expect(note.textContent).toMatch(/L1 Capitol to Old Mill: left out because no landmark named "Old Mill" is in this project now/);

    // With Include Landmarks off, the reason changes.
    fireEvent.click(screen.getByRole("checkbox", { name: /include landmarks/i }));
    expect((await screen.findByRole("status")).textContent).toMatch(/Include Landmarks is off/);

    fireEvent.click(screen.getByRole("button", { name: "Delete saved leg L1 Capitol to Old Mill" }));
    await waitFor(() => expect(patch).toHaveBeenCalledWith(expect.anything(), { worksheetLegs: [{ from: "loc:a", to: "loc:a" }] }));
    expect(screen.queryByRole("status")).toBeNull();
  });
});

describe("ProjectEditorPage follows an imported track", () => {
  it("[BEHAVIORAL] an imported GPX line reaches Generate as routePath only with Route on and the box ticked", async () => {
    vi.spyOn(api.locations, "list").mockResolvedValue([]);
    vi.spyOn(api.locations, "import").mockResolvedValue({ imported: 3, locations: [] } as never);
    await renderEditor();
    expect(screen.queryByRole("checkbox", { name: /follow the imported track/i })).toBeNull();

    const gpx = '<gpx><trk><trkseg><trkpt lat="40.80" lon="-96.70"/><trkpt lat="40.81" lon="-96.68"/><trkpt lat="40.80" lon="-96.66"/></trkseg></trk></gpx>';
    const file = new File([gpx], "ridge.gpx");
    Object.defineProperty(file, "text", { value: async () => gpx });
    fireEvent.change(screen.getByLabelText(/import csv, json, gpx or kml/i), { target: { files: [file] } });
    const follow = (await screen.findByRole("checkbox", { name: /follow the imported track/i })) as HTMLInputElement;

    // Route is off: the box is disabled and no path travels.
    expect(follow.disabled).toBe(true);
    expect(seen.generate.at(-1)!.options.routePath).toBeTruthy(); // held in the options; the request body drops it
    fireEvent.click(screen.getByRole("checkbox", { name: /generate route atlas/i }));
    expect(follow.disabled).toBe(false);
    expect(seen.generate.at(-1)!.options).toMatchObject({ route: true, routePath: [{ lng: -96.7, lat: 40.8 }, { lng: -96.68, lat: 40.81 }, { lng: -96.66, lat: 40.8 }] });
    fireEvent.click(follow);
    expect(seen.generate.at(-1)!.options.routePath).toBeNull();
    fireEvent.click(follow);
    expect(seen.generate.at(-1)!.options.routePath).toBeTruthy();

  });

  it("[BEHAVIORAL] deleting a location drops the held line", async () => {
    vi.spyOn(api.locations, "list").mockResolvedValue([
      { id: "a", projectId: "p1", name: "Capitol", lng: -96.7, lat: 40.81, label: "L1" },
    ] as never);
    vi.spyOn(api.locations, "import").mockResolvedValue({ imported: 3, locations: [] } as never);
    vi.spyOn(api.locations, "delete").mockResolvedValue(undefined as never);
    await renderEditor();
    const gpx = '<gpx><trk><trkseg><trkpt lat="40.80" lon="-96.70"/><trkpt lat="40.81" lon="-96.68"/></trkseg></trk></gpx>';
    const file = new File([gpx], "ridge.gpx");
    Object.defineProperty(file, "text", { value: async () => gpx });
    fireEvent.change(screen.getByLabelText(/import csv, json, gpx or kml/i), { target: { files: [file] } });
    await screen.findByRole("checkbox", { name: /follow the imported track/i });
    fireEvent.click(screen.getByRole("button", { name: "Remove Capitol" }));
    await waitFor(() => expect(screen.queryByRole("checkbox", { name: /follow the imported track/i })).toBeNull());
  });
});

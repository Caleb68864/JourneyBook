// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { LocationList } from "./LocationList";

/** The DOM half: the picker offers JSON, and what reaches `onImport` is always CSV. */

function renderList(onImport: (csv: string) => Promise<number>, onTrackPath?: (path: { lng: number; lat: number }[] | null) => void) {
  const noop = async () => {};
  render(
    <LocationList
      locations={[]}
      scalePresets={[{ id: "usgs-7-5-min", label: "1:24,000", ratio: 24000 }]}
      projectScaleId="usgs-7-5-min"
      onAdd={noop}
      onDelete={noop}
      onSetScale={noop}
      onSetPin={noop}
      onSetZoomLevels={noop}
      onImport={onImport}
      onTrackPath={onTrackPath}
    />,
  );
  return screen.getByLabelText(/import csv, json, gpx or kml/i) as HTMLInputElement;
}

function pick(input: HTMLInputElement, text: string, name = "stops.journeybook.json") {
  const file = new File([text], name);
  // jsdom's File has no text().
  Object.defineProperty(file, "text", { value: async () => text });
  fireEvent.change(input, { target: { files: [file] } });
}

describe("LocationList import", () => {
  afterEach(cleanup);

  it("T10: accepts GPX and KML and exposes the stops input by label", () => {
    expect(renderList(async () => 0).accept).toMatch(/\.gpx/);
    expect(screen.getByLabelText("Stops from a track file")).toBeTruthy();
    expect((screen.getByLabelText(/import csv, json, gpx or kml/i) as HTMLInputElement).accept).toMatch(/\.kml/);
  });

  it("T07: imports a GPX file once and announces its count", async () => {
    const onImport = vi.fn(async () => 3);
    const input = renderList(onImport);
    const gpx = '<gpx><trk><name>Ridge Walk</name><trkseg><trkpt lat="40.80" lon="-96.70"/><trkpt lat="40.81" lon="-96.68"/><trkpt lat="40.80" lon="-96.66"/></trkseg></trk></gpx>';
    pick(input, gpx, "ridge.gpx");
    await waitFor(() => expect(onImport).toHaveBeenCalledTimes(1));
    expect(onImport).toHaveBeenCalledWith("name,lng,lat,notes,scale,pin,color,zoom\nRidge Walk 1,-96.7,40.8,,,,,\nRidge Walk 2,-96.68,40.81,,,,,\nRidge Walk 3,-96.66,40.8,,,,,\n");
    await screen.findByText("Imported 3 locations.");
  });

  it("T08: applies the chosen stop count and refuses an invalid count", async () => {
    const onImport = vi.fn(async (_csv: string) => 4);
    const input = renderList(onImport);
    fireEvent.change(screen.getByLabelText("Stops from a track file"), { target: { value: "4" } });
    const points = Array.from({ length: 20 }, (_, i) => `<trkpt lat="40.${String(i).padStart(2,"0")}" lon="-96.${String(i).padStart(2,"0")}"/>`).join("");
    pick(input, `<gpx><trk><name>Line</name><trkseg>${points}</trkseg></trk></gpx>`, "line.gpx");
    await waitFor(() => expect(onImport).toHaveBeenCalledTimes(1));
    expect(onImport.mock.calls[0]?.[0].split("\n")).toHaveLength(6);
    fireEvent.change(screen.getByLabelText("Stops from a track file"), { target: { value: "1" } });
    pick(input, `<gpx><trk><name>Line</name><trkseg>${points}</trkseg></trk></gpx>`, "line.gpx");
    await screen.findByText("Stops must be a whole number from 2 to 50.");
    expect(onImport).toHaveBeenCalledTimes(1);
  });

  it("T09: shows a broken track parser error and imports nothing", async () => {
    const onImport = vi.fn(async () => 0);
    pick(renderList(onImport), '<gpx><trk><trkseg><trkpt lat="x" lon="1"/></trkseg></trk></gpx>', "broken.gpx");
    await screen.findByText("trkpt 1: needs a numeric latitude and longitude in range.");
    expect(onImport).not.toHaveBeenCalled();
  });

  it("[BEHAVIORAL] sends a project backup to the importer as CSV", async () => {
    const onImport = vi.fn(async () => 1);
    pick(renderList(onImport), JSON.stringify({ project: {}, locations: [{ name: "Camp", lng: -97, lat: 41 }] }));

    await waitFor(() => expect(onImport).toHaveBeenCalledTimes(1));
    expect(onImport).toHaveBeenCalledWith("name,lng,lat,notes,scale,pin,color,zoom\nCamp,-97,41,,,,,\n");
    await screen.findByText("Imported 1 location.");
  });

  it("shows why a bad backup was refused and imports nothing", async () => {
    const onImport = vi.fn(async () => 0);
    pick(renderList(onImport), '{"project":{}}');

    await screen.findByText(/array of locations/);
    expect(onImport).not.toHaveBeenCalled();
  });

  it("T30: refuses a file over 5 MB without reading it", async () => {
    const onImport = vi.fn(async () => 1);
    const input = renderList(onImport);
    const file = new File(["x"], "huge.gpx");
    const text = vi.fn(async () => "x");
    Object.defineProperty(file, "size", { value: 5 * 1024 * 1024 + 1 });
    Object.defineProperty(file, "text", { value: text });
    fireEvent.change(input, { target: { files: [file] } });
    await screen.findByText("That file is larger than 5 MB, so it was not read.");
    expect(text).not.toHaveBeenCalled();
    expect(onImport).not.toHaveBeenCalled();
  });

  it("T31: tells the page a track's line after a successful import, and nothing for a CSV", async () => {
    const onTrackPath = vi.fn();
    const input = renderList(async () => 3, onTrackPath);
    pick(input, "name,lng,lat\nA,-96.7,40.8\n", "a.csv");
    await screen.findByText("Imported 3 locations.");
    expect(onTrackPath).not.toHaveBeenCalled();
    const gpx = '<gpx><trk><trkseg><trkpt lat="40.80" lon="-96.70"/><trkpt lat="40.81" lon="-96.68"/><trkpt lat="40.80" lon="-96.66"/></trkseg></trk></gpx>';
    pick(input, gpx, "ridge.gpx");
    await waitFor(() => expect(onTrackPath).toHaveBeenCalledTimes(1));
    expect(onTrackPath).toHaveBeenCalledWith([{ lng: -96.7, lat: 40.8 }, { lng: -96.68, lat: 40.81 }, { lng: -96.66, lat: 40.8 }]);
  });
});

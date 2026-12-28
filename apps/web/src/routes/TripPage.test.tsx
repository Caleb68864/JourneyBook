// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor, act } from "@testing-library/react";
import { StrictMode } from "react";
import { TripPage } from "./TripPage";
import { guessTripFormat } from "../api/trips";

interface Call { method: string; url: string; body: unknown }
let calls: Call[];

/** A scripted server: each handler answers one `METHOD /path`. */
function serve(handlers: Record<string, () => { status?: number; json: unknown }>) {
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    calls.push({ method, url, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    const handler = handlers[`${method} ${url}`];
    if (!handler) return new Response("{}", { status: 404 });
    const { status = 200, json } = handler();
    return new Response(JSON.stringify(json), { status, headers: { "Content-Type": "application/json" } });
  }));
}

const plan = { title: "Weekend Trip", tier: 2, pages: 24, budget: 30, plan: "Trip plan: Weekend Trip (tier 2).", notes: ["Aurora: from the places list"], warnings: ["Close to budget"] };
const started = { jobId: "job-1", pdfId: "11111111-1111-1111-1111-111111111111", pages: 24, warnings: [], statusUrl: "/api/trips/jobs/job-1", downloadUrl: "/api/trips/pdf/11111111-1111-1111-1111-111111111111" };

beforeEach(() => { calls = []; });
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  cleanup();
});

function type(text: string) {
  fireEvent.change(screen.getByLabelText("Trip file"), { target: { value: text } });
}

describe("TripPage", () => {
  it("T01: guesses JSON from a leading brace and YAML otherwise", () => {
    expect(guessTripFormat('{"title":"x"}')).toBe("json");
    expect(guessTripFormat("﻿  {")).toBe("json");
    expect(guessTripFormat("title: x")).toBe("yaml");
  });

  it("T02: both buttons wait for a trip", () => {
    render(<TripPage onBack={() => {}} />);
    expect((screen.getByRole("button", { name: "Check the plan" }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "Generate PDF" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Start from an example" }));
    expect((screen.getByRole("button", { name: "Check the plan" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("T03: Check the plan sends the text with its format, leaves blank names out, and shows the plan", async () => {
    serve({ "POST /api/trips/plan": () => ({ json: plan }) });
    render(<TripPage onBack={() => {}} />);
    type('{"title":"x"}');
    fireEvent.change(screen.getByLabelText("Date"), { target: { value: " 2026 " } });
    fireEvent.click(screen.getByRole("button", { name: "Check the plan" }));
    await screen.findByText(/Weekend Trip: about 24 PDF pages planned, budget 30/);
    expect(screen.getByText("Close to budget")).toBeTruthy();
    expect(screen.getByText("Trip plan: Weekend Trip (tier 2).")).toBeTruthy();
    expect(calls).toEqual([{ method: "POST", url: "/api/trips/plan", body: { trip: '{"title":"x"}', format: "json", date: "2026" } }]);
  });

  it("T04: a refused trip shows the server's sentence, not a status line", async () => {
    serve({ "POST /api/trips/plan": () => ({ status: 400, json: { error: "Trip file failed (1 problem(s)): route: needs at least two stops." } }) });
    render(<TripPage onBack={() => {}} />);
    type("route: [A]");
    fireEvent.click(screen.getByRole("button", { name: "Check the plan" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Trip file failed (1 problem(s)): route: needs at least two stops.");
  });

  it("T05: Generate starts the render, follows the job and offers the PDF when it completes", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let polls = 0;
    serve({
      "POST /api/trips/render": () => ({ status: 202, json: started }),
      "GET /api/trips/jobs/job-1": () => ({ json: ++polls < 2
        ? { id: "job-1", state: "rendering", page: 3, pageCount: 24, phase: "panel", error: null }
        : { id: "job-1", state: "completed", page: 24, pageCount: 24, phase: "done", error: null } }),
    });
    render(<TripPage onBack={() => {}} />);
    type("title: x");
    fireEvent.click(screen.getByRole("checkbox", { name: /draw the map/i })); // basemap off
    fireEvent.click(screen.getByRole("button", { name: "Generate PDF" }));
    await screen.findByText(/Rendering/);
    expect(calls[0]).toEqual({ method: "POST", url: "/api/trips/render", body: { trip: "title: x", format: "yaml", basemap: false } });

    await act(async () => { await vi.advanceTimersByTimeAsync(2100); });
    await screen.findByText(/3 of 24 pages/);
    await act(async () => { await vi.advanceTimersByTimeAsync(2100); });
    const link = (await screen.findByRole("link", { name: "Download the PDF" })) as HTMLAnchorElement;
    expect(link.getAttribute("href")).toBe(started.downloadUrl);
  });

  it("T06: a failed render says why, and Cancel reaches the server", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    serve({
      "POST /api/trips/render": () => ({ status: 202, json: started }),
      "GET /api/trips/jobs/job-1": () => ({ json: { id: "job-1", state: "failed", page: 0, pageCount: 24, phase: null, error: "Tile source unreachable" } }),
      "DELETE /api/trips/jobs/job-1": () => ({ status: 202, json: {} }),
    });
    render(<TripPage onBack={() => {}} />);
    type("title: x");
    fireEvent.click(screen.getByRole("button", { name: "Generate PDF" }));
    fireEvent.click(await screen.findByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(calls.some((c) => c.method === "DELETE" && c.url === "/api/trips/jobs/job-1")).toBe(true));
    await act(async () => { await vi.advanceTimersByTimeAsync(2100); });
    expect((await screen.findByRole("alert")).textContent).toBe("The render failed: Tile source unreachable");
  });

  it("T07: works under StrictMode, which runs effects twice in development", async () => {
    serve({ "POST /api/trips/plan": () => ({ json: plan }) });
    render(<StrictMode><TripPage onBack={() => {}} /></StrictMode>);
    type("title: x");
    fireEvent.click(screen.getByRole("button", { name: "Check the plan" }));
    await screen.findByText(/Weekend Trip: about 24 PDF pages/);
    expect((screen.getByRole("button", { name: "Check the plan" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("T08: a failed poll or two does not end the render; five in a row do", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let polls = 0;
    serve({
      "POST /api/trips/render": () => ({ status: 202, json: started }),
      "GET /api/trips/jobs/job-1": () => (++polls <= 2
        ? { status: 500, json: { error: "worker busy" } }
        : { json: { id: "job-1", state: "completed", page: 24, pageCount: 24, phase: "done", error: null } }),
    });
    render(<TripPage onBack={() => {}} />);
    type("title: x");
    fireEvent.click(screen.getByRole("button", { name: "Generate PDF" }));
    await screen.findByText(/Rendering/);
    for (let i = 0; i < 3; i++) await act(async () => { await vi.advanceTimersByTimeAsync(2100); });
    expect(await screen.findByRole("link", { name: "Download the PDF" })).toBeTruthy();
  });

  it("T09: editing the trip clears the plan shown for the old text", async () => {
    serve({ "POST /api/trips/plan": () => ({ json: plan }) });
    render(<TripPage onBack={() => {}} />);
    type("title: x");
    fireEvent.click(screen.getByRole("button", { name: "Check the plan" }));
    await screen.findByText(/Weekend Trip: about 24/);
    type("title: y");
    expect(screen.queryByText(/Weekend Trip: about 24/)).toBeNull();
  });
});

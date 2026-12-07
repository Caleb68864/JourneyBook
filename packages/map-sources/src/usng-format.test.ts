import { describe, expect, it } from "vitest";
import { formatUsng, usngSquare } from "./usng-format.js";

const ridge = [
  { lng: -96.70, lat: 40.80 },
  { lng: -96.68, lat: 40.81 },
  { lng: -96.66, lat: 40.80 },
];

describe("USNG point formatting", () => {
  it("T01: formats Ridge Walk points at 1 m", () => {
    expect(ridge.map((point) => formatUsng(point))).toEqual([
      "14T PL 94024 19100", "14T PL 95682 20255", "14T PL 97399 19190",
    ]);
  });

  it("T02: formats Ridge Walk 1 km squares", () => {
    expect(ridge.map(usngSquare)).toEqual(["14T PL 9419", "14T PL 9520", "14T PL 9719"]);
  });

  it("T03: supports other precisions", () => {
    expect(formatUsng(ridge[1]!, 3)).toBe("14T PL 956 202");
    expect(formatUsng(ridge[1]!, 1)).toBe("14T PL 9 2");
  });

  it("T04: keeps a one digit zone unpadded", () => {
    expect(formatUsng({ lng: -157.5, lat: 19.6 })).toBe("4Q FG 57314 67909");
    // The spec's listed -155.5° coordinate is in zone 5; cover it with its actual MGRS value too.
    expect(formatUsng({ lng: -155.5, lat: 19.6 })).toBe("5Q KB 37767 69138");
  });

  it("T05: formats a southern hemisphere zone", () => {
    expect(formatUsng({ lng: 151.2, lat: -33.9 })).toBe("56H LH 33568 47473");
  });

  it.each([0, 6])("T06: rejects digits %i", (digits) => {
    expect(() => formatUsng(ridge[0]!, digits as 1)).toThrow("USNG digits must be 1 to 5.");
  });

  it("T07: rejects polar latitudes and accepts UTM limits", () => {
    for (const lat of [85, -81]) expect(() => formatUsng({ lng: 0, lat })).toThrow("USNG needs a UTM location; this point is in a polar region.");
    for (const lat of [84, -80]) expect(() => formatUsng({ lng: 0, lat })).not.toThrow();
  });

  it("T08: rejects invalid coordinates", () => {
    expect(() => formatUsng({ lng: 0, lat: Number.NaN })).toThrow("USNG needs a valid latitude and longitude.");
    expect(() => formatUsng({ lng: 200, lat: 0 })).toThrow("USNG needs a valid latitude and longitude.");
  });

  it("T09: truncates rather than rounds the easting", () => {
    expect(formatUsng(ridge[1]!)).toContain("95682");
    expect(formatUsng(ridge[1]!)).not.toContain("95683");
  });
});

import { describe, expect, it } from "vitest";
import * as atlas from "./index.js";

describe("scaffold exports", () => {
  it("T01: exports track parsing", () => {
    expect(typeof atlas.parseTrackFile).toBe("function");
    expect(typeof atlas.looksLikeTrackFile).toBe("function");
    expect(atlas.MAX_TRACK_POINTS).toBe(100000);
  });

  it("T02: exports track stop helpers", () => {
    expect(typeof atlas.pickStops).toBe("function");
    expect(typeof atlas.simplifyToCount).toBe("function");
    expect(typeof atlas.stopsToCsv).toBe("function");
    expect(typeof atlas.trackToLocationCsv).toBe("function");
    expect(typeof atlas.trackPath).toBe("function");
    expect(atlas.DEFAULT_TRACK_STOPS).toBe(10);
    expect(atlas.MIN_TRACK_STOPS).toBe(2);
    expect(atlas.MAX_TRACK_STOPS).toBe(50);
  });

  it("T03: exports Explorer Challenge helpers and titles", () => {
    expect(typeof atlas.buildChallenges).toBe("function");
    expect(typeof atlas.challengeStops).toBe("function");
    expect(typeof atlas.compassPoint).toBe("function");
    expect(typeof atlas.distanceAnswer).toBe("function");
    expect(atlas.CHALLENGE_TITLE).toBe("Explorer Challenge");
    expect(atlas.CHALLENGE_KEY_TITLE).toBe("Explorer Challenge Answers");
  });

  it("T04: recognizes XML-like track files after BOM and whitespace", () => {
    expect(atlas.looksLikeTrackFile("\uFEFF  <?xml version=\"1.0\"?><gpx/>")).toBe(true);
    expect(atlas.looksLikeTrackFile("name,lng,lat")).toBe(false);
    expect(atlas.looksLikeTrackFile("[{\"lng\":1}]")).toBe(false);
  });
});

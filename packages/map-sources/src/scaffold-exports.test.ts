import { describe, expect, it } from "vitest";
import { formatUsng, usngSquare } from "./index.js";

describe("scaffold exports", () => {
  it("T05: exports USNG formatters", () => {
    expect(typeof formatUsng).toBe("function");
    expect(typeof usngSquare).toBe("function");
  });
});

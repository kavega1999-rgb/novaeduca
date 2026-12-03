import { describe, expect, test } from "bun:test";
import { getContentProgress, isEvaluationContentReady } from "../src/lib/evaluation-content";

describe("evaluation content prerequisite", () => {
  test("missing material displays completed content progress at 100 percent", () => {
    expect(getContentProgress(null, 0)).toBe(100);
    expect(getContentProgress("   ", 25)).toBe(100);
  });
  test("material progress preserves the student's actual reading progress", () => {
    expect(getContentProgress("https://example.org/material.pdf", 25)).toBe(25);
  });
  test("students can advance without training content", () => {
    for (const url of [null, undefined, "", "   "]) {
      expect(isEvaluationContentReady(url, false)).toBe(true);
    }
  });
  test("existing material must still be viewed completely", () => {
    expect(isEvaluationContentReady("https://example.org/material.pdf", false)).toBe(false);
    expect(isEvaluationContentReady("https://example.org/material.pdf", true)).toBe(true);
  });
});
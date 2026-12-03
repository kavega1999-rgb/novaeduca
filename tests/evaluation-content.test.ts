import { describe, expect, test } from "bun:test";
import { isEvaluationContentReady } from "../src/lib/evaluation-content";

describe("evaluation content prerequisite", () => {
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
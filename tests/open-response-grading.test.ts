import { describe, expect, test } from "bun:test";
import { buildGradingContext, parseGrade } from "../supabase/functions/evaluate-open-response/grading";

const question = {
  trainingTitle: "SEGURIDAD DEL PACIENTE",
  questionText: "¿Cómo se identifica al paciente?",
  expectedAnswers: ["Verificar nombre completo y número de documento"],
  textResponse: "Compruebo su nombre y documento antes de atenderlo.",
  points: 10,
};

describe("open response grading without mandatory material", () => {
  test("missing training material keeps the question and saved expected answer as reference", () => {
    expect(buildGradingContext({ ...question, contentUrl: null })).toEqual(question);
  });
  test("adding material does not replace the AI-created question's saved reference", () => {
    expect(buildGradingContext({ ...question, contentUrl: "https://example.org/material.pdf" })).toEqual(question);
  });
  test("legacy open questions without a saved answer retain their question and topic", () => {
    expect(buildGradingContext({ ...question, expectedAnswers: [], contentUrl: null })).toEqual({ ...question, expectedAnswers: [] });
  });
  test("valid grading yields concrete earned points", () => {
    expect(parseGrade('{"score_percentage":80,"feedback":"Correcta"}', 10)).toEqual({ score_percentage: 80, points_earned: 8, is_correct: true, feedback: "Correcta" });
  });
  test("no score can exceed 100 percent", () => {
    expect(parseGrade('{"score_percentage":150,"feedback":"Correcta"}', 10).score_percentage).toBe(100);
    expect(parseGrade('{"score_percentage":150,"feedback":"Correcta"}', 10).points_earned).toBe(10);
  });
  test("invalid AI results never fabricate a passing or partial grade", () => {
    expect(() => parseGrade('{"feedback":"Sin nota"}', 10)).toThrow();
    expect(() => parseGrade('{"score_percentage":"100","feedback":"Correcta"}', 10)).toThrow();
  });
});
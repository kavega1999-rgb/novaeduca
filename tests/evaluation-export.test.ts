import { describe, expect, test } from "bun:test";
import { buildEvaluationExport } from "../src/lib/evaluation-export";

const training = { id: "t1", title: "Capacitación", area_id: "a1", requires_evaluation: true, visible_to_all: false };
const profile = { id: "u1", full_name: "Empleado", area: "asistencial" };
const base = {
  trainings: [training], profiles: [profile], areas: [{ id: "a1", name: "Seguridad del Paciente" }],
  evaluations: [{ id: "e1", training_id: "t1" }],
  assignments: [{ user_id: "u1", training_id: "t1" }], targetAreas: [], progress: [], attempts: [], viewMode: "assigned" as const,
};
const attempt = { id: "x1", evaluation_id: "e1", user_id: "u1", status: "completed", passed: false,
  score: 40, started_at: "2026-12-01T10:00:00Z", completed_at: "2026-12-01T10:30:00Z" };

describe("evaluation export includes pending employees", () => {
  test("exports assigned employees who have not presented any evaluation", () => {
    expect(buildEvaluationExport(base)).toMatchObject([{ Usuario: "Empleado", Estado: "Sin Iniciar", Evaluación: "Sin presentar", Puntaje: "" }]);
  });
  test("includes completed content without evaluation as pending", () => {
    expect(buildEvaluationExport({ ...base, progress: [{ user_id: "u1", training_id: "t1", status: "completed" }] })[0].Estado).toBe("En Proceso");
  });
  test("includes failed evaluations", () => {
    expect(buildEvaluationExport({ ...base, attempts: [attempt] })[0].Estado).toBe("No Aprobado");
  });
  test("includes unfinished evaluations without assigning a score", () => {
    expect(buildEvaluationExport({ ...base, attempts: [{ ...attempt, status: "in_progress", completed_at: null }] })[0]).toMatchObject({ Estado: "En Proceso", Puntaje: "" });
  });
  test("another training's approval does not hide pending assignments", () => {
    const rows = buildEvaluationExport({ ...base, trainings: [training, { ...training, id: "t2", visible_to_all: true }],
      evaluations: [...base.evaluations, { id: "e2", training_id: "t2" }], attempts: [{ ...attempt, passed: true }] });
    expect(rows.map(r => r.Estado)).toEqual(["Aprobado", "Sin Iniciar"]);
  });
  test("does not list unrelated employees as assigned", () => {
    expect(buildEvaluationExport({ ...base, assignments: [] })).toHaveLength(0);
  });
  test("includes area targeting and global visibility", () => {
    expect(buildEvaluationExport({ ...base, assignments: [], targetAreas: [{ training_id: "t1", target_area: "asistencial" }] })).toHaveLength(1);
    expect(buildEvaluationExport({ ...base, assignments: [], trainings: [{ ...training, visible_to_all: true }] })).toHaveLength(1);
  });
  test("keeps approval after a later unfinished retry", () => {
    expect(buildEvaluationExport({ ...base, attempts: [{ ...attempt, passed: true }, { ...attempt, id: "x2", status: "in_progress", started_at: "2026-12-02T10:00:00Z", completed_at: null }] })[0].Estado).toBe("Aprobado");
  });
  test("date filters never relabel an earlier approval as not started", () => {
    expect(buildEvaluationExport({ ...base, attempts: [{ ...attempt, passed: true }], dateFrom: "2026-12-03" })).toHaveLength(0);
  });
  test("shows the training's area name in uppercase", () => {
    expect(buildEvaluationExport(base)[0]).toMatchObject({ "Área de Capacitación": "SEGURIDAD DEL PACIENTE" });
  });
  test("leaves the training area blank when the area is unknown", () => {
    expect(buildEvaluationExport({ ...base, areas: [] })[0]).toMatchObject({ "Área de Capacitación": "" });
  });
});
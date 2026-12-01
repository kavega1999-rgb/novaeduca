import { format } from "date-fns";

interface ExportTraining {
  id: string;
  title: string;
  area_id: string;
  requires_evaluation: boolean | null;
  visible_to_all?: boolean | null;
}
interface ExportProfile {
  id: string;
  full_name: string;
  area: string | null;
  id_number?: string | null;
}
interface ExportAttempt {
  id: string;
  evaluation_id: string;
  user_id: string;
  status: string;
  passed: boolean | null;
  score: number | null;
  started_at: string;
  completed_at: string | null;
}
interface ExportInput {
  trainings: ExportTraining[];
  profiles: ExportProfile[];
  areas: { id: string; name: string }[];
  evaluations: { id: string; training_id: string }[];
  attempts: ExportAttempt[];
  progress: { user_id: string; training_id: string; status: string }[];
  assignments: { user_id: string; training_id: string }[];
  targetAreas: { training_id: string; target_area: string }[];
  viewMode: "assigned" | "general";
  dateFrom?: string;
  dateTo?: string;
}

// Classify each employee/training pair independently, using full history before date filtering.
export function buildEvaluationExport(input: ExportInput) {
  const evaluationTrainings = new Map(input.evaluations.map(e => [e.id, e.training_id]));
  const attemptsByPair = new Map<string, ExportAttempt[]>();
  for (const attempt of input.attempts) {
    const trainingId = evaluationTrainings.get(attempt.evaluation_id);
    if (!trainingId) continue;
    const key = `${attempt.user_id}:${trainingId}`;
    const pair = attemptsByPair.get(key) ?? [];
    pair.push(attempt);
    attemptsByPair.set(key, pair);
  }
  const areaNames = new Map(input.areas.map(a => [a.id, a.name]));
  const assigned = new Set(input.assignments.map(a => `${a.user_id}:${a.training_id}`));
  const targets = new Set(input.targetAreas.map(a => `${a.training_id}:${a.target_area}`));
  const progress = new Map(input.progress.map(p => [`${p.user_id}:${p.training_id}`, p.status]));
  const evaluatedTrainings = new Set(input.evaluations.map(e => e.training_id));
  const rows = [];
  for (const training of input.trainings) {
    if (!training.requires_evaluation || !evaluatedTrainings.has(training.id)) continue;
    for (const profile of input.profiles) {
      const key = `${profile.id}:${training.id}`;
      if (input.viewMode === "assigned" && !training.visible_to_all &&
          !assigned.has(key) && !(profile.area && targets.has(`${training.id}:${profile.area}`))) continue;
      const history = (attemptsByPair.get(key) ?? []).slice().sort((a, b) =>
        (b.completed_at || b.started_at).localeCompare(a.completed_at || a.started_at) || b.id.localeCompare(a.id));
      // A later unfinished/failed retry must not erase an existing approval.
      const attempt = history.find(a => a.status === "completed" && a.passed === true) ?? history[0];
      const attemptDate = attempt ? new Date(attempt.completed_at || attempt.started_at) : null;
      if (attemptDate && input.dateFrom && attemptDate < new Date(`${input.dateFrom}T00:00:00`)) continue;
      if (attemptDate && input.dateTo && attemptDate > new Date(`${input.dateTo}T23:59:59`)) continue;
      const completed = attempt?.status === "completed";
      const startedContent = progress.has(key) && progress.get(key) !== "not_started";
      rows.push({
        Usuario: profile.full_name,
        Documento: profile.id_number ?? "",
        Área: profile.area ?? "",
        Capacitación: training.title.toLocaleUpperCase("es"),
        "Área de Capacitación": (areaNames.get(training.area_id) ?? "").trim().toLocaleUpperCase("es"),
        Estado: completed ? (attempt.passed ? "Aprobado" : "No Aprobado") :
          (attempt || startedContent ? "En Proceso" : "Sin Iniciar"),
        Evaluación: completed ? (attempt.passed ? "Aprobada" : "No Aprobada") :
          (attempt ? "En Proceso" : "Sin presentar"),
        Puntaje: completed && attempt.score !== null ? Math.min(100, Math.round(attempt.score)) : "",
        Fecha: attempt?.completed_at ? format(new Date(attempt.completed_at), "dd/MM/yyyy HH:mm") : "",
      });
    }
  }
  return rows;
}
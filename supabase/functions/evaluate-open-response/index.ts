import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { z } from "npm:zod@3";
import { streamChatCompletion, GatewayError } from "npm:@lovable.dev/ai-gateway@0.1.21";
import type {} from "../_shared/ai-gateway/models.d.ts";
import { buildGradingContext, gradingInstructions, parseGrade } from "./grading.ts";

const BodySchema = z.object({
  attemptId: z.string().uuid(),
  questionId: z.string().uuid(),
  trainingId: z.string().uuid(),
  textResponse: z.string().trim().min(1),
});

const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { ...corsHeaders, "Content-Type": "application/json" },
});

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Método no permitido" }, 405);
  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return json({ error: "No autorizado" }, 401);
    const url = Deno.env.get("SUPABASE_URL");
    const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !key) throw new Error("Configuración de calificación no disponible");
    const supabase = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const token = authHeader.replace(/^Bearer\s+/i, "");
    const { data: { user }, error: authError } = await supabase.auth.getUser(token);
    if (authError || !user) return json({ error: "No autorizado" }, 401);
    const parsed = BodySchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return json({ error: "Verifica la pregunta, el intento y la respuesta", details: parsed.error.flatten().fieldErrors }, 400);
    const { attemptId, questionId, trainingId, textResponse } = parsed.data;

    const { data: attempt, error: attemptError } = await supabase
      .from("evaluation_attempts").select("user_id, evaluation_id, status")
      .eq("id", attemptId).single();
    if (attemptError || !attempt || attempt.user_id !== user.id) return json({ error: "Acceso denegado" }, 403);
    if (attempt.status !== "in_progress") return json({ error: "Este intento ya está finalizado" }, 409);

    const { data: evaluation, error: evaluationError } = await supabase
      .from("evaluations").select("training_id").eq("id", attempt.evaluation_id).single();
    if (evaluationError || !evaluation || evaluation.training_id !== trainingId) return json({ error: "La capacitación no corresponde a este intento" }, 403);

    const { data: training, error: trainingError } = await supabase
      .from("trainings").select("title").eq("id", trainingId).single();
    if (trainingError || !training) return json({ error: "No se encontró la capacitación" }, 404);

    const { data: question, error: questionError } = await supabase
      .from("evaluation_questions")
      .select("question_text, points, question_type, evaluation_question_options(option_text, is_correct)")
      .eq("id", questionId).eq("evaluation_id", attempt.evaluation_id).single();
    if (questionError || !question) return json({ error: "No se encontró la pregunta de esta evaluación" }, 404);
    if (question.question_type !== "open_ended") return json({ error: "La pregunta no es de respuesta abierta" }, 400);

    const context = buildGradingContext({
      trainingTitle: training.title,
      questionText: question.question_text,
      expectedAnswers: question.evaluation_question_options
        .filter((option: { is_correct: boolean }) => option.is_correct)
        .map((option: { option_text: string }) => option.option_text),
      textResponse,
      points: question.points,
    });
    const stream = await streamChatCompletion({
      model: "google/gemini-3.8-flash",
      messages: [
        { role: "system", content: gradingInstructions },
        { role: "user", content: JSON.stringify(context) },
      ],
    });
    let content = "";
    for await (const event of stream) {
      if ("choices" in event) {
        for (const choice of event.choices) content += choice.delta.content ?? "";
      }
    }
    const grade = parseGrade(content, question.points);
    const { error: answerError } = await supabase.from("evaluation_answers").insert({
      attempt_id: attemptId,
      question_id: questionId,
      text_response: textResponse,
      is_correct: grade.is_correct,
      points_earned: grade.points_earned,
      ai_feedback: grade.feedback,
    });
    if (answerError) throw new Error("No se pudo guardar la respuesta. Tu texto se conserva; intenta nuevamente.");
    return json({ success: true, ...grade });
  } catch (error) {
    if (error instanceof GatewayError) {
      console.error("Open-response grading gateway failure", { code: error.code, status: error.httpStatus, outcome: error.outcome, ids: error.ids });
      const status = error.httpStatus === 429 ? 429 : error.httpStatus === 402 ? 402 : 503;
      const message = status === 429 ? "La IA está ocupada. Tu respuesta se conserva; intenta más tarde." : status === 402 ? "La calificación requiere créditos de IA. Tu respuesta se conserva; informa al administrador." : "No se pudo calificar ahora. Tu respuesta se conserva; intenta nuevamente.";
      return json({ error: message }, status);
    }
    console.error("Open-response grading failed", error instanceof Error ? error.message : "Unknown failure");
    return json({ error: "No se pudo guardar o calificar la respuesta. Tu texto se conserva; intenta nuevamente." }, 500);
  }
});

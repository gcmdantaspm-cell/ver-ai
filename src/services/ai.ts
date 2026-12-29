import { AreaConhecimento } from "../types";
import { parseEditalLocal, EditalParseOptions } from "./editalParser";
import {
  generateStudyCycleLocal,
  StudyCycleParams,
  GeneratedStudyCycle,
} from "./studyCycleGenerator";

export type { StudyCycleParams };

export async function parseEditalText(
  text: string,
  options?: EditalParseOptions
): Promise<AreaConhecimento[]> {
  return parseEditalLocal(text, options);
}

export async function generateStudyCycleAI(
  editalTitle: string,
  materias: string[],
  params?: StudyCycleParams
): Promise<GeneratedStudyCycle[]> {
  return generateStudyCycleLocal(editalTitle, materias, params);
}

export async function generateFlashcards(
  materiaNome: string,
  topicoTitulo: string,
  subtopicoTitulo?: string,
  baseText?: string
): Promise<{ pergunta: string; resposta: string }[]> {
  const res = await fetch("/api/ai/study-helper", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      action: "flashcards",
      materiaNome,
      topicoTitulo,
      subtopicoTitulo,
      baseText,
    }),
  });

  const data = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(data?.error || "Falha ao gerar flashcards no servidor.");
  }
  return Array.isArray(data) ? data : [];
}

export async function generateStudyNotes(
  materiaNome: string,
  topicoTitulo: string,
  subtopicoTitulo?: string
): Promise<string> {
  const res = await fetch("/api/ai/study-helper", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      action: "notes",
      materiaNome,
      topicoTitulo,
      subtopicoTitulo,
    }),
  });

  const data = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(data?.error || "Falha ao gerar notas de estudo no servidor.");
  }
  return data?.text || "";
}

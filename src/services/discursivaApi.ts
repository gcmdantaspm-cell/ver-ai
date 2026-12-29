import {
  DiscursivaBanca,
  DiscursivaEvaluation,
  DiscursivaQuesito,
} from "../types";

export interface TranscribePagePayload {
  dataUrl: string;
  mimeType?: string;
  pageNumber?: number;
}

export interface TranscribeApiResult {
  transcription: string;
  line_count: number;
  illegible_count: number;
  provider_used: string;
  provider_label: string;
}

export interface EvaluateApiRequest {
  tema: string;
  disciplina?: string;
  textoMotivador?: string;
  enunciado?: string;
  quesitos: DiscursivaQuesito[];
  notaMaxima?: number;
  banca: DiscursivaBanca;
  minLinhas?: number;
  maxLinhas?: number;
  criteriosExtras?: string;
  espelhoResposta?: string;
  transcricaoAprovada: string;
  totalLinhas?: number;
}

export async function transcribeHandwrittenPages(
  images: TranscribePagePayload[],
  mode: "manuscrito" | "espelho" = "manuscrito"
): Promise<TranscribeApiResult> {
  const res = await fetch("/api/discursiva/transcribe", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ images, mode }),
  });

  const data = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(
      data?.error ||
        `Erro ao transcrever imagem (HTTP ${res.status}). Verifique se o arquivo está legível.`
    );
  }

  return data as TranscribeApiResult;
}

export async function evaluateApprovedTranscription(
  payload: EvaluateApiRequest
): Promise<DiscursivaEvaluation> {
  const res = await fetch("/api/discursiva/evaluate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  const data = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(
      data?.error ||
        `Erro ao avaliar a discursiva (HTTP ${res.status}). Tente novamente.`
    );
  }

  return data as DiscursivaEvaluation;
}

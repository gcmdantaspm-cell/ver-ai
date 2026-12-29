export type DiscursivaProvider = "gemini" | "openrouter";

export interface ModelCascadeEntry {
  provider: DiscursivaProvider;
  model: string;
  /** Slugs equivalentes gratuitos de reserva caso o upstream primário retorne 429/503 */
  fallbackSlugs?: string[];
  label: string;
  responseMimeType?: "application/json" | "text/plain";
  timeoutMs?: number;
}

/**
 * Último recurso (PAGO): modelos GPT via OpenRouter. Só são alcançados se toda a cascata gratuita falhar.
 * Exigem créditos na conta OpenRouter (sem créditos retornam HTTP 402 e a cascata encerra com erro amigável).
 */
const GPT_TRANSCRIBE_FALLBACK: ModelCascadeEntry = {
  provider: "openrouter",
  model: "openai/gpt-6.3-astra",
  fallbackSlugs: ["openai/gpt-6.2-astra"],
  label: "OpenAI GPT (pago, último recurso)",
  timeoutMs: 24000,
};

const GPT_EVALUATE_FALLBACK: ModelCascadeEntry = {
  provider: "openrouter",
  model: "openai/gpt-6.2-astra",
  fallbackSlugs: ["openai/gpt-6.3-astra"],
  label: "OpenAI GPT (pago, último recurso)",
  responseMimeType: "application/json",
  timeoutMs: 26000,
};

/**
 * Prazo total (ms) da cascata dentro de uma função serverless (maxDuration = 60s).
 */
export const CASCADE_DEADLINE_MS = 56000;
export const MIN_ATTEMPT_MS = 3500;

/**
 * Rota 1 — POST /api/discursiva/transcribe (Visão / OCR Literal)
 * Cascata gratuita com fallback automático em caso de erro HTTP (401, 402, 403, 404, 429, 5xx) ou timeout.
 */
export const TRANSCRIBE_MODELS: ModelCascadeEntry[] = [
  {
    provider: "gemini",
    model: "gemini-3.8-flash",
    label: "Gemini 3.8 Flash",
    timeoutMs: 12000,
  },
  {
    provider: "gemini",
    model: "gemini-3.5-flash-lite",
    label: "Gemini 3.5 Flash-Lite",
    timeoutMs: 10000,
  },
  {
    provider: "openrouter",
    model: "nvidia/nemotron-3.5-super-vl:free",
    fallbackSlugs: ["nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free"],
    label: "NVIDIA Nemotron 3.5 Super VL",
    timeoutMs: 12000,
  },
  {
    provider: "openrouter",
    model: "google/gemma-4-26b-a4b-it:free",
    fallbackSlugs: ["google/gemma-4-31b-it:free"],
    label: "Google Gemma 4 26B A4B",
    timeoutMs: 9000,
  },
  {
    provider: "openrouter",
    model: "openrouter/free",
    fallbackSlugs: ["particle-ai/particle-1:free", "openrouter/free"],
    label: "OpenRouter Free Router",
    timeoutMs: 22000,
  },
  GPT_TRANSCRIBE_FALLBACK,
];

/**
 * Rota 2 — POST /api/discursiva/evaluate (Correção de Banca em JSON Estrito)
 * Cascata gratuita com fallback automático em caso de erro HTTP (401, 402, 403, 404, 429, 5xx), timeout ou JSON inválido.
 */
export const EVALUATE_MODELS: ModelCascadeEntry[] = [
  {
    provider: "gemini",
    model: "gemini-3.8-flash",
    label: "Gemini 3.8 Flash",
    responseMimeType: "application/json",
    timeoutMs: 14000,
  },
  {
    provider: "gemini",
    model: "gemini-3.5-flash-lite",
    label: "Gemini 3.5 Flash-Lite",
    responseMimeType: "application/json",
    timeoutMs: 10000,
  },
  {
    provider: "openrouter",
    model: "nvidia/nemotron-3-ultra:free",
    fallbackSlugs: [
      "nvidia/nemotron-3-ultra-550b-a55b:free",
      "particle-ai/particle-1:free",
      "nvidia/nemotron-3.5-lightning:free",
      "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free",
    ],
    label: "NVIDIA Nemotron 3 Ultra",
    timeoutMs: 26000,
  },
  {
    provider: "openrouter",
    model: "google/gemma-4-26b-a4b-it:free",
    fallbackSlugs: ["google/gemma-4-31b-it:free"],
    label: "Google Gemma 4 26B A4B",
    timeoutMs: 9000,
  },
  {
    provider: "openrouter",
    model: "nvidia/nemotron-3.5-super-vl:free",
    label: "NVIDIA Nemotron 3.5 Super VL",
    timeoutMs: 5000,
  },
  {
    provider: "openrouter",
    model: "openrouter/free",
    fallbackSlugs: ["openrouter/free", "openrouter/free"],
    label: "OpenRouter Free Router",
    timeoutMs: 20000,
  },
  GPT_EVALUATE_FALLBACK,
];

export const OPENROUTER_CONFIG = {
  endpoint: "https://openrouter.ai/api/v1/chat/completions",
  referer: "https://verticaliza-ia.vercel.app",
  title: "VER.AI",
} as const;

export const GEMINI_REST_BASE =
  "https://generativelanguage.googleapis.com/v1beta/models";

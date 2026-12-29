export interface AvaliacaoTopicoPayload {
  topico: string;
  valor_maximo: number;
  nota_obtida: number;
  status: "Atendido" | "Parcialmente Atendido" | "Não Atendido" | string;
  justificativa: string;
  trecho_candidato: string;
}

export interface ErroMicroestruturaPayload {
  linha: number;
  trecho_errado: string;
  correcao_sugerida: string;
  tipo: string;
  explicacao: string;
}

export interface DiscursivaEvaluationPayload {
  nota_macro: number;
  avaliacao_por_topico: AvaliacaoTopicoPayload[];
  erros_microestrutura: ErroMicroestruturaPayload[];
  desconto_micro: number;
  nota_final: number;
  percentual_aproveitamento: number;
  pontos_fortes: string[];
  lacunas_gabarito: string[];
  sugestao_reescrita: string;
}

function round2(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 100) / 100;
}

/**
 * Extrai apenas o conteúdo textual final de uma resposta OpenRouter/OpenAI-compatible,
 * ignorando explicitamente campos `reasoning`, `reasoning_content` e `reasoning_details`.
 */
export function extractOpenRouterText(responseJson: any): string {
  const choice = responseJson?.choices?.[0];
  if (!choice) return "";

  const msg = choice.message ?? choice;
  const content = msg?.content;

  if (typeof content === "string") {
    return stripReasoningBlocks(content);
  }

  if (Array.isArray(content)) {
    const joined = content
      .filter(
        (part: any) =>
          part &&
          part.type !== "reasoning" &&
          part.type !== "thinking" &&
          typeof part.text === "string"
      )
      .map((part: any) => part.text)
      .join("\n");
    return stripReasoningBlocks(joined);
  }

  return "";
}

/**
 * Remove tags de raciocínio (<think>...</think>, <reasoning>...</reasoning>)
 * e cercas de código markdown (```json ... ```).
 */
export function stripReasoningBlocks(raw: string): string {
  if (!raw) return "";
  let cleaned = raw;
  // Remove closed reasoning tags
  cleaned = cleaned.replace(/<think\b[^>]*>[\s\S]*?<\/think>/gi, "");
  cleaned = cleaned.replace(/<thinking\b[^>]*>[\s\S]*?<\/thinking>/gi, "");
  cleaned = cleaned.replace(/<reasoning\b[^>]*>[\s\S]*?<\/reasoning>/gi, "");
  // If an unclosed <think> precedes a JSON block or </think>
  if (cleaned.includes("</think>")) {
    cleaned = cleaned.slice(cleaned.lastIndexOf("</think>") + "</think>".length);
  }
  return cleaned.trim();
}

export function stripMarkdownJsonFences(raw: string): string {
  let text = stripReasoningBlocks(raw);

  // If fenced ```json ... ``` exists, prefer extracting its inner body
  const fenceMatch = text.match(/```(?:json|JSON)?\s*([\s\S]*?)```/);
  if (fenceMatch && fenceMatch[1]) {
    const candidate = fenceMatch[1].trim();
    if (candidate.startsWith("{") || candidate.startsWith("[")) {
      return candidate;
    }
  }

  // Strip stray leading/trailing backtick fences
  text = text
    .replace(/^```(?:json|JSON)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  return text;
}

/**
 * Localiza o primeiro bloco JSON balanceado ({...} ou [...]) respeitando strings e escapes.
 */
function extractBalancedJsonSubstring(
  input: string,
  openChar: "{" | "[" = "{"
): string | null {
  const closeChar = openChar === "{" ? "}" : "]";
  const start = input.indexOf(openChar);
  if (start === -1) return null;

  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let i = start; i < input.length; i++) {
    const ch = input[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === "\\") {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
    } else if (ch === openChar) {
      depth++;
    } else if (ch === closeChar) {
      depth--;
      if (depth === 0) {
        return input.slice(start, i + 1);
      }
    }
  }

  // Fallback to last closing brace if truncated slightly outside
  const lastClose = input.lastIndexOf(closeChar);
  if (lastClose > start) {
    return input.slice(start, lastClose + 1);
  }
  return null;
}

/**
 * Escapa quebras de linha literais não escapadas dentro de valores string de um JSON
 * e remove vírgulas pendentes antes de } ou ].
 */
function repairCommonJsonIssues(jsonStr: string): string {
  let out = "";
  let inString = false;
  let escaped = false;

  for (let i = 0; i < jsonStr.length; i++) {
    const ch = jsonStr[i];
    if (inString) {
      if (escaped) {
        out += ch;
        escaped = false;
      } else if (ch === "\\") {
        out += ch;
        escaped = true;
      } else if (ch === '"') {
        out += ch;
        inString = false;
      } else if (ch === "\n") {
        out += "\\n";
      } else if (ch === "\r") {
        // skip CR
      } else if (ch === "\t") {
        out += "\\t";
      } else {
        out += ch;
      }
    } else {
      if (ch === '"') {
        inString = true;
      }
      out += ch;
    }
  }

  // Remove trailing commas before closing object/array
  out = out.replace(/,\s*([}\]])/g, "$1");
  return out;
}

function stripReasoningKeys<T>(obj: T): T {
  if (obj && typeof obj === "object" && !Array.isArray(obj)) {
    const copy: Record<string, any> = { ...(obj as any) };
    delete copy.reasoning;
    delete copy.reasoning_content;
    delete copy.reasoning_details;
    return copy as T;
  }
  return obj;
}

/**
 * Faz o parse resiliente de JSON retornado por LLMs (Gemini ou OpenRouter),
 * removendo cercas markdown, blocos <think> e campos reasoning/reasoning_details.
 */
export function parseResilientJson<T = any>(
  rawText: string,
  expectedRoot: "object" | "array" = "object"
): T {
  if (!rawText || !rawText.trim()) {
    throw new Error("Resposta vazia recebida do modelo.");
  }

  const stripped = stripMarkdownJsonFences(rawText);

  // Tentativa 1: JSON direto
  try {
    return stripReasoningKeys(JSON.parse(stripped));
  } catch {
    // continua
  }

  // Tentativa 2: Extrair objeto/array balanceado
  const openChar = expectedRoot === "array" ? "[" : "{";
  const extracted =
    extractBalancedJsonSubstring(stripped, openChar) ??
    extractBalancedJsonSubstring(rawText, openChar);

  if (!extracted) {
    throw new Error("Nenhum objeto JSON válido encontrado na resposta do modelo.");
  }

  try {
    return stripReasoningKeys(JSON.parse(extracted));
  } catch {
    const repaired = repairCommonJsonIssues(extracted);
    return stripReasoningKeys(JSON.parse(repaired));
  }
}

export interface NormalizeEvaluationContext {
  quesitos: { descricao: string; valor_maximo: number }[];
  notaMaxima: number;
  banca: "cebraspe" | "fgv_fcc" | "personalizado" | string;
  lineCount: number;
}

function toNum(val: any, fallback = 0): number {
  if (typeof val === "number" && Number.isFinite(val)) return val;
  if (typeof val === "string") {
    const normalized = val.replace(",", ".").replace(/[^\d.-]/g, "");
    const parsed = Number(normalized);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

function toStrArray(val: any): string[] {
  if (Array.isArray(val)) {
    return val
      .map((item) =>
        typeof item === "string"
          ? item.trim()
          : item && typeof item === "object"
          ? String(item.descricao || item.texto || item.item || "").trim()
          : String(item ?? "").trim()
      )
      .filter(Boolean);
  }
  if (typeof val === "string" && val.trim()) {
    return val
      .split(/\n+/)
      .map((s) => s.replace(/^[-*•]\s*/, "").trim())
      .filter(Boolean);
  }
  return [];
}

/**
 * Valida e normaliza o JSON estrito da Etapa 2 (Correção de Banca),
 * garantindo consistência matemática das notas e preenchimento de todos os campos.
 */
export function normalizeDiscursivaEvaluation(
  rawObj: any,
  ctx: NormalizeEvaluationContext
): DiscursivaEvaluationPayload {
  if (!rawObj || typeof rawObj !== "object" || Array.isArray(rawObj)) {
    throw new Error("Payload de avaliação não é um objeto JSON válido.");
  }

  const hasCoreKeys =
    "avaliacao_por_topico" in rawObj ||
    "nota_macro" in rawObj ||
    "nota_final" in rawObj;
  if (!hasCoreKeys) {
    throw new Error("JSON retornado não contém os campos obrigatórios do boletim.");
  }

  const maxTotal =
    ctx.notaMaxima > 0
      ? ctx.notaMaxima
      : ctx.quesitos.reduce((acc, q) => acc + (q.valor_maximo || 0), 0) || 100;

  const rawTopicos: any[] = Array.isArray(rawObj.avaliacao_por_topico)
    ? rawObj.avaliacao_por_topico
    : [];

  const avaliacao_por_topico: AvaliacaoTopicoPayload[] =
    rawTopicos.length > 0
      ? rawTopicos.map((item, idx) => {
          const fallbackQuesito = ctx.quesitos[idx];
          const valor_maximo = round2(
            Math.max(
              0,
              toNum(
                item?.valor_maximo,
                fallbackQuesito?.valor_maximo ?? round2(maxTotal / Math.max(1, rawTopicos.length))
              )
            )
          );
          const nota_obtida = round2(
            Math.min(valor_maximo, Math.max(0, toNum(item?.nota_obtida, 0)))
          );
          let status = String(item?.status || "").trim();
          if (!status) {
            if (nota_obtida >= valor_maximo * 0.85) status = "Atendido";
            else if (nota_obtida > 0) status = "Parcialmente Atendido";
            else status = "Não Atendido";
          }
          return {
            topico:
              String(item?.topico || fallbackQuesito?.descricao || `Quesito ${idx + 1}`).trim(),
            valor_maximo,
            nota_obtida,
            status,
            justificativa: String(item?.justificativa || "Avaliado conforme critérios da banca.").trim(),
            trecho_candidato: String(item?.trecho_candidato || "—").trim(),
          };
        })
      : ctx.quesitos.map((q) => ({
          topico: q.descricao,
          valor_maximo: round2(q.valor_maximo),
          nota_obtida: 0,
          status: "Não Atendido",
          justificativa: "Quesito não identificado na resposta.",
          trecho_candidato: "—",
        }));

  const sumTopicos = round2(
    avaliacao_por_topico.reduce((acc, t) => acc + t.nota_obtida, 0)
  );

  const nota_macro = round2(
    Math.min(
      maxTotal,
      Math.max(
        0,
        avaliacao_por_topico.length > 0 ? sumTopicos : toNum(rawObj.nota_macro, 0)
      )
    )
  );

  const rawErros: any[] = Array.isArray(rawObj.erros_microestrutura)
    ? rawObj.erros_microestrutura
    : [];

  const erros_microestrutura: ErroMicroestruturaPayload[] = rawErros
    .map((e) => ({
      linha: Math.max(1, Math.round(toNum(e?.linha, 1))),
      trecho_errado: String(e?.trecho_errado || "").trim(),
      correcao_sugerida: String(e?.correcao_sugerida || "").trim(),
      tipo: String(e?.tipo || "Gramática / Norma Culta").trim(),
      explicacao: String(e?.explicacao || "").trim(),
    }))
    .filter((e) => e.trecho_errado || e.explicacao);

  const tl = Math.max(1, ctx.lineCount || 1);
  let desconto_micro: number;
  if (ctx.banca === "cebraspe") {
    // Fórmula clássica Cebraspe: Desconto = 2 * (NE / TL) escalado se nota máxima > 10 (padrão Cebraspe 10, 20, 30 ou 40 pts usa 2*NE/TL ou fator proporcional; usamos 2 * NE / TL quando informado ou o valor coerente calculado)
    const formulaCebraspe = round2((2 * erros_microestrutura.length) / tl);
    const modelDesconto = toNum(rawObj.desconto_micro, -1);
    desconto_micro =
      erros_microestrutura.length === 0
        ? 0
        : modelDesconto >= 0 && modelDesconto <= maxTotal
        ? round2(modelDesconto)
        : formulaCebraspe;
  } else {
    desconto_micro = round2(
      Math.min(nota_macro, Math.max(0, toNum(rawObj.desconto_micro, 0)))
    );
  }

  const nota_final = round2(
    Math.min(maxTotal, Math.max(0, nota_macro - desconto_micro))
  );

  const percentual_aproveitamento = round2(
    maxTotal > 0 ? (nota_final / maxTotal) * 100 : 0
  );

  return {
    nota_macro,
    avaliacao_por_topico,
    erros_microestrutura,
    desconto_micro,
    nota_final,
    percentual_aproveitamento,
    pontos_fortes: toStrArray(rawObj.pontos_fortes),
    lacunas_gabarito: toStrArray(rawObj.lacunas_gabarito),
    sugestao_reescrita: String(rawObj.sugestao_reescrita || "").trim(),
  };
}

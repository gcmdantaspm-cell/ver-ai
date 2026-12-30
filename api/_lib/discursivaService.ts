import { GoogleGenAI } from "@google/genai";
import {
  CASCADE_DEADLINE_MS,
  MIN_ATTEMPT_MS,
  EVALUATE_MODELS,
  GEMINI_REST_BASE,
  ModelCascadeEntry,
  OPENROUTER_CONFIG,
  TRANSCRIBE_MODELS,
} from "../../config/discursivaModels";
import {
  DiscursivaEvaluationPayload,
  extractOpenRouterText,
  normalizeDiscursivaEvaluation,
  parseResilientJson,
  stripReasoningBlocks,
} from "./jsonParser";

export interface ImagePageInput {
  /** Data URL ("data:image/jpeg;base64,...") ou base64 puro */
  dataUrl: string;
  mimeType?: string;
  pageNumber?: number;
}

export interface TranscribeRequestPayload {
  images: ImagePageInput[];
  mode?: "manuscrito" | "espelho";
}

export interface TranscribeResponsePayload {
  transcription: string;
  line_count: number;
  illegible_count: number;
  provider_used: string;
  provider_label: string;
}

export interface EvaluateQuesitoInput {
  id?: string;
  descricao: string;
  valor_maximo: number;
}

export interface EvaluateRequestPayload {
  tema: string;
  disciplina?: string;
  textoMotivador?: string;
  enunciado?: string;
  quesitos: EvaluateQuesitoInput[];
  notaMaxima?: number;
  banca: "cebraspe" | "fgv_fcc" | "personalizado";
  minLinhas?: number;
  maxLinhas?: number;
  criteriosExtras?: string;
  espelhoResposta?: string;
  transcricaoAprovada: string;
  totalLinhas?: number;
}

export interface EvaluateResponsePayload extends DiscursivaEvaluationPayload {
  provider_used: string;
  provider_label: string;
  total_linhas: number;
  nota_maxima: number;
}

function getServerKeys() {
  const geminiKey = (process.env.GEMINI_API_KEY || "").trim();
  const openRouterKey = (process.env.OPENROUTER_API_KEY || "").trim();
  return { geminiKey, openRouterKey };
}

function parseDataUrl(input: ImagePageInput): {
  mimeType: string;
  base64Data: string;
  fullDataUrl: string;
} {
  const raw = (input.dataUrl || "").trim();
  const match = raw.match(/^data:([^;]+);base64,([\s\S]+)$/);
  if (match) {
    const mimeType = match[1].trim() || input.mimeType || "image/jpeg";
    const base64Data = match[2].replace(/\s+/g, "");
    return {
      mimeType,
      base64Data,
      fullDataUrl: `data:${mimeType};base64,${base64Data}`,
    };
  }
  const mimeType = input.mimeType || "image/jpeg";
  const base64Data = raw.replace(/\s+/g, "");
  return {
    mimeType,
    base64Data,
    fullDataUrl: `data:${mimeType};base64,${base64Data}`,
  };
}

/**
 * Chamada Gemini compatível com chaves `AQ.` (e `AIza`), utilizando exclusivamente:
 * 1) SDK oficial `@google/genai` (cabeçalho `x-goog-api-key`)
 * 2) Fallback de transporte REST `https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent`
 *    com cabeçalho `x-goog-api-key` (NUNCA `?key=` na URL e NUNCA `@google/generative-ai`).
 */
async function callGemini(params: {
  entry: ModelCascadeEntry;
  apiKey: string;
  systemPrompt: string;
  userPrompt: string;
  images?: ImagePageInput[];
}): Promise<string> {
  const { entry, apiKey, systemPrompt, userPrompt, images } = params;
  const timeoutMs = entry.timeoutMs ?? 22000;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  const parsedImages = (images || []).map(parseDataUrl);

  try {
    // Tentativa primária via SDK oficial @google/genai (usa x-goog-api-key internamente)
    try {
      const ai = new GoogleGenAI({ apiKey });
      const parts: any[] = [];
      for (const img of parsedImages) {
        parts.push({
          inlineData: {
            mimeType: img.mimeType,
            data: img.base64Data,
          },
        });
      }
      parts.push({ text: userPrompt });

      const response = await ai.models.generateContent({
        model: entry.model,
        contents: [{ role: "user", parts }],
        config: {
          systemInstruction: systemPrompt,
          temperature: 0.1,
          ...(entry.responseMimeType
            ? { responseMimeType: entry.responseMimeType }
            : {}),
          abortSignal: controller.signal,
        },
      });

      const text = stripReasoningBlocks(response.text || "");
      if (text) return text;
    } catch (sdkErr: any) {
      // Se foi abort/timeout ou erro HTTP explícito da API (401, 403, 404, 429, 5xx), repassa;
      // Caso seja peculiaridade de transporte do SDK com chave AQ., tenta REST direto com x-goog-api-key.
      const status = sdkErr?.status || sdkErr?.code;
      if (
        controller.signal.aborted ||
        status === 404 ||
        status === 429 ||
        (typeof status === "number" && status >= 500)
      ) {
        throw sdkErr;
      }

      const url = `${GEMINI_REST_BASE}/${encodeURIComponent(
        entry.model
      )}:generateContent`;

      const restParts: any[] = parsedImages.map((img) => ({
        inline_data: {
          mime_type: img.mimeType,
          data: img.base64Data,
        },
      }));
      restParts.push({ text: userPrompt });

      const body: Record<string, any> = {
        systemInstruction: {
          parts: [{ text: systemPrompt }],
        },
        contents: [
          {
            role: "user",
            parts: restParts,
          },
        ],
        generationConfig: {
          temperature: 0.1,
          ...(entry.responseMimeType
            ? { responseMimeType: entry.responseMimeType }
            : {}),
        },
      };

      const res = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      if (!res.ok) {
        const errBody = await res.text().catch(() => "");
        throw new Error(
          `Gemini REST ${entry.model} HTTP ${res.status}: ${errBody.slice(0, 200)}`
        );
      }

      const data: any = await res.json();
      const candidateParts = data?.candidates?.[0]?.content?.parts || [];
      const text = stripReasoningBlocks(
        candidateParts
          .filter((p: any) => !p?.thought && typeof p?.text === "string")
          .map((p: any) => p.text)
          .join("\n")
      );
      if (!text) {
        throw new Error(`Gemini REST ${entry.model} retornou texto vazio.`);
      }
      return text;
    }

    throw new Error(`Gemini ${entry.model} retornou resposta vazia.`);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Chamada OpenRouter seguindo estritamente:
 * POST https://openrouter.ai/api/v1/chat/completions
 * Headers: Authorization: Bearer <OPENROUTER_API_KEY>, HTTP-Referer, X-Title.
 */
async function callOpenRouter(params: {
  entry: ModelCascadeEntry;
  apiKey: string;
  systemPrompt: string;
  userPrompt: string;
  images?: ImagePageInput[];
}): Promise<{ text: string; actualModel: string }> {
  const { entry, apiKey, systemPrompt, userPrompt, images } = params;
  const timeoutMs = entry.timeoutMs ?? 24000;
  const parsedImages = (images || []).map(parseDataUrl);
  const userContent: any =
    parsedImages.length > 0
      ? [
          { type: "text", text: userPrompt },
          ...parsedImages.map((img) => ({
            type: "image_url",
            image_url: { url: img.fullDataUrl },
          })),
        ]
      : userPrompt;

  const candidateSlugs = [entry.model, ...(entry.fallbackSlugs || [])];
  let lastError: Error | null = null;
  const entryDeadline = Date.now() + timeoutMs;
  const perSlugBudget =
    candidateSlugs.length > 1
      ? Math.max(11000, Math.floor(timeoutMs / 2))
      : timeoutMs;

  for (let i = 0; i < candidateSlugs.length; i++) {
    const slug = candidateSlugs[i];
    const remaining = entryDeadline - Date.now();
    if (remaining < 1500) break;
    const isLast = i === candidateSlugs.length - 1;
    const slugTimeout = isLast ? remaining : Math.min(remaining, perSlugBudget);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), slugTimeout);

    try {
      const sendReq = async (includeReasoningEffort: boolean, maxTokens = 2200) =>
        fetch(OPENROUTER_CONFIG.endpoint, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${apiKey}`,
            "HTTP-Referer": OPENROUTER_CONFIG.referer,
            "X-Title": OPENROUTER_CONFIG.title,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            model: slug,
            temperature: 0.1,
            max_tokens: maxTokens,
            ...(includeReasoningEffort ? { reasoning: { effort: "low" } } : {}),
            messages: [
              { role: "system", content: systemPrompt },
              { role: "user", content: userContent },
            ],
          }),
          signal: controller.signal,
        });

      let res = await sendReq(true, 2200);
      if (res.status === 400) {
        res = await sendReq(false, 2200);
      }

      if (!res.ok) {
        const errText = await res.text().catch(() => "");
        if (res.status === 402) {
          const affordMatch = errText.match(/can only afford\s+(\d+)/i);
          const afford = affordMatch ? Number(affordMatch[1]) : 0;
          if (afford >= 350) {
            const safeTokens = Math.min(950, afford - 50);
            res = await sendReq(false, safeTokens);
            if (res.ok) {
              // prossegue normalmente com a resposta bem-sucedida
            } else {
              const retryErr = await res.text().catch(() => "");
              lastError = new Error(
                `OpenRouter ${slug} HTTP ${res.status}: ${retryErr.slice(0, 200)}`
              );
              continue;
            }
          } else {
            lastError = new Error(
              `OpenRouter ${slug} HTTP ${res.status}: ${errText.slice(0, 200)}`
            );
            continue;
          }
        } else {
          lastError = new Error(
            `OpenRouter ${slug} HTTP ${res.status}: ${errText.slice(0, 200)}`
          );
          continue;
        }
      }

      const json = await res.json();
      if (json?.error) {
        lastError = new Error(
          `OpenRouter ${slug} error: ${JSON.stringify(json.error).slice(0, 200)}`
        );
        continue;
      }

      const text = extractOpenRouterText(json);
      if (!text) {
        lastError = new Error(`OpenRouter ${slug} retornou conteúdo vazio.`);
        continue;
      }

      const routed =
        typeof json?.model === "string" && json.model !== slug
          ? `${slug} (${json.model})`
          : slug;

      return { text, actualModel: routed };
    } catch (err: any) {
      lastError = err instanceof Error ? err : new Error(String(err));
    } finally {
      clearTimeout(timer);
    }
  }

  throw lastError || new Error(`OpenRouter ${entry.model} falhou.`);
}

/**
 * Normaliza a transcrição literal garantindo numeração sequencial `Linha 1: ...`
 * sem alterar nenhuma palavra, ortografia ou pontuação transcrita.
 */
export function normalizeLiteralTranscription(rawText: string): {
  transcription: string;
  lineCount: number;
  illegibleCount: number;
} {
  let cleaned = stripReasoningBlocks(rawText)
    .replace(/^```[a-zA-Z]*\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  const rawLines = cleaned
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0)
    // Remove linhas meramente introdutórias caso o modelo adicione cabeçalho fora do padrão
    .filter(
      (l, idx, arr) =>
        !(
          idx === 0 &&
          arr.length > 1 &&
          /^(aqui est[aá]|transcri[cç][aã]o literal|segue a transcri[cç][aã]o)\b/i.test(l) &&
          !/^linha\s*\d+/i.test(l)
        )
    );

  const formattedLines = rawLines.map((line, index) => {
    const strippedPrefix = line.replace(
      /^(?:linha\s*\d+\s*[:.-]\s*|\d+\s*[.)-]\s*)/i,
      ""
    );
    return `Linha ${index + 1}: ${strippedPrefix}`;
  });

  const transcription = formattedLines.join("\n");
  const illegibleMatches = transcription.match(/\[ileg[ií]vel\]/gi);

  return {
    transcription,
    lineCount: formattedLines.length,
    illegibleCount: illegibleMatches ? illegibleMatches.length : 0,
  };
}

export function countWrittenLines(transcription: string): number {
  if (!transcription || !transcription.trim()) return 0;
  return transcription
    .split(/\r?\n/)
    .map((l) =>
      l.replace(/^linha\s*\d+\s*[:.-]\s*/i, "").trim()
    )
    .filter((l) => l.length > 0).length;
}

/**
 * ROTA 1 — Transcrição / OCR Literal de Folha Manuscrita (ou anexo de espelho)
 */
export async function transcribeDiscursiva(
  payload: TranscribeRequestPayload
): Promise<TranscribeResponsePayload> {
  if (!payload?.images || !Array.isArray(payload.images) || payload.images.length === 0) {
    throw new Error("Envie ao menos uma imagem da folha manuscrita para transcrição.");
  }

  const { geminiKey, openRouterKey } = getServerKeys();
  if (!geminiKey && !openRouterKey) {
    throw new Error(
      "Chaves de servidor ausentes. Configure GEMINI_API_KEY e/ou OPENROUTER_API_KEY nas variáveis de ambiente do servidor."
    );
  }

  const isEspelho = payload.mode === "espelho";

  const systemPrompt = isEspelho
    ? `Você é um extrator OCR acadêmico fiel para espelhos e gabaritos de provas discursivas em português do Brasil. Extraia todo o texto do documento na ordem exata, sem omitir critérios nem pontuações.`
    : `Você é um perito em OCR diplomático/forense de folhas de redação e provas discursivas manuscritas de concursos públicos brasileiros.
REGRAS ABSOLUTAS E INVIOLÁVEIS:
1. Transcreva LINHA POR LINHA EXATAMENTE o que está escrito à mão na(s) imagem(ns), seguindo a ordem das páginas enviadas.
2. PROIBIDO CORRIGIR QUALQUER ERRO DO CANDIDATO: preserve fielmente todos os erros de ortografia, falta ou excesso de acentuação, pontuação, concordância, regência, letras maiúsculas/minúsculas indevidas, repetições de sílabas e erros de translineação/hifenização.
3. Palavras riscadas/rasuradas pelo candidato NÃO devem ser transcritas (ignore trechos claramente anulados com traço, como faz a banca examinadora).
4. Caso uma palavra ou trecho esteja genuinamente impossível de decifrar, escreva exatamente [ilegível] no lugar.
5. Numere sequencialmente TODAS as linhas escritas no formato estrito:
Linha 1: <texto exato da primeira linha>
Linha 2: <texto exato da segunda linha>
...
6. NÃO adicione comentários, introduções, resumos nem blocos markdown. Retorne SOMENTE as linhas numeradas.`;

  const userPrompt = isEspelho
    ? `Extraia integralmente o texto deste espelho/gabarito oficial (${payload.images.length} página(s)).`
    : `Transcreva literalmente todas as linhas manuscritas desta folha de prova (${payload.images.length} página(s)), numerando sequencialmente a partir de "Linha 1:" e preservando todo e qualquer erro exatamente como escrito.`;

  const failures: string[] = [];

  const startedAt = Date.now();

  for (const baseEntry of TRANSCRIBE_MODELS) {
    const remainingMs = CASCADE_DEADLINE_MS - (Date.now() - startedAt);
    if (remainingMs < MIN_ATTEMPT_MS) {
      failures.push("prazo total esgotado");
      break;
    }
    const entry = {
      ...baseEntry,
      timeoutMs: Math.min(baseEntry.timeoutMs ?? 24000, remainingMs),
    };
    const apiKey = entry.provider === "gemini" ? geminiKey : openRouterKey;
    if (!apiKey) {
      failures.push(`${entry.provider}:${entry.model} (chave não configurada)`);
      continue;
    }

    try {
      let rawText = "";
      let providerUsedStr = `${entry.provider}:${entry.model}`;

      if (entry.provider === "gemini") {
        rawText = await callGemini({
          entry,
          apiKey,
          systemPrompt,
          userPrompt,
          images: payload.images,
        });
      } else {
        const orRes = await callOpenRouter({
          entry,
          apiKey,
          systemPrompt,
          userPrompt,
          images: payload.images,
        });
        rawText = orRes.text;
        providerUsedStr = `openrouter:${orRes.actualModel}`;
      }

      if (isEspelho) {
        const cleanEspelho = stripReasoningBlocks(rawText).trim();
        if (!cleanEspelho) throw new Error("OCR do espelho retornou vazio.");
        return {
          transcription: cleanEspelho,
          line_count: cleanEspelho.split(/\r?\n/).filter(Boolean).length,
          illegible_count: 0,
          provider_used: providerUsedStr,
          provider_label: entry.label,
        };
      }

      const normalized = normalizeLiteralTranscription(rawText);
      if (normalized.lineCount === 0) {
        throw new Error("Nenhuma linha transcrita na resposta do modelo.");
      }

      return {
        transcription: normalized.transcription,
        line_count: normalized.lineCount,
        illegible_count: normalized.illegibleCount,
        provider_used: providerUsedStr,
        provider_label: entry.label,
      };
    } catch (err: any) {
      const msg = String(err?.message || err || "erro desconhecido").slice(0, 160);
      console.warn(`[Discursiva OCR Fallback] ${entry.provider}:${entry.model} falhou -> ${msg}`);
      failures.push(`${entry.provider}:${entry.model}`);
    }
  }

  // Se todos falharam rapidamente (< 28s, típico de 429/503 momentâneo), faz 1 nova rodada nos gratuitos do OpenRouter
  if (Date.now() - startedAt < 28000 && openRouterKey) {
    await new Promise((r) => setTimeout(r, 2500));
    const retrySlugs = [
      "particle-ai/particle-1:free",
      "google/gemma-4-26b-a4b-it:free",
      "openrouter/free",
    ];
    for (const slug of retrySlugs) {
      const remainingMs = CASCADE_DEADLINE_MS - (Date.now() - startedAt);
      if (remainingMs < 5000) break;
      try {
        const orRes = await callOpenRouter({
          entry: {
            provider: "openrouter",
            model: slug,
            label: "OpenRouter Retry",
            timeoutMs: Math.min(12000, remainingMs),
          },
          apiKey: openRouterKey,
          systemPrompt,
          userPrompt,
          images: payload.images,
        });
        if (isEspelho) {
          const cleanEspelho = stripReasoningBlocks(orRes.text).trim();
          if (cleanEspelho) {
            return {
              transcription: cleanEspelho,
              line_count: cleanEspelho.split(/\r?\n/).filter(Boolean).length,
              illegible_count: 0,
              provider_used: `openrouter:${orRes.actualModel}`,
              provider_label: "OpenRouter Free Retry",
            };
          }
        } else {
          const normalized = normalizeLiteralTranscription(orRes.text);
          if (normalized.lineCount > 0) {
            return {
              transcription: normalized.transcription,
              line_count: normalized.lineCount,
              illegible_count: normalized.illegibleCount,
              provider_used: `openrouter:${orRes.actualModel}`,
              provider_label: "OpenRouter Free Retry",
            };
          }
        }
      } catch {
        // segue para próximo slug de retry
      }
    }
  }

  throw new Error(
    `Todos os provedores de OCR da cascata falharam (${failures.join(" -> ")}). Tente novamente em alguns instantes.`
  );
}

function buildBancaInstructions(payload: EvaluateRequestPayload, notaMaxima: number, tl: number): string {
  const minL = payload.minLinhas || 20;
  const maxL = payload.maxLinhas || 30;

  if (payload.banca === "cebraspe") {
    return `BANCA EXAMINADORA: CEBRASPE (CESPE)
- Metodologia oficial Cebraspe:
  1. Avalie a MACROESTRUTURA (apresentação, estrutura textual e desenvolvimento do tema em cada tópico/quesito), somando até ${notaMaxima} pontos em "nota_macro".
  2. Avalie rigorosamente a MICROESTRUTURA linha por linha (grafia/ortografia, acentuação, morfossintaxe, pontuação, regência, concordância, colocação pronominal e propriedade vocabular). Liste CADA desvio encontrado em "erros_microestrutura" indicando o número exato da linha.
  3. Cálculo Cebraspe: Total de linhas efetivamente escritas (TL) = ${tl}. Número de erros (NE) = quantidade total de erros em "erros_microestrutura". O desconto gramatical segue "desconto_micro = 2 * (NE / TL)" (ou fator do edital se especificado nos critérios extras), e "nota_final = max(0, nota_macro - desconto_micro)".
  4. Limite de linhas estipulado: mínimo ${minL} e máximo ${maxL} linhas.`;
  }

  if (payload.banca === "fgv_fcc") {
    return `BANCA EXAMINADORA: FGV / FCC
- Metodologia oficial FGV / FCC:
  1. Avalie cada quesito técnico/argumentativo com rigor conceitual, clareza, coesão, coerência e profundidade frente ao espelho, compondo "nota_macro" até ${notaMaxima} pontos.
  2. Identifique todos os desvios da norma-padrão linha por linha em "erros_microestrutura" e aplique a penalidade correspondente de domínio da modalidade escrita formal em "desconto_micro".
  3. Limite de linhas estipulado: mínimo ${minL} e máximo ${maxL} linhas.`;
  }

  return `BANCA EXAMINADORA: PERSONALIZADA
- Avalie rigorosamente cada quesito até a soma máxima de ${notaMaxima} pontos ("nota_macro"), aponte todos os erros gramaticais/formais linha por linha em "erros_microestrutura", aplique o respectivo "desconto_micro" conforme os critérios extras do edital e calcule "nota_final = max(0, nota_macro - desconto_micro)".
- Limite de linhas estipulado: mínimo ${minL} e máximo ${maxL} linhas.`;
}

/**
 * ROTA 2 — Avaliação / Correção de Banca em JSON Estrito
 */
export async function evaluateDiscursiva(
  payload: EvaluateRequestPayload
): Promise<EvaluateResponsePayload> {
  if (!payload?.transcricaoAprovada || !payload.transcricaoAprovada.trim()) {
    throw new Error("A transcrição aprovada da resposta está vazia.");
  }

  const { geminiKey, openRouterKey } = getServerKeys();
  if (!geminiKey && !openRouterKey) {
    throw new Error(
      "Chaves de servidor ausentes. Configure GEMINI_API_KEY e/ou OPENROUTER_API_KEY nas variáveis de ambiente do servidor."
    );
  }

  const quesitos =
    Array.isArray(payload.quesitos) && payload.quesitos.length > 0
      ? payload.quesitos
      : [
          {
            descricao: payload.enunciado || payload.tema || "Desenvolvimento integral do tema proposto",
            valor_maximo: payload.notaMaxima && payload.notaMaxima > 0 ? payload.notaMaxima : 100,
          },
        ];

  const sumQuesitos = quesitos.reduce((acc, q) => acc + (Number(q.valor_maximo) || 0), 0);
  const notaMaxima =
    sumQuesitos > 0
      ? Math.round(sumQuesitos * 100) / 100
      : payload.notaMaxima && payload.notaMaxima > 0
      ? payload.notaMaxima
      : 100;

  const totalLinhas =
    payload.totalLinhas && payload.totalLinhas > 0
      ? payload.totalLinhas
      : Math.max(1, countWrittenLines(payload.transcricaoAprovada));

  const bancaBlock = buildBancaInstructions(payload, notaMaxima, totalLinhas);

  const quesitosFormatted = quesitos
    .map(
      (q, idx) =>
        `Quesito ${idx + 1}: "${q.descricao}" — Valor máximo: ${q.valor_maximo} pontos`
    )
    .join("\n");

  const systemPrompt = `Você é um Examinador Oficial Titular de Banca de Concursos Públicos de Alto Nível no Brasil.
Sua tarefa é corrigir a prova discursiva do candidato com rigor técnico, imparcialidade e precisão cirúrgica, retornando EXCLUSIVAMENTE um objeto JSON estrito (sem blocos markdown \`\`\`json e sem texto antes ou depois).

ESTRUTURA JSON OBRIGATÓRIA DE SAÍDA:
{
  "nota_macro": number,
  "avaliacao_por_topico": [
    {
      "topico": "string (descrição do quesito)",
      "valor_maximo": number,
      "nota_obtida": number,
      "status": "Atendido" | "Parcialmente Atendido" | "Não Atendido",
      "justificativa": "string (análise técnica detalhada explicando por que ganhou ou perdeu décimos frente ao espelho)",
      "trecho_candidato": "string (citação literal do trecho do candidato referente ao quesito ou 'Não abordado')"
    }
  ],
  "erros_microestrutura": [
    {
      "linha": number,
      "trecho_errado": "string (exatamente como está na linha do candidato)",
      "correcao_sugerida": "string (forma correta na norma culta)",
      "tipo": "Ortografia" | "Acentuação" | "Morfossintaxe" | "Pontuação" | "Regência/Concordância" | "Propriedade Vocabular",
      "explicacao": "string (regra gramatical objetiva)"
    }
  ],
  "desconto_micro": number,
  "nota_final": number,
  "percentual_aproveitamento": number,
  "pontos_fortes": ["string"],
  "lacunas_gabarito": ["string (conceito, artigo, jurisprudência ou argumento previsto no espelho/tema que faltou ou ficou incompleto)"],
  "sugestao_reescrita": "string (parágrafo ou versão modelo nota máxima abordando os quesitos com linguagem técnica impecável)"
}

REGRAS CRÍTICAS:
- Todo o conteúdo deve estar em Português do Brasil (PT-BR).
- Retorne um item em "avaliacao_por_topico" para CADA quesito informado na proposta, respeitando exatamente o "valor_maximo" de cada um.
- Inspecione TODAS as linhas numeradas da transcrição para detectar desvios reais de grafia, acentuação, crase, pontuação, concordância e regência. Não invente erros inexistentes.
- Retorne APENAS o JSON puro válido.`;

  const userPrompt = `${bancaBlock}

DADOS DA PROPOSTA DISCURSIVA:
- Tema / Título: ${payload.tema || "Prova Discursiva"}
- Disciplina: ${payload.disciplina || "Conhecimentos Específicos"}
${payload.textoMotivador ? `- Texto Motivador:\n"""\n${payload.textoMotivador}\n"""` : ""}
${payload.enunciado ? `- Enunciado / Comando da Questão:\n"""\n${payload.enunciado}\n"""` : ""}
${payload.criteriosExtras ? `- Critérios Extras do Edital:\n"""\n${payload.criteriosExtras}\n"""` : ""}

QUESITOS E PONTUAÇÃO (SOMA MÁXIMA = ${notaMaxima} PONTOS):
${quesitosFormatted}

ESPELHO DE RESPOSTA / GABARITO PADRÃO DA BANCA:
"""
${payload.espelhoResposta?.trim() || "Utilize a doutrina, legislação e jurisprudência pacificada aplicáveis aos quesitos acima como padrão oficial de resposta."}
"""

TRANSCRIÇÃO LITERAL APROVADA DO CANDIDATO (TOTAL DE LINHAS ESCRITAS TL = ${totalLinhas}):
"""
${payload.transcricaoAprovada}
"""

Realize a correção completa agora (se usar raciocínio interno, seja direto e conciso em até 4 frases) e retorne SOMENTE o objeto JSON estrito.`;

  const failures: string[] = [];

  const startedAt = Date.now();

  for (const baseEntry of EVALUATE_MODELS) {
    const remainingMs = CASCADE_DEADLINE_MS - (Date.now() - startedAt);
    if (remainingMs < MIN_ATTEMPT_MS) {
      failures.push("prazo total esgotado");
      break;
    }
    const entry = {
      ...baseEntry,
      timeoutMs: Math.min(baseEntry.timeoutMs ?? 24000, remainingMs),
    };
    const apiKey = entry.provider === "gemini" ? geminiKey : openRouterKey;
    if (!apiKey) {
      failures.push(`${entry.provider}:${entry.model} (chave não configurada)`);
      continue;
    }

    try {
      let rawText = "";
      let providerUsedStr = `${entry.provider}:${entry.model}`;

      if (entry.provider === "gemini") {
        rawText = await callGemini({
          entry,
          apiKey,
          systemPrompt,
          userPrompt,
        });
      } else {
        const orRes = await callOpenRouter({
          entry,
          apiKey,
          systemPrompt,
          userPrompt,
        });
        rawText = orRes.text;
        providerUsedStr = `openrouter:${orRes.actualModel}`;
      }

      const parsedJson = parseResilientJson<any>(rawText, "object");
      const normalized = normalizeDiscursivaEvaluation(parsedJson, {
        quesitos,
        notaMaxima,
        banca: payload.banca,
        lineCount: totalLinhas,
      });

      return {
        ...normalized,
        provider_used: providerUsedStr,
        provider_label: entry.label,
        total_linhas: totalLinhas,
        nota_maxima: notaMaxima,
      };
    } catch (err: any) {
      const msg = String(err?.message || err || "erro desconhecido").slice(0, 180);
      console.warn(`[Discursiva Evaluate Fallback] ${entry.provider}:${entry.model} falhou -> ${msg}`);
      failures.push(`${entry.provider}:${entry.model}`);
    }
  }

  throw new Error(
    `Todos os provedores de avaliação da cascata falharam (${failures.join(" -> ")}). Verifique as variáveis de ambiente ou tente novamente.`
  );
}

/**
 * Rota auxiliar server-side para geração de flashcards e notas de estudo (elimina uso de chave no cliente em src/services/ai.ts)
 */
export async function runStudyHelperServer(params: {
  action: "flashcards" | "notes";
  materiaNome: string;
  topicoTitulo: string;
  subtopicoTitulo?: string;
  baseText?: string;
}): Promise<any> {
  const { geminiKey, openRouterKey } = getServerKeys();
  if (!geminiKey && !openRouterKey) {
    throw new Error("Configure GEMINI_API_KEY ou OPENROUTER_API_KEY no servidor.");
  }

  if (params.action === "flashcards") {
    const systemPrompt =
      "Você é um mentor especialista em concursos públicos. Retorne EXCLUSIVAMENTE um array JSON puro de objetos { \"pergunta\": string, \"resposta\": string } em Português do Brasil.";
    const userPrompt = `Gere flashcards de revisão de alto rendimento para:
Matéria: ${params.materiaNome}
Tópico: ${params.topicoTitulo}
${params.subtopicoTitulo ? `Subtópico: ${params.subtopicoTitulo}` : ""}
${params.baseText ? `\nTEXTO BASE OBRIGATÓRIO:\n"""\n${params.baseText}\n"""` : ""}
Retorne apenas um array JSON válido: [{"pergunta":"...","resposta":"..."}]`;

    for (const entry of EVALUATE_MODELS) {
      const apiKey = entry.provider === "gemini" ? geminiKey : openRouterKey;
      if (!apiKey) continue;
      try {
        const raw =
          entry.provider === "gemini"
            ? await callGemini({ entry, apiKey, systemPrompt, userPrompt })
            : (await callOpenRouter({ entry, apiKey, systemPrompt, userPrompt })).text;
        const arr = parseResilientJson<any[]>(raw, "array");
        if (Array.isArray(arr) && arr.length > 0) return arr;
      } catch {
        // fallback next
      }
    }
    throw new Error("Não foi possível gerar flashcards no momento.");
  }

  const systemPrompt =
    "Você é um mentor especialista em concursos públicos. Gere um resumo estruturado em Markdown com tabelas, tópicos-chave, artigos/conceitos e pegadinhas de prova em Português do Brasil.";
  const userPrompt = `Crie notas de estudo otimizadas em Markdown para:
Matéria: ${params.materiaNome}
Tópico: ${params.topicoTitulo}
${params.subtopicoTitulo ? `Subtópico: ${params.subtopicoTitulo}` : ""}`;

  for (const entry of EVALUATE_MODELS) {
    const apiKey = entry.provider === "gemini" ? geminiKey : openRouterKey;
    if (!apiKey) continue;
    try {
      const entryText: ModelCascadeEntry = {
        ...entry,
        responseMimeType: "text/plain",
      };
      const raw =
        entry.provider === "gemini"
          ? await callGemini({ entry: entryText, apiKey, systemPrompt, userPrompt })
          : (await callOpenRouter({ entry: entryText, apiKey, systemPrompt, userPrompt })).text;
      if (raw && raw.trim()) return { text: stripReasoningBlocks(raw) };
    } catch {
      // fallback next
    }
  }
  throw new Error("Não foi possível gerar notas de estudo no momento.");
}

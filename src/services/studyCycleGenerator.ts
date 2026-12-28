import { Edital } from "../types";

export interface StudyCycleSubjectInput {
  nome: string;
  questoes: number;
  peso: number;
  tempoManual?: number;
  topicosCount?: number;
}

export interface StudyCycleParams {
  weeklyHours: number;
  cycleHours: number;
  numCycles: number;
  subjectsInfo: StudyCycleSubjectInput[];
}

export interface GeneratedCycleBlock {
  materiaNome: string;
  duracao: number;
}

export interface GeneratedStudyCycle {
  nome: string;
  items: GeneratedCycleBlock[];
}

type CognitiveCategory = "exact" | "tech" | "theory";

function classifyCognitiveCategory(subjectName: string): CognitiveCategory {
  const n = subjectName.toLowerCase();
  if (
    /\b(?:matem[áa]tica|racioc[íi]nio\s+l[óo]gico|l[óo]gica|estat[íi]stica|probabilidade|contabilidade|f[íi]sica|qu[íi]mica|finan[çc]as|afo|or[çc]ament|economia|macroeconomia|microeconomia|c[áa]lculo|auditoria)\b/.test(
      n
    )
  ) {
    return "exact";
  }
  if (
    /\b(?:inform[áa]tica|tecnologia|computa[çc][ãa]o|software|dados|redes|sistemas|seguran[çc]a\s+da\s+informa[çc][ãa]o|ingl[êe]s|ingl[eê]sa|espanhol|espanhola|reda[çc][ãa]o|discursiva|arquivologia|engenharia|atendimento|vendas)\b/.test(
      n
    )
  ) {
    return "tech";
  }
  return "theory";
}

/**
 * Estimates initial subject parameters (`questoes` and `peso`) directly from a verticalized Edital:
 * - Assigns `peso = 2` to subjects under "CONHECIMENTOS ESPECÍFICOS / ESPECIALIZADOS" when the edital
 *   also has basic/general areas (`peso = 1`), matching standard Brazilian public exam weighting.
 * - Estimates relative `questoes` (5 to 25) based on the number of topics + subtopics of each subject in the edital.
 */
export function estimateSubjectParamsFromEdital(edital: Edital): StudyCycleSubjectInput[] {
  const areas = edital?.areas || [];
  const hasSpecificArea = areas.some((a) =>
    /ESPEC[ÍI]FIC|ESPECIALIZAD/i.test(a.area || "")
  );
  const hasBasicArea = areas.some((a) =>
    /B[ÁA]SIC|GERAI|COMUN|FUNDAMENTAI/i.test(a.area || "")
  );
  const useAreaWeighting = hasSpecificArea && hasBasicArea;

  const subjectMap = new Map<
    string,
    { nome: string; itemCount: number; isSpecific: boolean }
  >();

  for (const area of areas) {
    const isSpecific = /ESPEC[ÍI]FIC|ESPECIALIZAD/i.test(area.area || "");
    for (const mat of area.materias || []) {
      const key = mat.nome.trim();
      if (!key) continue;

      let count = 0;
      for (const top of mat.topicos || []) {
        count += 1 + (top.subtopicos?.length || 0);
      }
      count = Math.max(1, count);

      const existing = subjectMap.get(key);
      if (existing) {
        existing.itemCount += count;
        existing.isSpecific = existing.isSpecific || isSpecific;
      } else {
        subjectMap.set(key, { nome: key, itemCount: count, isSpecific });
      }
    }
  }

  const entries = Array.from(subjectMap.values());
  if (entries.length === 0) return [];

  const totalItems = entries.reduce((acc, e) => acc + e.itemCount, 0);
  // Reference exam size (~10 questions per subject on average, clamped to [5, 25])
  const referenceTotalQuestions = Math.max(entries.length * 10, 40);

  return entries.map((entry) => {
    const rawShare = totalItems > 0 ? (entry.itemCount / totalItems) * referenceTotalQuestions : 10;
    const questoes = Math.min(30, Math.max(5, Math.round(rawShare)));
    const peso = useAreaWeighting && entry.isSpecific ? 2 : 1;

    return {
      nome: entry.nome,
      questoes,
      peso,
      tempoManual: 0,
      topicosCount: entry.itemCount,
    };
  });
}

/**
 * Splits a subject's total minutes across all cycles into optimal study session blocks
 * (between 30 and 90 minutes, multiples of 5 min) whose sum EXACTLY equals `totalMinutes`.
 */
function splitMinutesIntoBlocks(
  totalMinutes: number,
  numCycles: number,
  isManualOverride: boolean
): number[] {
  if (totalMinutes <= 0) return [30];

  // Respect manual durations smaller than 30 min per cycle (e.g. user explicitly asked for 20 min)
  if (isManualOverride && totalMinutes / numCycles < 30) {
    const perCycle = Math.max(5, Math.round(totalMinutes / numCycles));
    const blocks = Array(numCycles).fill(perCycle);
    const diff = totalMinutes - perCycle * numCycles;
    blocks[0] += diff;
    return blocks;
  }

  if (totalMinutes <= 90 && numCycles === 1) {
    return [totalMinutes];
  }

  if (totalMinutes < 60) {
    // Cannot split into two >= 30m blocks
    return [totalMinutes];
  }

  const minBlocks = Math.max(1, Math.ceil(totalMinutes / 90));
  const maxBlocks = Math.max(minBlocks, Math.floor(totalMinutes / 30));

  // Choose block count k in [minBlocks, maxBlocks]:
  // Prefer multiples of numCycles (so every cycle gets an equal share) with average duration near 60 min.
  let bestK = minBlocks;
  let bestScore = Number.POSITIVE_INFINITY;

  for (let k = minBlocks; k <= maxBlocks; k++) {
    const avg = totalMinutes / k;
    // Distance from ideal 65-minute session block
    let score = Math.abs(avg - 65);
    // Strong bonus if k divides evenly across numCycles (e.g. k === numCycles or k === 2 * numCycles)
    if (k % numCycles === 0) {
      score -= 18;
    } else if (numCycles % k === 0) {
      score -= 6;
    }
    if (score < bestScore) {
      bestScore = score;
      bestK = k;
    }
  }

  // Distribute totalMinutes across bestK blocks in 5-minute increments so sum === totalMinutes
  const fiveUnitTotal = Math.floor(totalMinutes / 5);
  const leftoverMinutes = totalMinutes - fiveUnitTotal * 5;

  const baseUnits = Math.floor(fiveUnitTotal / bestK);
  let extraUnits = fiveUnitTotal - baseUnits * bestK;

  const blocks: number[] = [];
  for (let i = 0; i < bestK; i++) {
    const units = baseUnits + (extraUnits > 0 ? 1 : 0);
    if (extraUnits > 0) extraUnits--;
    blocks.push(units * 5);
  }
  if (leftoverMinutes > 0) {
    blocks[0] += leftoverMinutes;
  }

  return blocks;
}

/**
 * Orders study blocks inside a single cycle to maximize cognitive alternation
 * (interleaving theoretical/reading subjects with exact/logical/technical subjects)
 * and spacing out repeated blocks of the same subject so they are never back-to-back.
 */
function orderBlocksForCognitiveAlternation(
  blocks: { materiaNome: string; duracao: number; category: CognitiveCategory; priority: number }[]
): GeneratedCycleBlock[] {
  if (blocks.length <= 2) {
    return blocks.map(({ materiaNome, duracao }) => ({ materiaNome, duracao }));
  }

  const remaining = [...blocks].sort((a, b) => b.priority - a.priority || b.duracao - a.duracao);
  const ordered: typeof blocks = [];

  while (remaining.length > 0) {
    const prev = ordered[ordered.length - 1];
    const prev2 = ordered[ordered.length - 2];

    let bestIdx = 0;
    let bestRank = Number.NEGATIVE_INFINITY;

    for (let i = 0; i < remaining.length; i++) {
      const cand = remaining[i];
      let rank = 0;

      if (prev) {
        // Never place the exact same subject back-to-back if an alternative exists
        if (cand.materiaNome === prev.materiaNome) {
          rank -= 2000;
        } else if (prev2 && cand.materiaNome === prev2.materiaNome) {
          // Also avoid A -> B -> A oscillation when other subjects are available
          rank -= 45;
        }
        // Strongly reward alternating cognitive categories (Theory <-> Exact/Tech)
        if (cand.category !== prev.category) {
          rank += 85;
        }
        // Slight bonus for alternating heavy and lighter blocks
        if (Math.abs(cand.duracao - prev.duracao) >= 15) {
          rank += 10;
        }
      }

      // Urgency guard so a frequent subject never gets trapped with 2 copies left at the very end
      const sameSubjectLeft = remaining.filter((r) => r.materiaNome === cand.materiaNome).length;
      if (sameSubjectLeft >= Math.ceil(remaining.length / 2)) {
        rank += 500;
      } else {
        rank += sameSubjectLeft * 18;
      }

      // Tie-break by priority
      rank += cand.priority * 0.001;

      if (rank > bestRank) {
        bestRank = rank;
        bestIdx = i;
      }
    }

    ordered.push(remaining.splice(bestIdx, 1)[0]);
  }

  return ordered.map(({ materiaNome, duracao }) => ({ materiaNome, duracao }));
}

/**
 * Deterministic mathematical Study Cycle generator (100% local, zero API key required).
 * Calculates proportional minutes per subject from questions * weight (or manual override),
 * chunks sessions into 30–90 min blocks, balances total hours across `numCycles`,
 * and interleaves subjects by cognitive profile.
 */
export function generateStudyCycleLocal(
  editalTitle: string,
  materias: string[],
  params?: StudyCycleParams
): GeneratedStudyCycle[] {
  const numCycles = Math.max(1, Math.round(params?.numCycles || 1));
  const cycleHours = Math.max(1, params?.cycleHours || 10);
  const totalMinutesAllCycles = numCycles * cycleHours * 60;

  const rawSubjects: StudyCycleSubjectInput[] =
    params?.subjectsInfo && params.subjectsInfo.length > 0
      ? params.subjectsInfo.filter((s) => s.nome && s.nome.trim().length > 0)
      : materias
          .filter((m) => m && m.trim().length > 0)
          .map((nome) => ({ nome: nome.trim(), questoes: 10, peso: 1, tempoManual: 0 }));

  if (rawSubjects.length === 0) {
    return [
      {
        nome: editalTitle ? `Ciclo 1 - ${editalTitle}` : "Ciclo 1",
        items: [],
      },
    ];
  }

  const totalPoints = rawSubjects.reduce(
    (acc, s) => acc + Math.max(0, s.questoes) * Math.max(0, s.peso),
    0
  );

  // 1. Compute exact total minutes per subject across all cycles combined (matching modal preview formula)
  const computedSubjects = rawSubjects
    .map((s, originalIdx) => {
      const points = Math.max(0, s.questoes) * Math.max(0, s.peso);
      const isManual = Boolean(s.tempoManual && s.tempoManual > 0);
      let subjectMinutes: number;

      if (isManual) {
        subjectMinutes = Math.max(5, Math.round(s.tempoManual!)) * numCycles;
      } else {
        const proportion =
          totalPoints > 0 ? points / totalPoints : 1 / rawSubjects.length;
        subjectMinutes = Math.max(30, Math.round(proportion * totalMinutesAllCycles));
        subjectMinutes = Math.max(30, Math.round(subjectMinutes / 5) * 5);
      }

      const blocks = splitMinutesIntoBlocks(subjectMinutes, numCycles, isManual);
      return {
        nome: s.nome.trim(),
        points,
        subjectMinutes,
        blocks,
        category: classifyCognitiveCategory(s.nome),
        priority: subjectMinutes * 100 - originalIdx,
      };
    })
    .sort((a, b) => b.subjectMinutes - a.subjectMinutes);

  // 2. Distribute each subject's blocks across the `numCycles` buckets keeping cycle totals balanced
  const cycleBuckets: {
    totalMins: number;
    blocks: { materiaNome: string; duracao: number; category: CognitiveCategory; priority: number }[];
  }[] = Array.from({ length: numCycles }, () => ({
    totalMins: 0,
    blocks: [],
  }));

  for (const subj of computedSubjects) {
    // Track how many blocks of THIS subject each cycle already has so we spread across distinct cycles first
    const perCycleCount = Array(numCycles).fill(0);

    for (const blockDuration of subj.blocks) {
      let targetCycleIdx = 0;
      let bestCost = Number.POSITIVE_INFINITY;

      for (let c = 0; c < numCycles; c++) {
        // Primary criterion: fewest blocks of this same subject in cycle c; secondary: lowest total minutes in cycle c
        const cost = perCycleCount[c] * 100000 + cycleBuckets[c].totalMins;
        if (cost < bestCost) {
          bestCost = cost;
          targetCycleIdx = c;
        }
      }

      perCycleCount[targetCycleIdx]++;
      cycleBuckets[targetCycleIdx].totalMins += blockDuration;
      cycleBuckets[targetCycleIdx].blocks.push({
        materiaNome: subj.nome,
        duracao: blockDuration,
        category: subj.category,
        priority: subj.priority,
      });
    }
  }

  // 3. Order blocks inside each cycle with cognitive alternation and non-adjacent spacing
  return cycleBuckets.map((bucket, idx) => ({
    nome:
      numCycles > 1
        ? `Ciclo ${idx + 1}${editalTitle ? ` - ${editalTitle}` : ""}`
        : `Ciclo Principal${editalTitle ? ` - ${editalTitle}` : ""}`,
    items: orderBlocksForCognitiveAlternation(bucket.blocks),
  }));
}

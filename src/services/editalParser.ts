import { v4 as uuidv4 } from "uuid";
import { AreaConhecimento, Materia, Topico, Subtopico } from "../types";

export interface EditalParseOptions {
  /** Split unnumbered topics or colon-prefixed lists separated by semicolons `;` (default: true) */
  splitBySemicolon?: boolean;
  /** Split unnumbered long prose paragraphs by sentences `. ` when no numbering/semicolons exist (default: true) */
  splitSentencesWhenUnnumbered?: boolean;
  /** Default Area name when none is explicitly detected in the text */
  defaultAreaName?: string;
  /** Default Matéria name when none is explicitly detected in the text */
  defaultMateriaName?: string;
}

export interface EditalParseStats {
  areas: number;
  materias: number;
  topicos: number;
  subtopicos: number;
  totalItens: number;
}

// ============================================================================
// KNOWLEDGE DICTIONARIES FOR BRAZILIAN PUBLIC EXAMS (CONCURSOS PÚBLICOS)
// ============================================================================

const AREA_PATTERNS: RegExp[] = [
  /^(?:(?:[IVXLCDM]+|\d+|P\d+)\s*[-–—.:)]\s*)?CONHECIMENTOS\s+(?:B[ÁA]SICOS|GERAIS|ESPEC[ÍI]FICOS|COMPLEMENTARES|ESPECIALIZADOS|TRANSVERSAIS|COMUNS|FUNDAMENTAIS|T[ÉE]CNICOS|INICIAIS|DIVERSIFICADOS|ATUAIS)\b/i,
  /^(?:(?:[IVXLCDM]+|\d+)\s*[-–—.:)]\s*)?DISCIPLINAS\s+(?:B[ÁA]SICAS|GERAIS|ESPEC[ÍI]FICAS|COMUNS|COMPLEMENTARES)\b/i,
  /^(?:(?:[IVXLCDM]+|\d+)\s*[-–—.:)]\s*)?(?:BLOCO|EIXO(?:\s+TEM[ÁA]TICO)?|GRUPO|M[ÓO]DULO)\s+(?:[IVXLCDM]+|\d+|B[ÁA]SICO|GERAL|ESPEC[ÍI]FICO|[ÚU]NICO)\b/i,
  /^(?:PROVA\s+(?:OBJETIVA|DISCURSIVA|PRELIMINAR|I|II|III|IV|1|2|3|4)|P[1-4]\s*[-–—:])\b/i,
  /^(?:[ÁA]REA(?:\s+DE\s+CONHECIMENTO)?)\s*[:–—-]\s*.+/i,
  /^PARTE\s+(?:[IVXLCDM]+|\d+)\s*[-–—:]\s*(?:CONHECIMENTOS|DISCIPLINAS|PROVA)/i,
];

const NON_SUBJECT_PREFIXES =
  /^(?:t[íi]tulo|cap[íi]tulo|se[çc][ãa]o|subse[çc][ãa]o|livro|art\.?|arts\.?|artigo|artigos|par[áa]grafo|inciso|al[íi]nea|lei\s+n|decreto\s+n|portaria\s+n|resolu[çc][ãa]o\s+n|instru[çc][ãa]o\s+normativa|emenda\s+constitucional|s[úu]mula|obs\.?|observa[çc][ãa]o|nota\s*:|anexo\s+[ivxlcdm\d]|conte[úu]do\s+program[áa]tico)\b/i;

const PDF_NOISE_PATTERNS: RegExp[] = [
  /^p[áa]gina\s+\d+(?:\s*(?:de|\/)\s*\d+)?$/i,
  /^[-–—]\s*\d+\s*[-–—]$/,
  /^\d{1,3}$/,
  /^(?:https?:\/\/|www\.)\S+$/i,
  /^di[áa]rio\s+oficial\s+(?:da\s+uni[ãa]o|do\s+estado|do\s+munic[íi]pio|do\s+df)/i,
  /^issn\s+\d/i,
  /^documento\s+assinado\s+digitalmente/i,
];

// Known Brazilian exam subject stems (matches full line or prefix before colon)
const KNOWN_SUBJECT_REGEX = new RegExp(
  "^(?:" +
    [
      "l[íi]ngua\\s+portuguesa",
      "portugu[êe]s(?:\\s+instrumental)?",
      "l[íi]ngua\\s+inglesa",
      "ingl[êe]s(?:\\s+instrumental)?",
      "l[íi]ngua\\s+espanhola",
      "espanhol",
      "l[íi]ngua\\s+francesa",
      "libras",
      "reda[çc][ãa]o(?:\\s+oficial)?",
      "correspond[êe]ncia\\s+oficial",
      "matem[áa]tica(?:\\s+financeira|\\s+e\\s+racioc[íi]nio\\s+l[óo]gico|\\s+b[áa]sica)?",
      "racioc[íi]nio\\s+l[óo]gico(?:[-\\s]+matem[áa]tico|\\s+e\\s+matem[áa]tic[oa]|\\s+quantitativo)?",
      "estat[íi]stica(?:\\s+aplicada|\\s+b[áa]sica)?",
      "inform[áa]tica(?:\\s+b[áa]sica|\\s+aplicada)?",
      "tecnologia(?:s)?\\s+da\\s+informa[çc][ãa]o(?:\\s+e\\s+comunica[çc][ãa]o)?",
      "seguran[çc]a\\s+da\\s+informa[çc][ãa]o",
      "banco\\s+de\\s+dados",
      "engenharia\\s+de\\s+software",
      "redes\\s+de\\s+computadores",
      "ci[êe]ncia\\s+de\\s+dados",
      "governan[çc]a\\s+de\\s+ti",
      "desenvolvimento\\s+de\\s+sistemas",
      "arquitetura\\s+de\\s+(?:computadores|sistemas|software)",
      "sistemas\\s+operacionais",
      "direito\\s+(?:constitucional|administrativo|penal|processual\\s+penal|civil|processual\\s+civil|tribut[áa]rio|financeiro|do\\s+trabalho|processual\\s+do\\s+trabalho|previdenci[áa]rio|eleitoral|ambiental|empresarial|comercial|internacional|militar|penal\\s+militar|processual\\s+penal\\s+militar|digital|urban[íi]stico|econ[ôo]mico|sanit[áa]rio|agr[áa]rio|notarial|registral|consumidor|do\\s+consumidor|da\\s+crian[çc]a|da\\s+seguridade)",
      "direitos\\s+humanos(?:\\s+e\\s+cidadania)?",
      "legisla[çc][ãa]o(?:\\s+\\S+){0,5}",
      "[ée]tica(?:\\s+no\\s+servi[çc]o\\s+p[úu]blico|\\s+e\\s+\\S+|\\s+profissional|\\s+na\\s+administra[çc][ãa]o)?",
      "atualidades(?:\\s+\\S+){0,4}",
      "realidade\\s+(?:brasileira|hist[óo]rica|geogr[áa]fica|social|pol[íi]tica|\\S+)",
      "hist[óo]ria(?:\\s+do\\s+brasil|\\s+geral|\\s+de\\s+\\S+|\\s+e\\s+geografia)?",
      "geografia(?:\\s+do\\s+brasil|\\s+geral|\\s+de\\s+\\S+)?",
      "geopol[íi]tica(?:\\s+brasileira)?",
      "contabilidade(?:\\s+geral|\\s+p[úu]blica|\\s+avan[çc]ada|\\s+de\\s+custos|\\s+aplicada)?",
      "auditoria(?:\\s+governamental|\\s+fiscal|\\s+cont[áa]bil|\\s+interna)?",
      "economia(?:\\s+brasileira|\\s+e\\s+finan[çc]as|\\s+do\\s+setor\\s+p[úu]blico|pol[íi]tica)?",
      "finan[çc]as\\s+p[úu]blicas",
      "administra[çc][ãa]o(?:\\s+p[úu]blica|\\s+geral|\\s+financeira\\s+e\\s+or[çc]ament[áa]ria|\\s+de\\s+recursos\\s+materiais|\\s+de\\s+pessoas|\\s+geral\\s+e\\s+p[úu]blica)?",
      "afo(?:\\s*[-–—]\\s*.+)?",
      "or[çc]amento\\s+p[úu]blico",
      "gest[ãa]o\\s+(?:de\\s+pessoas|p[úu]blica|de\\s+projetos|de\\s+processos|da\\s+qualidade|de\\s+materiais|documental|patrimonial)",
      "arquivologia",
      "atendimento\\s+ao\\s+p[úu]blico",
      "comunica[çc][ãa]o\\s+social",
      "pol[íi]ticas\\s+p[úu]blicas",
      "f[íi]sica(?:\\s+aplicada|\\s+geral)?",
      "qu[íi]mica(?:\\s+geral|\\s+org[âa]nica|\\s+anal[íi]tica)?",
      "biologia(?:\\s+geral)?",
      "criminologia",
      "medicina\\s+legal",
      "criminal[íi]stica",
      "regimento\\s+interno(?:\\s+\\S+){0,4}",
      "sa[úu]de\\s+p[úu]blica",
      "sistema\\s+[úu]nico\\s+de\\s+sa[úu]de",
      "sus",
      "enfermagem",
      "odontologia",
      "farm[áa]cia|farmacologia",
      "psicologia(?:\\s+organizacional|\\s+cl[íi]nica|\\s+jur[íi]dica)?",
      "servi[çc]o\\s+social",
      "pedagogia",
      "conhecimentos\\s+pedag[óo]gicos",
      "conhecimentos\\s+banc[áa]rios",
      "vendas\\s+e\\s+negocia[çc][ãa]o",
      "mercado\\s+financeiro",
      "tr[âa]nsito|legisla[çc][ãa]o\\s+de\\s+tr[âa]nsito|c[óo]digo\\s+de\\s+tr[âa]nsito",
      "engenharia\\s+(?:civil|el[ée]trica|mec[âa]nica|ambiental|florestal|de\\s+produ[çc][ãa]o|de\\s+seguran[çc]a|agron[ôo]mica|sanit[áa]ria)",
      "seguran[çc]a\\s+do\\s+trabalho",
      "meio\\s+ambiente",
      "no[çc][õo]es\\s+de\\s+\\S+(?:\\s+\\S+){0,6}",
      "conhecimentos\\s+(?:de|em|sobre)\\s+\\S+(?:\\s+\\S+){0,6}",
      "fundamentos\\s+(?:de|da|do)\\s+\\S+(?:\\s+\\S+){0,5}",
    ].join("|") +
    ")(?:\\s*\\([^)]{1,45}\\))?$",
  "i"
);

// Dot-terminated abbreviations that genuinely precede a number (e.g. "art. 5º", "n. 8.112", "cap. 2")
const DOT_ABBR_BEFORE_NUMBER = new Set([
  "art", "arts", "n", "nº", "n°", "no", "inc", "al", "par",
  "p", "pp", "pág", "pag", "págs", "vol", "ed", "cap", "sec",
  "tít", "tit", "fl", "fls", "res", "port", "dec", "obs", "ex", "ref",
]);

// Abbreviations that end with a dot and should NOT cause a sentence split
const ABBREVIATIONS = new Set([
  "art", "arts", "n", "nº", "no", "inc", "al", "p", "pp", "pág", "pag", "cf", "ex",
  "etc", "dr", "dra", "sr", "sra", "prof", "profa", "obs", "cap", "sec", "tít", "tit",
  "vol", "ed", "par", "fl", "fls", "res", "port", "dec", "min", "des", "rel", "proc",
  "v", "i", "e", "et", "ltda", "me", "epp", "s", "a", "c", "j", "d", "l", "m", "r",
  "stf", "stj", "tst", "tse", "tcu", "cgu", "agu", "mpf", "dpu", "cnj", "cnmp",
  "jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez",
  "tel", "av", "cel", "gen", "maj", "ten", "sgt", "cb", "sd",
]);

// Compound prefixes that genuinely retain a hyphen across line breaks (never plain syllables like pro-, pre-, ex-, sub-, co-)
const HYPHENATED_PREFIXES = new Set([
  "lógico", "sócio", "ético", "político", "técnico", "jurídico", "econômico",
  "físico", "químico", "médico", "pós", "pré", "pró", "recém", "além", "aquém",
  "decreto", "custo", "matéria", "segunda", "terça", "quarta", "quinta", "sexta",
]);

const DANGLING_END_WORDS = new Set([
  "de", "da", "do", "das", "dos", "e", "ou", "a", "o", "as", "os", "à", "às", "ao", "aos",
  "em", "no", "na", "nos", "nas", "com", "sem", "por", "para", "pelo", "pela", "pelos",
  "pelas", "que", "entre", "sobre", "sob", "ante", "após", "até", "contra", "desde",
  "perante", "segundo", "conforme", "mediante", "durante", "lei", "leis", "decreto",
  "portaria", "resolução", "nº", "n.", "art.", "arts.", "inciso", "alínea", "seção",
  "capítulo", "título", "código", "constituição", "estatuto", "regimento", "sistema",
  "processo", "direito", "administração", "pública", "federal", "estadual", "municipal",
]);

// ============================================================================
// UTILITY HELPERS
// ============================================================================

interface RawLine {
  text: string;
  indent: number;
  blankBefore: boolean;
}

function normalizeUnicode(text: string): string {
  return text
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .replace(/[\u00A0\u2007\u202F]/g, " ")
    .replace(/[\u200B-\u200D\uFEFF\u200E\u200F]/g, "")
    .replace(/\t/g, "    ");
}

function cleanSpaces(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

function stripMarkdownHeading(line: string): { level: number; text: string } {
  const m = line.match(/^(#{1,6})\s+(.+?)\s*#*$/);
  if (m) {
    return { level: m[1].length, text: cleanSpaces(m[2]) };
  }
  // Strip wrapping bold **...** or __...__
  const bold = line.match(/^(?:\*\*|__)(.+?)(?:\*\*|__)$/);
  if (bold) {
    return { level: 0, text: cleanSpaces(bold[1]) };
  }
  return { level: 0, text: line };
}

function isAllCapsText(str: string): boolean {
  // Remove numbers, punctuation, parenthetical annotations, and Portuguese connectors
  const cleaned = str
    .replace(/\([^)]*\)/g, " ")
    .replace(/\b(?:de|da|do|das|dos|e|ou|em|no|na|nos|nas|para|por|com|sem|a|o|as|os|à|às|ao|aos)\b/g, " ");
  const letters = cleaned.match(/[A-Za-zÁÀÂÃÉÊÍÓÔÕÚÇáàâãéêíóôõúç]/g);
  if (!letters || letters.length < 3) return false;
  const upperCount = letters.filter((ch) => ch === ch.toUpperCase() && ch !== ch.toLowerCase()).length;
  return upperCount / letters.length >= 0.9;
}

function countUnclosedParens(str: string): number {
  let depth = 0;
  for (const ch of str) {
    if (ch === "(" || ch === "[") depth++;
    else if (ch === ")" || ch === "]") depth = Math.max(0, depth - 1);
  }
  return depth;
}

function isNoiseLine(trimmed: string): boolean {
  if (!trimmed) return true;
  if (/^[-=_*•·~]{3,}$/.test(trimmed)) return true;
  return PDF_NOISE_PATTERNS.some((re) => re.test(trimmed));
}

function isAreaHeader(line: string): boolean {
  const { level, text } = stripMarkdownHeading(line);
  if (level === 1 && text.length <= 90) return true;

  const cleaned = cleanSpaces(text).replace(/[:–—-]+$/, "").trim();
  if (!cleaned || cleaned.length > 110) return false;
  if (/[;.]$/.test(text) && text.length > 75) return false;

  // If it has a colon followed by numbered syllabus content, it's a subject or content, not a standalone Area
  if (/:\s*(?:1[\s.)]|a\)|[-•*])/.test(text)) return false;

  return AREA_PATTERNS.some((re) => re.test(cleaned));
}

function normalizeAreaName(line: string): string {
  const { text } = stripMarkdownHeading(line);
  return cleanSpaces(text)
    .replace(/^(?:[ÁA]REA(?:\s+DE\s+CONHECIMENTO)?)\s*[:–—-]\s*/i, "")
    .replace(/[:–—-]+$/, "")
    .trim();
}

function stripLeadingOrderPrefix(str: string): { prefix: string | null; rest: string; numParts: number[] | null; isRoman: boolean } {
  // Check numbered prefix: "4. NOÇÕES DE DIREITO" or "1.1 LÍNGUA PORTUGUESA" or "4 - DIREITO"
  const numMatch = str.match(/^(\d{1,2}(?:\.\d{1,2}){0,2})\s*(?:[.)\-–—]\s*|\s+)(.+)$/);
  if (numMatch) {
    const parts = numMatch[1].split(".").map(Number);
    if (parts.every((n) => n >= 1 && n <= 99)) {
      return { prefix: numMatch[1], rest: numMatch[2].trim(), numParts: parts, isRoman: false };
    }
  }
  // Check Roman numeral prefix: "I - LÍNGUA PORTUGUESA", "II. DIREITO"
  const romanMatch = str.match(/^([IVXLCDM]{1,5})\s*[.)\-–—]\s+(.+)$/);
  if (romanMatch && /^(?:M{0,3})(?:CM|CD|D?C{0,3})(?:XC|XL|L?X{0,3})(?:IX|IV|V?I{0,3})$/.test(romanMatch[1])) {
    return { prefix: romanMatch[1], rest: romanMatch[2].trim(), numParts: null, isRoman: true };
  }
  return { prefix: null, rest: str, numParts: null, isRoman: false };
}

function matchesKnownSubject(candidate: string): boolean {
  const cleaned = cleanSpaces(candidate)
    .replace(/^(?:DISCIPLINA|MAT[ÉE]RIA)\s*(?:\d+|[IVXLCDM]+)?\s*[:–—-]\s*/i, "")
    .replace(/[:–—-]+$/, "")
    .trim();
  const { rest } = stripLeadingOrderPrefix(cleaned);
  return KNOWN_SUBJECT_REGEX.test(cleaned) || (rest !== cleaned && KNOWN_SUBJECT_REGEX.test(rest));
}

interface InlineSubjectSplit {
  materiaName: string;
  content: string;
}

/**
 * Checks if a line has the pattern `MATÉRIA: conteúdo programático...`
 * e.g. "LÍNGUA PORTUGUESA: 1 Compreensão e interpretação de textos..."
 */
function tryExtractInlineSubject(line: string): InlineSubjectSplit | null {
  const { text } = stripMarkdownHeading(line);

  // Explicit label: "MATÉRIA: Direito Penal" (standalone) handled elsewhere;
  // check for colon separating subject from content
  const colonIdx = text.indexOf(":");
  if (colonIdx <= 1 || colonIdx > 95) return null;

  const prefix = text.slice(0, colonIdx).trim();
  const rest = text.slice(colonIdx + 1).trim();
  if (!rest || rest.length < 4) return null;

  // Exclude legal divisions, notes, or explicit sub-numbered topics (e.g. "3.2 Extinção do ato:")
  if (NON_SUBJECT_PREFIXES.test(prefix)) return null;
  if (/^\d+\.\d+/.test(prefix)) return null; // 3.2 ... is a subtopic, never an inline subject
  if (/^[-•*▪▸►➢➤✓✔]/.test(prefix)) return null;
  if (/^[a-z]\)/.test(prefix)) return null;

  // Explicit "MATÉRIA:" or "DISCIPLINA:" with content on same line? Usually "DISCIPLINA: Português" has no syllabus after it
  if (/^(?:MAT[ÉE]RIA|DISCIPLINA)\s*(?:\d+|[IVXLCDM]+)?$/i.test(prefix)) {
    return null;
  }

  // Must not look like a numbered topic with colon unless prefix is ALL CAPS or known subject + rest starts with 1
  const { numParts, rest: unprefixed } = stripLeadingOrderPrefix(prefix);
  const words = unprefixed.split(/\s+/).filter(Boolean);
  if (words.length > 12) return null;

  const restStartsWithTopicOne = /^1(?:\.1)?(?:\s*[.)\-–—]|\s+[A-ZÁÀÂÃÉÊÍÓÔÕÚÇa-z])/.test(rest);
  const restHasMultipleClauses =
    (rest.match(/;/g)?.length ?? 0) >= 2 ||
    (rest.length >= 90 && (rest.match(/\.\s+[A-ZÁÀÂÃÉÊÍÓÔÕÚÇ]/g)?.length ?? 0) >= 1);
  const prefixAllCaps = isAllCapsText(unprefixed);
  const prefixKnown = matchesKnownSubject(prefix);

  // If prefix has a number like "1. Classes de palavras: substantivo, adjetivo..." -> NOT a subject!
  if (numParts && numParts.length >= 1) {
    // Only accept numbered inline subject if prefix is ALL CAPS or known subject AND rest starts with 1 or sub-numbering
    const expectedSub = `${numParts[0]}.1`;
    const restStartsWithSub = rest.startsWith(expectedSub) || restStartsWithTopicOne;
    if ((prefixAllCaps || prefixKnown) && (restStartsWithSub || restHasMultipleClauses)) {
      return { materiaName: cleanSpaces(prefix), content: rest };
    }
    return null;
  }

  // Unnumbered prefix before colon:
  // Case 1: ALL CAPS subject (classic Cebraspe/FCC/FGV): "LÍNGUA PORTUGUESA: 1 Compreensão..."
  if (prefixAllCaps && (restStartsWithTopicOne || restHasMultipleClauses || prefixKnown || rest.length >= 25)) {
    return { materiaName: cleanSpaces(prefix), content: rest };
  }

  // Case 2: Known subject in Title Case: "Língua Portuguesa: 1. Interpretação... 2. Ortografia..."
  if (prefixKnown && (restStartsWithTopicOne || restHasMultipleClauses || rest.length >= 30)) {
    return { materiaName: cleanSpaces(prefix), content: rest };
  }

  // Case 3: Short Title Case heading followed immediately by "1 " or "1. "
  if (
    words.length <= 7 &&
    /^[A-ZÁÀÂÃÉÊÍÓÔÕÚÇ]/.test(prefix) &&
    !/[.;?!]/.test(prefix) &&
    restStartsWithTopicOne
  ) {
    return { materiaName: cleanSpaces(prefix), content: rest };
  }

  return null;
}

/**
 * Checks whether a standalone line is a Matéria (Subject) header using context (prev/next lines).
 */
function isStandaloneSubjectHeader(
  lines: RawLine[],
  index: number,
  insideMateria: boolean
): boolean {
  const current = lines[index];
  const { level, text } = stripMarkdownHeading(current.text);
  const cleaned = cleanSpaces(text);

  if (!cleaned || cleaned.length < 3 || cleaned.length > 105) return false;
  if (isAreaHeader(cleaned)) return false;

  // Markdown ## or ### heading
  if (level >= 2 && level <= 3) return true;

  // Explicit prefix "DISCIPLINA: ..." or "MATÉRIA: ..."
  if (/^(?:DISCIPLINA|MAT[ÉE]RIA)\s*(?:\d+|[IVXLCDM]+)?\s*[:–—-]\s*.+/i.test(cleaned)) {
    return true;
  }

  // Never a subject if it starts with bullets, lowercase letter, or legal divisions
  if (/^[-•*▪▸►➢➤✓✔–—]/.test(cleaned)) return false;
  if (/^[a-z]\)/.test(cleaned) || /^\([a-z]\)/i.test(cleaned)) return false;
  if (NON_SUBJECT_PREFIXES.test(cleaned)) return false;

  // Trailing semicolon or comma -> not a subject heading
  if (/[;,]$/.test(cleaned)) return false;

  const next = lines[index + 1];
  const nextText = next ? stripMarkdownHeading(next.text).text.trim() : "";
  const prev = index > 0 ? lines[index - 1] : null;
  const prevText = prev ? stripMarkdownHeading(prev.text).text.trim() : "";

  const nextStartsWithOne = /^1(?:\.1)?(?:\s*[.)\-–—]|\s+[A-ZÁÀÂÃÉÊÍÓÔÕÚÇa-z])/.test(nextText);
  const nextIsBullet = /^[-•*▪▸►➢➤✓✔–—]/.test(nextText);
  const nextIsProse =
    nextText.length >= 85 ||
    (nextText.match(/;/g)?.length ?? 0) >= 2 ||
    (nextText.match(/\.\s+[A-ZÁÀÂÃÉÊÍÓÔÕÚÇ]/g)?.length ?? 0) >= 2;
  const nextIsAreaOrEnd = !next || isAreaHeader(nextText);

  const { numParts, isRoman, rest: unprefixed } = stripLeadingOrderPrefix(cleaned);
  const isAllCaps = isAllCapsText(unprefixed);
  const isKnown = matchesKnownSubject(cleaned);

  // Case A: Multi-level numbered line (e.g. "1.1 LÍNGUA PORTUGUESA" or "4.1 Constituição")
  if (numParts && numParts.length >= 2) {
    // Only treat as Materia if it's ALL CAPS or known subject AND the next line goes deeper (e.g. 1.1.1) or resets to 1.
    const deeperPrefix = `${numParts.join(".")}.1`;
    const nextGoesDeeper = nextText.startsWith(deeperPrefix) || nextStartsWithOne;
    if ((isAllCaps || isKnown) && nextGoesDeeper && !insideMateria) {
      return true;
    }
    return false;
  }

  // Case B: Single-level numbered line (e.g. "4. NOÇÕES DE DIREITO" vs "1. Compreensão de textos")
  if (numParts && numParts.length === 1) {
    const subPrefix = `${numParts[0]}.1`;
    const nextStartsWithSub = new RegExp(`^${subPrefix.replace(".", "\\.")}(?:\\s|[.)\\-–—])`).test(nextText);
    const nextIsSibling = new RegExp(`^${numParts[0] + 1}(?:\\s*[.)\\-–—]|\\s+)`).test(nextText);

    // If next is a sibling topic like "2. ...", then "1. ..." is a Topic, NOT a Materia
    if (nextIsSibling && !isKnown) return false;

    // Look ahead: if we have "4. NOÇÕES DE DIREITO" followed by "4.1 ..." (mixed case) or "1. ..."
    if (nextStartsWithOne && (isAllCaps || isKnown)) return true;

    if (nextStartsWithSub && (isAllCaps || isKnown)) {
      // Check if children under 4.1 have further nesting (4.1.1, Título, bullets) OR if 4.1 is mixed-case while 4. is ALL CAPS
      const nextIsMixedCase = !isAllCapsText(nextText);
      const prevWasAreaOrBlank = !prev || current.blankBefore || isAreaHeader(prevText);
      if ((isAllCaps && nextIsMixedCase && (prevWasAreaOrBlank || isKnown)) || (isKnown && prevWasAreaOrBlank)) {
        return true;
      }
    }
    return false;
  }

  // Case C: Roman numeral line (e.g. "I - LÍNGUA PORTUGUESA")
  if (isRoman) {
    if ((isAllCaps || isKnown) && (nextStartsWithOne || nextIsBullet || nextIsProse || !insideMateria)) {
      return true;
    }
    return false;
  }

  // Case D: Unnumbered standalone line
  const endsWithPeriod = /\.$/.test(cleaned);
  const endsWithColon = /:$/.test(cleaned);
  const words = cleaned.replace(/:$/, "").split(/\s+/).filter(Boolean);

  // If it ends with a period and isn't a known subject or ALL CAPS followed by "1.", it's probably a topic
  if (endsWithPeriod && !isKnown && !(isAllCaps && nextStartsWithOne)) {
    return false;
  }

  // Known Brazilian subject on its own line!
  if (isKnown && !nextIsAreaOrEnd) {
    // Even if inside a materia, a standalone known subject preceded by blank line or followed by 1. / prose / bullets is a new Materia
    if (current.blankBefore || !insideMateria || nextStartsWithOne || nextIsProse || nextIsBullet || isAllCaps || endsWithColon) {
      return true;
    }
    // Check if previous line ended with `.` or `;` (end of previous subject's syllabus!)
    if (/[.;]$/.test(prevText)) {
      return true;
    }
  }

  // ALL CAPS standalone line (e.g. "LEGISLAÇÃO PORTUÁRIA", "PALEOGRAFIA")
  if (isAllCaps && words.length <= 12 && !endsWithPeriod && !nextIsAreaOrEnd) {
    // Avoid mistaking ALL CAPS bullet-less topic lists for subjects:
    // If previous line was ALSO ALL CAPS and short (no blank line between them) and next is ALSO short ALL CAPS, they're topics!
    const prevWasShortCaps = prev && !current.blankBefore && isAllCapsText(prevText) && prevText.length < 85 && !isAreaHeader(prevText);
    const nextIsShortCaps = next && !next.blankBefore && isAllCapsText(nextText) && nextText.length < 85 && !isAreaHeader(nextText) && !nextStartsWithOne;
    if (prevWasShortCaps && nextIsShortCaps) {
      return false;
    }
    if (current.blankBefore || !insideMateria || nextStartsWithOne || nextIsProse || nextIsBullet || endsWithColon || /[.;]$/.test(prevText)) {
      return true;
    }
  }

  // Structural Title-Case Heading (for niche subjects not in dictionary)
  if (
    !endsWithPeriod &&
    words.length <= 9 &&
    /^[A-ZÁÀÂÃÉÊÍÓÔÕÚÇ]/.test(cleaned) &&
    !nextIsAreaOrEnd &&
    (current.blankBefore || !insideMateria || isAreaHeader(prevText) || /[.;]$/.test(prevText)) &&
    (nextStartsWithOne || nextIsProse || (endsWithColon && nextIsBullet))
  ) {
    return true;
  }

  return false;
}

function cleanSubjectName(name: string): string {
  const { text } = stripMarkdownHeading(name);
  return cleanSpaces(text)
    .replace(/^(?:DISCIPLINA|MAT[ÉE]RIA)\s*(?:\d+|[IVXLCDM]+)?\s*[:–—-]\s*/i, "")
    .replace(/:\s*$/, "")
    .trim();
}

// ============================================================================
// STAGE 1 & 2: PREPROCESSING & PDF LINE REFLOW
// ============================================================================

function preprocessLines(rawText: string): RawLine[] {
  const normalized = normalizeUnicode(rawText);
  const rawSplit = normalized.split("\n");

  const lines: RawLine[] = [];
  let sawBlank = false;

  for (const raw of rawSplit) {
    const trimmed = raw.trim();
    if (!trimmed) {
      sawBlank = true;
      continue;
    }
    if (isNoiseLine(trimmed)) {
      continue;
    }
    const indent = raw.length - raw.trimStart().length;
    lines.push({
      text: trimmed,
      indent,
      blankBefore: sawBlank || lines.length === 0,
    });
    sawBlank = false;
  }

  // Pass 2: Reflow PDF soft-wrapped lines while preserving structural boundaries
  const reflowed: RawLine[] = [];
  for (let i = 0; i < lines.length; i++) {
    const curr = { ...lines[i] };

    while (i + 1 < lines.length) {
      const next = lines[i + 1];
      if (next.blankBefore) break;

      // Never merge into or across Area headers or obvious inline Subject headers
      if (isAreaHeader(curr.text) || isAreaHeader(next.text)) break;
      if (tryExtractInlineSubject(next.text)) break;

      // Never merge if curr itself is a standalone subject header
      if (
        !tryExtractInlineSubject(curr.text) &&
        isStandaloneSubjectHeader(lines, i, reflowed.length > 0)
      ) {
        break;
      }

      // Never merge if next starts with a structural marker (number, bullet, letter list, roman, legal division, markdown)
      if (startsWithStructuralMarker(next.text)) break;

      // Never merge if next is a standalone subject header
      if (isStandaloneSubjectHeader(lines, i + 1, true)) break;

      // Check hyphenated word break: "administra-\nção"
      const hyphenMatch = curr.text.match(/([a-záàâãéêíóôõúç]{2,})-$/i);
      if (hyphenMatch && /^[a-záàâãéêíóôõúç]/.test(next.text)) {
        const prefixWord = hyphenMatch[1].toLowerCase();
        if (HYPHENATED_PREFIXES.has(prefixWord)) {
          curr.text = curr.text + next.text;
        } else {
          curr.text = curr.text.slice(0, -1) + next.text;
        }
        i++;
        continue;
      }

      // If next has deeper indentation (not just a small hanging indent) and curr doesn't look broken mid-sentence, keep separate
      const nextStartsLower = /^[a-záàâãéêíóôõúç]/.test(next.text);
      const currUnclosedParen = countUnclosedParens(curr.text) > 0;
      const currEndsDanglingNumber = /(?:^|[.;:!?\)\]]\s+)\d{1,2}(?:\.\d{1,2}){0,3}\.?$/.test(curr.text);
      const currEndsCommaOrConnector =
        /[,\/\-–—:]$/.test(curr.text) ||
        (() => {
          const lastWord = curr.text.split(/\s+/).pop()?.toLowerCase().replace(/^[(["“']+/, "") || "";
          return DANGLING_END_WORDS.has(lastWord);
        })();
      const currEndsSentence = /[.;!?]$/.test(curr.text);

      // Should we join?
      let shouldJoin = false;

      if (currEndsDanglingNumber) {
        // PDF line break right after a topic number (e.g. "... 1.2\nElementos." or "... 3\nAgentes")
        shouldJoin = true;
      } else if (nextStartsLower) {
        // Lowercase continuation almost always means PDF line wrap (unless it's indented bulletless sub-item after a colon)
        if (!curr.text.endsWith(":") || next.indent <= curr.indent + 1) {
          shouldJoin = true;
        }
      } else if (currUnclosedParen) {
        shouldJoin = true;
      } else if (currEndsCommaOrConnector && !curr.text.endsWith(":")) {
        shouldJoin = true;
      } else if (
        !currEndsSentence &&
        curr.text.length >= 55 &&
        /[.;]$/.test(next.text) &&
        next.indent <= curr.indent + 4
      ) {
        // Long unwrapped line in a punctuated PDF followed by its sentence completion
        shouldJoin = true;
      }

      if (!shouldJoin) break;

      curr.text = `${curr.text} ${next.text}`;
      i++;
    }

    reflowed.push(curr);
  }

  return reflowed;
}

function startsWithStructuralMarker(text: string): boolean {
  const t = text.trim();
  if (/^#{1,6}\s+/.test(t)) return true;
  if (/^[-•*▪▸►➢➤✓✔–—]\s+/.test(t)) return true;
  if (/^\d{1,2}(?:\.\d{1,2}){0,3}(?:\s*[.)\-–—]\s*|\s+)(?=[A-ZÁÀÂÃÉÊÍÓÔÕÚÇa-z0-9("“'\[])/.test(t)) {
    // Reject dates/laws at start of line like "14.133/2021" or "8.112/1990" or "1988 e"
    if (/^\d+\.\d{3}\/\d{2,4}/.test(t)) return false;
    if (/^\d{1,2}[ºª°]/.test(t)) return false;
    return true;
  }
  if (/^(?:[a-z]\)|\([a-z]\))\s+/i.test(t)) return true;
  if (/^[IVXLCDM]{1,5}\s*[.)\-–—]\s+/.test(t)) return true;
  if (/^(?:t[íi]tulo|cap[íi]tulo|se[çc][ãa]o|subse[çc][ãa]o|livro|parte\s+(?:geral|especial|[ivxlcdm\d]))\b/i.test(t)) {
    return true;
  }
  return false;
}

// ============================================================================
// STAGE 4: INLINE TOKENIZATION & SPLITTING INSIDE A MATÉRIA
// ============================================================================

interface InlineMarker {
  index: number;
  parts: number[];
}

function getPreviousWordBefore(text: string, pos: number): string {
  const before = text.slice(0, pos).trimEnd();
  // Strip trailing punctuation to inspect the word right before it
  const m = before.match(/([A-Za-zÁÀÂÃÉÊÍÓÔÕÚÇáàâãéêíóôõúç§$º°.\-]+)[.;:!?\)\]]*$/);
  if (!m) return "";
  return m[1].toLowerCase().replace(/\.+$/, "");
}

function isPlausibleSequenceStep(prev: number[] | null, curr: number[]): boolean {
  // Reject huge numbers (years, law numbers like 14.133 -> 133)
  if (curr.some((n) => n < 1 || n > 80)) return false;

  if (!prev) {
    // First item in a paragraph: normally starts at 1, or single-depth number <= 40, or X.1
    if (curr[0] === 1) return true;
    if (curr.length === 1 && curr[0] <= 40) return true;
    if (curr.length >= 2 && curr[curr.length - 1] <= 5) return true;
    return false;
  }

  const prevLen = prev.length;
  const currLen = curr.length;

  // Same depth: e.g. [4] -> [5], or [4, 1] -> [4, 2]
  if (currLen === prevLen) {
    let samePrefix = true;
    for (let i = 0; i < currLen - 1; i++) {
      if (curr[i] !== prev[i]) {
        samePrefix = false;
        break;
      }
    }
    if (samePrefix) {
      const diff = curr[currLen - 1] - prev[prevLen - 1];
      return diff >= 1 && diff <= 6;
    }
    // Jump to next parent's first child: [4, 2] -> [5, 1]
    if (currLen >= 2 && curr[currLen - 2] === prev[prevLen - 2] + 1 && curr[currLen - 1] === 1) {
      return true;
    }
    return false;
  }

  // Going deeper: [4] -> [4, 1] or [4, 1] -> [4, 1, 1]
  if (currLen > prevLen && currLen <= prevLen + 2) {
    for (let i = 0; i < prevLen; i++) {
      if (curr[i] !== prev[i]) return false;
    }
    return curr[currLen - 1] >= 1 && curr[currLen - 1] <= 5;
  }

  // Popping up to shallower depth: [4, 2] -> [5] or [4, 1, 2] -> [4, 2] or [5]
  if (currLen < prevLen) {
    for (let i = 0; i < currLen - 1; i++) {
      if (curr[i] !== prev[i]) return false;
    }
    const diff = curr[currLen - 1] - prev[currLen - 1];
    return diff >= 1 && diff <= 6;
  }

  return false;
}

/**
 * Splits a single line/paragraph containing inline numbered items (Cebraspe style):
 * "1 Compreensão... 2 Reconhecimento... 4.1 Emprego... 4.2 Tempos..."
 * while strictly protecting law numbers (Lei nº 14.133/2021), articles (art. 5º), software versions, etc.
 */
function splitInlineNumberedParagraph(
  line: string,
  lastSeenParts: number[] | null
): { segments: string[]; lastParts: number[] | null } {
  const candidates: InlineMarker[] = [];

  // Match numbers at start of string OR preceded by sentence punctuation + whitespace
  const regex = /(?:^|(?<=[.;:!?\)\]]\s+))(\d{1,2}(?:\.\d{1,2}){0,3})(?=[.)\-–—]|\s+)/g;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(line)) !== null) {
    const numStr = match[1];
    const startIdx = match.index;
    const afterNumIdx = startIdx + numStr.length;
    const afterText = line.slice(afterNumIdx);

    // Reject if immediately followed by /year (14.133/2021), ordinal (1º, 1.º), %, comma, or digit
    if (/^(?:\/\d|\.\s*[ºª°]|[ºª°%,])/.test(afterText)) continue;

    // Must be followed by optional separator (., ), -, –) + whitespace + valid content start
    const sepMatch = afterText.match(/^(?:[.)\-–—]\s*|\s+)(.*)$/);
    if (!sepMatch) continue;
    const contentAfter = sepMatch[1];
    if (!contentAfter) continue;

    // Reject "1 a 10", "5 e 6", "10 de maio", "2020 a 2024"
    if (/^(?:a\s+\d|e\s+\d|ou\s+\d|ao\s+\d|até\s+\d|de\s+(?:janeiro|fevereiro|mar[çc]o|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro))/i.test(contentAfter)) {
      continue;
    }

    // For inline splits (not at start of line), check surrounding context carefully
    if (startIdx > 0) {
      // Must not be inside unclosed parentheses!
      if (countUnclosedParens(line.slice(0, startIdx)) > 0) continue;

      // Must not be preceded by a dot-terminated abbreviation (art. 5º, n. 8.112, cap. 2)
      const beforeTrimmed = line.slice(0, startIdx).trimEnd();
      if (beforeTrimmed.endsWith(".")) {
        const prevWord = getPreviousWordBefore(line, startIdx);
        if (DOT_ABBR_BEFORE_NUMBER.has(prevWord)) continue;
      }

      // Inline top-level numbers should start a capitalized phrase (or quote/paren)
      const isDotted = numStr.includes(".");
      if (!isDotted && !/^[A-ZÁÀÂÃÉÊÍÓÔÕÚÇ("“'\[]/.test(contentAfter)) {
        continue;
      }
      if (isDotted && !/^[A-ZÁÀÂÃÉÊÍÓÔÕÚÇa-záàâãéêíóôõúç("“'\[]/.test(contentAfter)) {
        continue;
      }
    }

    const parts = numStr.split(".").map(Number);
    candidates.push({ index: startIdx, parts });
  }

  if (candidates.length === 0) {
    return { segments: [line], lastParts: lastSeenParts };
  }

  // Filter candidates sequentially so rogue numbers inside prose are skipped
  const accepted: InlineMarker[] = [];
  let currentPrev = lastSeenParts;

  for (let i = 0; i < candidates.length; i++) {
    const cand = candidates[i];
    if (cand.index === 0) {
      // Starting marker on the line: accept if reasonable (either continues sequence or starts a fresh sequence at 1)
      if (
        !currentPrev ||
        isPlausibleSequenceStep(currentPrev, cand.parts) ||
        cand.parts[0] === 1
      ) {
        accepted.push(cand);
        currentPrev = cand.parts;
      }
    } else if (isPlausibleSequenceStep(currentPrev, cand.parts)) {
      accepted.push(cand);
      currentPrev = cand.parts;
    } else if (
      // Allow starting sequence at index > 0 ONLY if we haven't seen any number yet and it starts at 1 (e.g. intro text before "1 ...")
      !currentPrev &&
      cand.parts.length === 1 &&
      cand.parts[0] === 1 &&
      i + 1 < candidates.length &&
      isPlausibleSequenceStep(cand.parts, candidates[i + 1].parts)
    ) {
      accepted.push(cand);
      currentPrev = cand.parts;
    }
  }

  if (accepted.length <= 1) {
    if (accepted.length === 1 && accepted[0].index > 0) {
      const before = line.slice(0, accepted[0].index).trim();
      const after = line.slice(accepted[0].index).trim();
      const segs = [before, after].filter(Boolean);
      return { segments: segs, lastParts: currentPrev };
    }
    return { segments: [line], lastParts: currentPrev };
  }

  const segments: string[] = [];
  if (accepted[0].index > 0) {
    const lead = line.slice(0, accepted[0].index).trim();
    if (lead) segments.push(lead);
  }

  for (let i = 0; i < accepted.length; i++) {
    const start = accepted[i].index;
    const end = i + 1 < accepted.length ? accepted[i + 1].index : line.length;
    const chunk = line.slice(start, end).trim();
    if (chunk) segments.push(chunk);
  }

  return { segments, lastParts: currentPrev };
}

/**
 * Splits a string by semicolons `;`, respecting parentheses/brackets.
 */
function splitBySemicolonRespectingParens(text: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === "(" || ch === "[") depth++;
    else if (ch === ")" || ch === "]") depth = Math.max(0, depth - 1);
    else if (ch === ";" && depth === 0) {
      const piece = text.slice(start, i).trim();
      if (piece) parts.push(piece);
      start = i + 1;
    }
  }

  const tail = text.slice(start).trim();
  if (tail) parts.push(tail);
  return parts;
}

/**
 * Splits unnumbered prose by sentences (`. `) while protecting abbreviations,
 * decimal/law numbers, and parentheticals.
 */
function splitBySentencesRespectingAbbr(text: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === "(" || ch === "[") {
      depth++;
      continue;
    }
    if (ch === ")" || ch === "]") {
      depth = Math.max(0, depth - 1);
      continue;
    }

    if (ch === "." && depth === 0) {
      // Must be followed by whitespace + Uppercase letter
      const rest = text.slice(i + 1);
      const nextMatch = rest.match(/^\s+([A-ZÁÀÂÃÉÊÍÓÔÕÚÇ])/);
      if (!nextMatch) continue;

      // Check word immediately before the dot
      const before = text.slice(start, i);
      const wordMatch = before.match(/([A-Za-zÁÀÂÃÉÊÍÓÔÕÚÇáàâãéêíóôõúç0-9ºª°]+)$/);
      if (wordMatch) {
        const prevToken = wordMatch[1].toLowerCase();
        // Skip abbreviations, single letters, and numbers (like "1." or "art.")
        if (
          ABBREVIATIONS.has(prevToken) ||
          /^\d+$/.test(prevToken) ||
          (prevToken.length === 1 && /[a-z]/.test(prevToken))
        ) {
          continue;
        }
      }

      const piece = text.slice(start, i + 1).trim();
      if (piece.length >= 3) {
        parts.push(piece);
        start = i + 1;
      }
    }
  }

  const tail = text.slice(start).trim();
  if (tail) parts.push(tail);
  return parts;
}

/**
 * Splits inline lettered lists like "a) foo; b) bar; c) baz" or "(a) foo (b) bar".
 */
function trySplitInlineLettered(text: string): { prefix: string | null; items: string[] } | null {
  const regex = /(?:^|(?<=[.;:(\s]))(?:\(([a-z])\)|([a-z])\))\s+/g;
  const matches: { index: number; letter: string }[] = [];
  let m: RegExpExecArray | null;

  while ((m = regex.exec(text)) !== null) {
    const letter = (m[1] || m[2]).toLowerCase();
    // Avoid matching inside parentheses unless the marker itself is "(a)"
    if (!m[1] && countUnclosedParens(text.slice(0, m.index)) > 0) continue;
    matches.push({ index: m.index, letter });
  }

  if (matches.length < 2) return null;

  // Verify sequential starting at 'a'
  const seq: { index: number; letter: string }[] = [];
  let expectedCode = "a".charCodeAt(0);
  for (const item of matches) {
    if (item.letter.charCodeAt(0) === expectedCode) {
      seq.push(item);
      expectedCode++;
    }
  }

  if (seq.length < 2) return null;

  const prefix = text.slice(0, seq[0].index).replace(/[:;\s]+$/, "").trim() || null;
  const items: string[] = [];
  for (let i = 0; i < seq.length; i++) {
    const start = seq[i].index;
    const end = i + 1 < seq.length ? seq[i + 1].index : text.length;
    const chunk = text.slice(start, end).replace(/[;\s]+$/, "").trim();
    if (chunk) items.push(chunk);
  }

  return { prefix, items };
}

// ============================================================================
// STAGE 5: CLASSIFYING ITEMS AND BUILDING THE TREE
// ============================================================================

type ItemKind = "numbered" | "legal" | "roman" | "letter" | "bullet" | "plain";

interface ParsedItem {
  kind: ItemKind;
  text: string;
  indent: number;
  numParts?: number[];
  legalRank?: number; // 1 = livro/parte, 2 = título, 3 = capítulo, 4 = seção, 5 = subseção
}

function classifyItem(rawText: string, indent: number): ParsedItem {
  const text = cleanSpaces(rawText);

  // 1. Numbered: "1 ...", "1. ...", "4.1 ...", "4.1.1 ..."
  const numMatch = text.match(/^(\d{1,2}(?:\.\d{1,2}){0,3})(?:\s*[.)\-–—]\s*|\s+)(.+)$/);
  if (numMatch) {
    const parts = numMatch[1].split(".").map(Number);
    const rest = numMatch[2];
    const isLawOrOrdinal =
      /^(?:\/\d|[ºª°%])/.test(text.slice(numMatch[1].length)) ||
      /^\d+\.\d{3}\//.test(text);
    if (!isLawOrOrdinal && parts.every((n) => n >= 1 && n <= 80) && rest.trim().length > 0) {
      return { kind: "numbered", text, indent, numParts: parts };
    }
  }

  // 2. Legal structural divisions: Livro, Parte, Título, Capítulo, Seção, Subseção
  const strippedBullet = text.replace(/^[-•*▪▸►➢➤✓✔–—]\s+/, "").trim();
  const legalMatch = strippedBullet.match(
    /^(livro|parte|t[íi]tulo|cap[íi]tulo|subse[çc][ãa]o|se[çc][ãa]o)\s+(?:[ivxlcdm\d]+|geral|especial|[úu]nic[oa])\b/i
  );
  if (legalMatch) {
    const kw = legalMatch[1].toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    const rankMap: Record<string, number> = {
      livro: 1,
      parte: 1,
      titulo: 2,
      capitulo: 3,
      secao: 4,
      subsecao: 5,
    };
    return { kind: "legal", text: strippedBullet, indent, legalRank: rankMap[kw] ?? 3 };
  }

  // 3. Lettered item: "a) ...", "(a) ...", "a. ..."
  if (/^(?:[a-z]\)|\([a-z]\)|[a-z]\.\s+)/i.test(strippedBullet)) {
    return { kind: "letter", text: strippedBullet, indent };
  }

  // 4. Roman numeral item: "I - ...", "II. ...", "III) ..."
  const romanMatch = strippedBullet.match(/^([IVXLCDM]{1,5})\s*[.)\-–—]\s+(.+)$/);
  if (
    romanMatch &&
    /^(?:M{0,3})(?:CM|CD|D?C{0,3})(?:XC|XL|L?X{0,3})(?:IX|IV|V?I{0,3})$/.test(romanMatch[1])
  ) {
    return { kind: "roman", text: strippedBullet, indent };
  }

  // 5. Bullet item: "- ...", "• ...", "* ..."
  if (/^[-•*▪▸►➢➤✓✔–—]\s+/.test(text)) {
    return { kind: "bullet", text: strippedBullet, indent };
  }

  return { kind: "plain", text, indent };
}

function capitalizeFirst(str: string): string {
  const trimmed = str.trim();
  if (!trimmed) return trimmed;
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
}

function createTopico(titulo: string): Topico {
  return {
    id: uuidv4(),
    titulo: cleanSpaces(titulo),
    visto: false,
    data_estudo: null,
    revisoes_agendadas: [],
    subtopicos: [],
  };
}

function createSubtopico(titulo: string): Subtopico {
  return {
    id: uuidv4(),
    titulo: cleanSpaces(titulo),
    visto: false,
    data_estudo: null,
    revisoes_agendadas: [],
  };
}

function buildTopicsForMateria(
  rawLines: RawLine[],
  options: Required<EditalParseOptions>
): Topico[] {
  // Step 1: Split inline numbered items across each line while tracking numbering sequence
  const expandedItems: ParsedItem[] = [];
  let lastNumParts: number[] | null = null;

  for (const rawLine of rawLines) {
    const { segments, lastParts } = splitInlineNumberedParagraph(rawLine.text, lastNumParts);
    lastNumParts = lastParts;

    for (const seg of segments) {
      const classified = classifyItem(seg, rawLine.indent);
      if (classified.kind === "numbered" && classified.numParts) {
        lastNumParts = classified.numParts;
      }
      expandedItems.push(classified);
    }
  }

  // Step 2: Check if this Matéria has ANY numbered items
  const numberedItems = expandedItems.filter((it) => it.kind === "numbered" && it.numParts);
  const hasNumbered = numberedItems.length > 0;
  const minNumDepth = hasNumbered
    ? Math.min(...numberedItems.map((it) => it.numParts!.length))
    : 1;

  // Check legal items minimum rank (used when no numbered items exist)
  const legalItems = expandedItems.filter((it) => it.kind === "legal");
  const minLegalRank =
    legalItems.length > 0 ? Math.min(...legalItems.map((it) => it.legalRank ?? 2)) : 2;

  // Determine base indentation for non-numbered bullet/plain lists
  const baseIndent =
    expandedItems.length > 0 ? Math.min(...expandedItems.map((it) => it.indent)) : 0;

  // Step 3: For unnumbered blocks, apply semicolon / sentence splitting when appropriate
  const finalStream: ParsedItem[] = [];
  for (const item of expandedItems) {
    // Check inline lettered lists like "1. Requisitos: a) competência; b) finalidade; c) forma."
    const inlineLetters = trySplitInlineLettered(item.text);
    if (inlineLetters && inlineLetters.items.length >= 2) {
      if (inlineLetters.prefix) {
        finalStream.push({ ...item, text: inlineLetters.prefix });
      }
      for (const letterItem of inlineLetters.items) {
        finalStream.push({ kind: "letter", text: letterItem, indent: item.indent + 2 });
      }
      continue;
    }

    // If unnumbered plain/bullet text has semicolons -> split into discrete items
    if (
      options.splitBySemicolon &&
      (item.kind === "plain" || item.kind === "bullet") &&
      item.text.includes(";")
    ) {
      const semiParts = splitBySemicolonRespectingParens(item.text);
      if (semiParts.length >= 2) {
        // Check if the first piece has a topic header prefix before ":" (e.g. "Direito Penal: aplicação da lei; do crime")
        const firstColon = semiParts[0].indexOf(":");
        if (
          !hasNumbered &&
          firstColon > 3 &&
          firstColon <= 65 &&
          semiParts[0].slice(firstColon + 1).trim().length >= 5 &&
          !/^lei\s+n/i.test(semiParts[0].slice(0, firstColon)) &&
          semiParts.length >= 3 &&
          rawLines.length > 1
        ) {
          // Treat the prefix before ":" as a Topico and the semicolon clauses as Subtopicos!
          const headTitle = semiParts[0].slice(0, firstColon).trim();
          const firstSub = capitalizeFirst(semiParts[0].slice(firstColon + 1).trim());
          finalStream.push({ kind: "plain", text: headTitle, indent: baseIndent });
          finalStream.push({ kind: "bullet", text: firstSub, indent: baseIndent + 2 });
          for (let k = 1; k < semiParts.length; k++) {
            finalStream.push({
              kind: "bullet",
              text: capitalizeFirst(semiParts[k]),
              indent: baseIndent + 2,
            });
          }
        } else {
          for (const piece of semiParts) {
            finalStream.push({
              kind: item.kind,
              text: capitalizeFirst(piece),
              indent: item.indent,
            });
          }
        }
        continue;
      }
    }

    // If unnumbered plain prose with NO semicolons has multiple sentences -> split into discrete topics
    if (
      options.splitSentencesWhenUnnumbered &&
      !hasNumbered &&
      item.kind === "plain" &&
      !item.text.includes(";") &&
      item.text.length >= 90
    ) {
      const sentences = splitBySentencesRespectingAbbr(item.text);
      if (sentences.length >= 2) {
        for (const sent of sentences) {
          finalStream.push({ kind: "plain", text: sent, indent: item.indent });
        }
        continue;
      }
    }

    finalStream.push(item);
  }

  // Step 4: Assemble Topicos & Subtopicos hierarchy
  const topicos: Topico[] = [];
  let currentTopico: Topico | null = null;
  let currentTopicoIndent = baseIndent;
  let currentTopicoKind: ItemKind | null = null;

  for (const item of finalStream) {
    if (!item.text) continue;

    if (item.kind === "numbered" && item.numParts) {
      if (item.numParts.length <= minNumDepth) {
        currentTopico = createTopico(item.text);
        currentTopicoIndent = item.indent;
        currentTopicoKind = "numbered";
        topicos.push(currentTopico);
      } else {
        // Subtopico (depth > minNumDepth, including depth 3+ flattened cleanly)
        if (!currentTopico) {
          currentTopico = createTopico(item.text);
          currentTopicoIndent = item.indent;
          currentTopicoKind = "numbered";
          topicos.push(currentTopico);
        } else {
          currentTopico.subtopicos.push(createSubtopico(item.text));
        }
      }
      continue;
    }

    if (item.kind === "legal") {
      // If we are inside a numbered topic (like "4.1 Constituição Federal"), all legal divisions are Subtopicos
      if (hasNumbered && currentTopico) {
        currentTopico.subtopicos.push(createSubtopico(item.text));
      } else if ((item.legalRank ?? 2) <= minLegalRank) {
        currentTopico = createTopico(item.text);
        currentTopicoIndent = item.indent;
        currentTopicoKind = "legal";
        topicos.push(currentTopico);
      } else if (currentTopico) {
        currentTopico.subtopicos.push(createSubtopico(item.text));
      } else {
        currentTopico = createTopico(item.text);
        currentTopicoIndent = item.indent;
        currentTopicoKind = "legal";
        topicos.push(currentTopico);
      }
      continue;
    }

    if (item.kind === "letter") {
      if (currentTopico && currentTopicoKind !== "letter") {
        currentTopico.subtopicos.push(createSubtopico(item.text));
      } else {
        currentTopico = createTopico(item.text);
        currentTopicoIndent = item.indent;
        currentTopicoKind = "letter";
        topicos.push(currentTopico);
      }
      continue;
    }

    if (item.kind === "roman") {
      if (hasNumbered && currentTopico) {
        currentTopico.subtopicos.push(createSubtopico(item.text));
      } else {
        currentTopico = createTopico(item.text);
        currentTopicoIndent = item.indent;
        currentTopicoKind = "roman";
        topicos.push(currentTopico);
      }
      continue;
    }

    if (item.kind === "bullet") {
      const isIndentedSub = currentTopico !== null && item.indent >= currentTopicoIndent + 2;
      const isBulletUnderNumberedOrRoman =
        currentTopico !== null && (currentTopicoKind === "numbered" || currentTopicoKind === "roman" || currentTopicoKind === "legal");

      if (isIndentedSub || isBulletUnderNumberedOrRoman) {
        currentTopico!.subtopicos.push(createSubtopico(item.text));
      } else {
        currentTopico = createTopico(item.text);
        currentTopicoIndent = item.indent;
        currentTopicoKind = "bullet";
        topicos.push(currentTopico);
      }
      continue;
    }

    // Plain item
    if (currentTopico !== null && item.indent >= currentTopicoIndent + 2) {
      currentTopico.subtopicos.push(createSubtopico(item.text));
    } else if (hasNumbered && currentTopico && item.text.length <= 120 && currentTopicoKind === "numbered") {
      // Unnumbered line sitting under a numbered topic -> treat as Subtopico (e.g. "Direitos sociais" under "4.1 ...")
      currentTopico.subtopicos.push(createSubtopico(item.text));
    } else {
      currentTopico = createTopico(item.text);
      currentTopicoIndent = item.indent;
      currentTopicoKind = "plain";
      topicos.push(currentTopico);
    }
  }

  // Step 5: Optional enrichment — if a numbered Topico has NO subtopicos of its own,
  // and contains `Heading: clause 1; clause 2; ...` with semicolons, expand into clean Subtopicos!
  if (options.splitBySemicolon) {
    for (const topico of topicos) {
      if (topico.subtopicos.length > 0) continue;
      if (!topico.titulo.includes(";")) continue;

      const colonIdx = topico.titulo.indexOf(":");
      if (colonIdx <= 2 || colonIdx > 95) continue;

      const head = topico.titulo.slice(0, colonIdx).trim();
      const tail = topico.titulo.slice(colonIdx + 1).trim();
      const semiParts = splitBySemicolonRespectingParens(tail);

      if (semiParts.length >= 2 && semiParts.every((p) => p.length >= 3)) {
        topico.titulo = head;
        topico.subtopicos = semiParts.map((p) =>
          createSubtopico(capitalizeFirst(p.replace(/[.;]+$/, "").trim()))
        );
      }
    }
  }

  return topicos;
}

// ============================================================================
// MAIN ENTRY POINT
// ============================================================================

interface RawAreaBucket {
  area: string;
  materias: {
    nome: string;
    lines: RawLine[];
  }[];
}

export function parseEditalLocal(
  rawText: string,
  userOptions?: EditalParseOptions
): AreaConhecimento[] {
  const options: Required<EditalParseOptions> = {
    splitBySemicolon: userOptions?.splitBySemicolon ?? true,
    splitSentencesWhenUnnumbered: userOptions?.splitSentencesWhenUnnumbered ?? true,
    defaultAreaName: userOptions?.defaultAreaName ?? "CONHECIMENTOS GERAIS",
    defaultMateriaName: userOptions?.defaultMateriaName ?? "Conteúdo Programático",
  };

  if (!rawText || !rawText.trim()) {
    return [];
  }

  const lines = preprocessLines(rawText);
  if (lines.length === 0) {
    return [];
  }

  const buckets: RawAreaBucket[] = [];
  let currentArea: RawAreaBucket | null = null;
  let currentMateria: { nome: string; lines: RawLine[] } | null = null;

  const ensureArea = () => {
    if (!currentArea) {
      currentArea = { area: options.defaultAreaName, materias: [] };
      buckets.push(currentArea);
    }
    return currentArea;
  };

  const ensureMateria = () => {
    const area = ensureArea();
    if (!currentMateria) {
      currentMateria = { nome: options.defaultMateriaName, lines: [] };
      area.materias.push(currentMateria);
    }
    return currentMateria;
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    // 1. Check Area de Conhecimento header
    if (isAreaHeader(line.text)) {
      const areaName = normalizeAreaName(line.text);
      currentArea = { area: areaName || options.defaultAreaName, materias: [] };
      buckets.push(currentArea);
      currentMateria = null;
      continue;
    }

    // 2. Check Inline Subject header (e.g. "LÍNGUA PORTUGUESA: 1 Compreensão...")
    const inlineSubject = tryExtractInlineSubject(line.text);
    if (inlineSubject) {
      const area = ensureArea();
      currentMateria = {
        nome: cleanSubjectName(inlineSubject.materiaName),
        lines: [{ text: inlineSubject.content, indent: line.indent, blankBefore: true }],
      };
      area.materias.push(currentMateria);
      continue;
    }

    // 3. Check Standalone Subject header
    if (isStandaloneSubjectHeader(lines, i, currentMateria !== null)) {
      const area = ensureArea();
      currentMateria = {
        nome: cleanSubjectName(line.text),
        lines: [],
      };
      area.materias.push(currentMateria);
      continue;
    }

    // 4. Otherwise, content line belonging to current Materia
    const mat = ensureMateria();
    mat.lines.push(line);
  }

  // Convert buckets into AreaConhecimento[]
  const result: AreaConhecimento[] = [];

  for (const bucket of buckets) {
    const materias: Materia[] = [];

    for (const rawMat of bucket.materias) {
      const topicos = buildTopicsForMateria(rawMat.lines, options);
      if (topicos.length > 0) {
        materias.push({
          id: uuidv4(),
          nome: rawMat.nome,
          topicos,
        });
      }
    }

    if (materias.length > 0) {
      result.push({
        id: uuidv4(),
        area: bucket.area,
        materias,
      });
    }
  }

  // Fallback: if user pasted only a few plain lines that all looked like headings (0 topics extracted),
  // treat every non-empty line as a topic under the default Area & Matéria.
  if (result.length === 0) {
    const fallbackTopicos = lines.map((l) => createTopico(l.text));
    if (fallbackTopicos.length > 0) {
      return [
        {
          id: uuidv4(),
          area: options.defaultAreaName,
          materias: [
            {
              id: uuidv4(),
              nome: options.defaultMateriaName,
              topicos: fallbackTopicos,
            },
          ],
        },
      ];
    }
  }

  return result;
}

export function getEditalParseStats(areas: AreaConhecimento[]): EditalParseStats {
  let materias = 0;
  let topicos = 0;
  let subtopicos = 0;

  for (const area of areas) {
    materias += area.materias.length;
    for (const mat of area.materias) {
      topicos += mat.topicos.length;
      for (const top of mat.topicos) {
        subtopicos += top.subtopicos.length;
      }
    }
  }

  return {
    areas: areas.length,
    materias,
    topicos,
    subtopicos,
    totalItens: topicos + subtopicos,
  };
}

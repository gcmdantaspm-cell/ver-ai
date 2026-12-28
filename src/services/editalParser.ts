import { v4 as uuidv4 } from "uuid";
import { AreaConhecimento, Materia, Topico, Subtopico, SubSubtopico } from "../types";

export interface EditalParseOptions {
  /**
   * When true ("Fiel ao Edital"), preserves every topic and subtopic 100% verbatim as written
   * in the official edital (never cutting colons/commas or inventing extra subtopics),
   * and maps 3rd-level items (e.g. 1.1.1) into `subitens`.
   */
  exactEditalMode?: boolean;
  /** Split unnumbered topics or colon-prefixed lists separated by semicolons `;` and commas `,` (default: true) */
  splitBySemicolon?: boolean;
  /** Split multi-sentence topics / unnumbered prose paragraphs by sentences `. ` (default: true) */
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
  subitens: number;
  totalItens: number;
}

// ============================================================================
// KNOWLEDGE DICTIONARIES FOR BRAZILIAN PUBLIC EXAMS (CONCURSOS PÚBLICOS)
// ============================================================================

const AREA_ORDER_PREFIX =
  "(?:(?:(?:\\(\\s*P\\d+\\s*\\)|P[1-6]|\\d{1,2}(?:\\.\\d{1,2}){0,3}|[IVXLCDM]{1,5})\\s*[-–—.:)]?\\s+){0,2})";

const AREA_CORE_TYPES =
  "(?:B[ÁA]SICOS|GERAIS|ESPEC[ÍI]FICOS|COMPLEMENTARES|ESPECIALIZADOS|TRANSVERSAIS|COMUNS|FUNDAMENTAIS|T[ÉE]CNICOS|INICIAIS|DIVERSIFICADOS)";

const AREA_PATTERNS: RegExp[] = [
  new RegExp(`^${AREA_ORDER_PREFIX}CONHECIMENTOS\\s+${AREA_CORE_TYPES}\\b`, "i"),
  new RegExp(`^${AREA_ORDER_PREFIX}DISCIPLINAS\\s+(?:B[ÁA]SICAS|GERAIS|ESPEC[ÍI]FICAS|COMUNS|COMPLEMENTARES)\\b`, "i"),
  new RegExp(`^${AREA_ORDER_PREFIX}(?:BLOCO|GRUPO|M[ÓO]DULO)\\s+(?:[IVXLCDM]+|\\d+|B[ÁA]SICO|GERAL|ESPEC[ÍI]FICO|[ÚU]NICO)\\b`, "i"),
  /^(?:PROVA\s+(?:OBJETIVA|DISCURSIVA|PRELIMINAR|I|II|III|IV|1|2|3|4)|(?:\(\s*P[1-4]\s*\)|P[1-4])\s*[-–—:])\b/i,
  /^(?:[ÁA]REA(?:\s+DE\s+CONHECIMENTO)?)\s*[:–—-]\s*.+/i,
  /^PARTE\s+(?:[IVXLCDM]+|\d+)\s*[-–—:]\s*(?:CONHECIMENTOS|DISCIPLINAS|PROVA)/i,
];

const PREAMBLE_NOISE_PATTERNS: RegExp[] = [
  /^(?:ANEXO\s+[IVXLCDM\d]+)(?:\s*[-–—:]\s*(?:CONTE[ÚU]DO(?:S)?\s+PROGRAM[ÁA]TICO(?:S)?|PROGRAMA(?:\s+DE\s+PROVAS)?))?$/i,
  /^(?:\\d{1,2}(?:\\.\\d{1,2}){0,3}\\s*[-–—.)]?\\s*)?(?:CONTE[ÚU]DO(?:S)?\s+PROGRAM[ÁA]TICO(?:S)?|PROGRAMA\s+DE\s+PROVAS|OBJETOS\s+DE\s+AVALIA[ÇC][ÃA]O)\s*:?$/i,
  /^(?:N[ÍI]VEL|ENSINO)\s+(?:SUPERIOR|M[ÉE]DIO|FUNDAMENTAL|T[ÉE]CNICO)(?:\s*[-–—\/]\s*.{1,40})?:?$/i,
  /^(?:COMUM\s+A\s+TODOS\s+OS\s+CARGOS|PARA\s+TODOS\s+OS\s+CARGOS(?:\s+DE\s+N[ÍI]VEL\s+\S+)?)\s*:?$/i,
];

const NON_SUBJECT_PREFIXES =
  /^(?:t[íi]tulo|cap[íi]tulo|se[çc][ãa]o|subse[çc][ãa]o|livro|art\.?|arts\.?|artigo|artigos|par[áa]grafo|inciso|al[íi]nea|lei\s+(?:n|federal|estadual|municipal|complementar|org[âa]nica)|decreto(?:-lei)?\s+n|portaria\s+n|resolu[çc][ãa]o\s+n|instru[çc][ãa]o\s+normativa|emenda\s+constitucional|medida\s+provis[óo]ria|s[úu]mula|obs\.?|observa[çc][ãa]o|observa[çc][õo]es|nota\s*:|notas\s*:|anexo\s+[ivxlcdm\d]|conte[úu]do\s+program[áa]tico|refer[êe]ncias|bibliografia)\b/i;

const PDF_NOISE_PATTERNS: RegExp[] = [
  /^p[áa]gina\s+\d+(?:\s*(?:de|\/)\s*\d+)?$/i,
  /^[-–—]\s*\d+\s*[-–—]$/,
  /^\d{1,3}$/,
  /^(?:https?:\/\/|www\.)\S+$/i,
  /^di[áa]rio\s+oficial\s+(?:da\s+uni[ãa]o|do\s+estado|do\s+munic[íi]pio|do\s+df)/i,
  /^issn\s+\d/i,
  /^documento\s+assinado\s+digitalmente/i,
];

// Core Brazilian exam discipline stems. Allows compound discipline names (e.g. "Direito Constitucional e Administrativo",
// "Língua Portuguesa e Redação Oficial", "Matemática e Raciocínio Lógico") while avoiding topic-level phrases.
const SINGLE_DISCIPLINE_PATTERN = [
  "l[íi]ngua\\s+portuguesa(?:\\s+e\\s+interpreta[çc][ãa]o\\s+de\\s+textos?)?",
  "portugu[êe]s(?:\\s+instrumental)?",
  "interpreta[çc][ãa]o\\s+de\\s+textos?",
  "gram[áa]tica",
  "literatura(?:\\s+brasileira)?",
  "l[íi]ngua\\s+inglesa",
  "ingl[êe]s(?:\\s+instrumental|\\s+t[ée]cnico)?",
  "l[íi]ngua\\s+espanhola",
  "espanhol(?:\\s+instrumental)?",
  "l[íi]ngua\\s+francesa",
  "l[íi]ngua\\s+estrangeira(?:\\s*[-–—:/]\\s*\\S+(?:\\s+\\S+){0,3})?",
  "libras",
  "reda[çc][ãa]o(?:\\s+oficial|\\s+discursiva|\\s+t[ée]cnica)?",
  "correspond[êe]ncia\\s+oficial",
  "matem[áa]tica(?:\\s+financeira|\\s+b[áa]sica|\\s+aplicada|\\s+e\\s+estat[íi]stica)?",
  "racioc[íi]nio\\s+l[óo]gico(?:[-\\s]+matem[áa]tico|\\s+quantitativo|\\s+anal[íi]tico|\\s+cr[íi]tico)?",
  "l[óo]gica(?:\\s+matem[áa]tica|\\s+formal)?",
  "estat[íi]stica(?:\\s+aplicada|\\s+b[áa]sica|\\s+e\\s+probabilidade)?",
  "probabilidade\\s+e\\s+estat[íi]stica",
  "inform[áa]tica(?:\\s+b[áa]sica|\\s+aplicada)?",
  "microinform[áa]tica",
  "tecnologia(?:s)?\\s+da\\s+informa[çc][ãa]o(?:\\s+e\\s+comunica[çc][ãa]o)?",
  "seguran[çc]a\\s+da\\s+informa[çc][ãa]o",
  "banco(?:s)?\\s+de\\s+dados",
  "engenharia\\s+de\\s+(?:software|dados|requisitos)",
  "redes\\s+de\\s+computadores",
  "ci[êe]ncia\\s+de\\s+dados",
  "intelig[êe]ncia\\s+artificial",
  "governan[çc]a\\s+de\\s+ti",
  "desenvolvimento\\s+de\\s+(?:sistemas|software)",
  "arquitetura\\s+de\\s+(?:computadores|sistemas|software|dados)",
  "sistemas\\s+operacionais",
  "computa[çc][ãa]o\\s+em\\s+nuvem",
  "direito\\s+(?:constitucional|administrativo|penal|processual\\s+penal|civil|processual\\s+civil|tribut[áa]rio|financeiro|do\\s+trabalho|processual\\s+do\\s+trabalho|previdenci[áa]rio|eleitoral|ambiental|empresarial|comercial|internacional(?:\\s+p[úu]blico|\\s+privado)?|militar|penal\\s+militar|processual\\s+penal\\s+militar|digital|urban[íi]stico|econ[ôo]mico|sanit[áa]rio|agr[áa]rio|notarial(?:\\s+e\\s+registral)?|registral|do\\s+consumidor|consumidor|da\\s+crian[çc]a\\s+e\\s+do\\s+adolescente|da\\s+seguridade\\s+social|mar[íi]timo|aeron[áa]utico|miner[áa]rio|p[úu]blico|privado)",
  "direitos\\s+humanos(?:\\s+e\\s+cidadania)?",
  "direitos\\s+das\\s+pessoas\\s+com\\s+defici[êe]ncia",
  "acessibilidade",
  "legisla[çc][ãa]o(?:\\s+[a-záàâãéêíóôõúç0-9ºª°/\\-]+){0,8}",
  "normas\\s+(?:institucionais|espec[íi]ficas|aplic[áa]veis)(?:\\s+\\S+){0,5}",
  "[ée]tica(?:\\s+no\\s+servi[çc]o\\s+p[úu]blico|\\s+na\\s+administra[çc][ãa]o\\s+p[úu]blica|\\s+profissional|\\s+e\\s+cidadania|\\s+e\\s+conduta|\\s+e\\s+integridade|\\s+p[úu]blica)?",
  "integridade(?:\\s+p[úu]blica|\\s+e\\s+compliance)?",
  "governan[çc]a(?:\\s+p[úu]blica|\\s+corporativa)?",
  "atualidades(?:\\s+[a-záàâãéêíóôõúç0-9/\\-]+){0,6}",
  "conhecimentos\\s+gerais(?:\\s+e\\s+atualidades)?",
  "realidade\\s+(?:brasileira|hist[óo]rica|geogr[áa]fica|social|pol[íi]tica|econ[ôo]mica|cultural|[a-záàâãéêíóôõúç]+)(?:\\s+[a-záàâãéêíóôõúç]+){0,6}",
  "hist[óo]ria(?:\\s+do\\s+brasil|\\s+geral|\\s+e\\s+geografia)?(?:\\s+(?:de|da|do)\\s+[a-záàâãéêíóôõúç]+(?:\\s+[a-záàâãéêíóôõúç]+){0,3})?",
  "geografia(?:\\s+do\\s+brasil|\\s+geral)?(?:\\s+(?:de|da|do)\\s+[a-záàâãéêíóôõúç]+(?:\\s+[a-záàâãéêíóôõúç]+){0,3})?",
  "geopol[íi]tica(?:\\s+brasileira)?",
  "contabilidade(?:\\s+geral|\\s+p[úu]blica|\\s+avan[çc]ada|\\s+de\\s+custos|\\s+aplicada|\\s+societ[áa]ria|\\s+banc[áa]ria|\\s+tribut[áa]ria|\\s+comercial)?",
  "auditoria(?:\\s+governamental|\\s+fiscal|\\s+cont[áa]bil|\\s+interna|\\s+independente|\\s+p[úu]blica|\\s+de\\s+ti)?",
  "controladoria",
  "economia(?:\\s+brasileira|\\s+e\\s+finan[çc]as|\\s+do\\s+setor\\s+p[úu]blico|\\s+pol[íi]tica|\\s+internacional)?",
  "macroeconomia",
  "microeconomia",
  "finan[çc]as(?:\\s+p[úu]blicas|\\s+corporativas)?",
  "administra[çc][ãa]o(?:\\s+p[úu]blica|\\s+geral|\\s+geral\\s+e\\s+p[úu]blica|\\s+financeira\\s+e\\s+or[çc]ament[áa]ria(?:\\s*[-–—(]\\s*afo\\)?)?|\\s+de\\s+recursos\\s+materiais(?:\\s+e\\s+patrimoniais)?|\\s+de\\s+materiais|\\s+de\\s+pessoas|\\s+de\\s+recursos\\s+humanos|\\s+estrat[ée]gica)?",
  "afo(?:\\s*[-–—]\\s*administra[çc][ãa]o\\s+financeira\\s+e\\s+or[çc]ament[áa]ria)?",
  "or[çc]amento\\s+p[úu]blico",
  "gest[ãa]o\\s+(?:de\\s+pessoas|p[úu]blica|de\\s+projetos|de\\s+processos|da\\s+qualidade|de\\s+materiais|documental|patrimonial|estrat[ée]gica|escolar|ambiental|hospitalar|de\\s+riscos|de\\s+contratos)",
  "arquivologia",
  "biblioteconomia",
  "atendimento(?:\\s+ao\\s+p[úu]blico|\\s+banc[áa]rio)?",
  "comunica[çc][ãa]o(?:\\s+social|\\s+empresarial|\\s+organizacional|\\s+p[úu]blica)?",
  "jornalismo",
  "rela[çc][õo]es\\s+(?:p[úu]blicas|internacionais|humanas)",
  "pol[íi]ticas\\s+p[úu]blicas",
  "ci[êe]ncia\\s+pol[íi]tica",
  "sociologia(?:\\s+geral|\\s+jur[íi]dica)?",
  "filosofia",
  "antropologia",
  "f[íi]sica(?:\\s+aplicada|\\s+geral)?",
  "qu[íi]mica(?:\\s+geral|\\s+org[âa]nica|\\s+inorg[âa]nica|\\s+anal[íi]tica)?",
  "biologia(?:\\s+geral)?",
  "criminologia",
  "medicina\\s+legal",
  "criminal[íi]stica",
  "bal[íi]stica\\s+forense",
  "papiloscopia",
  "regimento\\s+interno(?:\\s+[a-záàâãéêíóôõúç0-9ºª°/\\-]+){0,7}",
  "estatuto\\s+(?:dos?\\s+servidores|dos?\\s+funcion[áa]rios|da\\s+crian[çc]a|do\\s+idoso|da\\s+pessoa\\s+com\\s+defici[êe]ncia|da\\s+igualdade\\s+racial|da\\s+cidade|da\\s+oab|da\\s+guarda)(?:\\s+[a-záàâãéêíóôõúç0-9ºª°/\\-]+){0,5}",
  "lei\\s+org[âa]nica(?:\\s+(?:do|da|de)\\s+[a-záàâãéêíóôõúç]+(?:\\s+[a-záàâãéêíóôõúç]+){0,4})?",
  "sa[úu]de\\s+(?:p[úu]blica|coletiva|do\\s+trabalhador|mental|da\\s+fam[íi]lia|da\\s+mulher|da\\s+crian[çc]a)",
  "epidemiologia",
  "vigil[âa]ncia\\s+(?:sanit[áa]ria|epidemiol[óo]gica|em\\s+sa[úu]de)",
  "sistema\\s+[úu]nico\\s+de\\s+sa[úu]de(?:\\s*[-–—(]\\s*sus\\)?)?",
  "sus(?:\\s*[-–—]\\s*sistema\\s+[úu]nico\\s+de\\s+sa[úu]de)?",
  "enfermagem(?:\\s+[a-záàâãéêíóôõúç]+){0,3}",
  "cl[íi]nica\\s+m[ée]dica",
  "odontologia(?:\\s+[a-záàâãéêíóôõúç]+){0,3}",
  "farm[áa]cia|farmacologia",
  "nutri[çc][ãa]o",
  "fisioterapia",
  "fonoaudiologia",
  "terapia\\s+ocupacional",
  "biomedicina",
  "medicina(?:\\s+do\\s+trabalho|\\s+preventiva)?",
  "educa[çc][ãa]o\\s+f[íi]sica",
  "psicologia(?:\\s+organizacional|\\s+cl[íi]nica|\\s+jur[íi]dica|\\s+escolar|\\s+social)?",
  "servi[çc]o\\s+social",
  "pedagogia",
  "did[áa]tica",
  "conhecimentos\\s+(?:pedag[óo]gicos|banc[áa]rios|espec[íi]ficos(?:\\s+do\\s+cargo)?|t[ée]cnicos|locais|regionais)",
  "vendas\\s+e\\s+negocia[çc][ãa]o",
  "atendimento,\\s*vendas\\s+e\\s+negocia[çc][ãa]o",
  "mercado\\s+financeiro(?:\\s+e\\s+de\\s+capitais)?",
  "sistema\\s+financeiro\\s+nacional",
  "tr[âa]nsito|legisla[çc][ãa]o\\s+de\\s+tr[âa]nsito|c[óo]digo\\s+de\\s+tr[âa]nsito\\s+brasileiro",
  "engenharia\\s+(?:civil|el[ée]trica|eletr[ôo]nica|mec[âa]nica|ambiental|florestal|de\\s+produ[çc][ãa]o|de\\s+seguran[çc]a(?:\\s+do\\s+trabalho)?|agron[ôo]mica|sanit[áa]ria|qu[íi]mica|cartogr[áa]fica|de\\s+transportes|de\\s+telecomunica[çc][õo]es)",
  "agronomia",
  "arquitetura\\s+e\\s+urbanismo",
  "geologia",
  "seguran[çc]a\\s+(?:do\\s+trabalho|p[úu]blica|org[âa]nica|institucional|patrimonial)",
  "direitos\\s+e\\s+garantias",
  "meio\\s+ambiente(?:\\s+e\\s+sustentabilidade)?",
  "sustentabilidade",
  "eixo\\s+tem[áa]tico\\s+(?:\\d+|[ivxlcdm]+)(?:\\s*[-–—:]\\s*.{3,80})?",
  "no[çc][õo]es\\s+(?:b[áa]sicas\\s+)?de\\s+[a-záàâãéêíóôõúç]+(?:\\s+[a-záàâãéêíóôõúç,/\\-]+){0,8}",
  "conhecimentos\\s+(?:b[áa]sicos\\s+)?(?:de|em|sobre)\\s+[a-záàâãéêíóôõúç]+(?:\\s+[a-záàâãéêíóôõúç,/\\-]+){0,8}",
  "fundamentos\\s+(?:de|da|do)\\s+[a-záàâãéêíóôõúç]+(?:\\s+[a-záàâãéêíóôõúç,/\\-]+){0,7}",
  "introdu[çc][ãa]o\\s+(?:a|à|ao)\\s+(?:administra[çc][ãa]o|economia|contabilidade|direito|inform[áa]tica|estat[íi]stica)",
].join("|");

const KNOWN_SUBJECT_REGEX = new RegExp(
  `^(?:${SINGLE_DISCIPLINE_PATTERN})(?:\\s*(?:,|/|\\be\\b)\\s*(?:${SINGLE_DISCIPLINE_PATTERN}|administrativo|constitucional|penal|civil|tribut[áa]rio|previdenci[áa]rio|eleitoral|ambiental|financeiro|or[çc]ament[áa]rio|p[úu]blica|geral|estat[íi]stica|matem[áa]tica|l[óo]gica|cidadania|compliance|integridade)){0,2}(?:\\s*\\([^)]{1,50}\\))?$`,
  "i"
);

// Topic-level words that disqualify a generic match from being treated as a standalone Matéria name
const TOPIC_DETAIL_DISQUALIFIERS =
  /\b(?:conceito(?:s)?\s+e\s+|requisitos|atributos|classifica[çc][ãa]o|esp[ée]cies|extin[çc][ãa]o|nulidades|revoga[çc][ãa]o|anula[çc][ãa]o|convalida[çc][ãa]o|compreens[ãa]o\s+e\s+interpreta[çc][ãa]o|leitura\s+e\s+interpreta[çc][ãa]o|emprego\s+d[aeo]s?|concord[âa]ncia\s+verbal|reg[êe]ncia\s+verbal|pontua[çc][ãa]o|acentua[çc][ãa]o\s+gr[áa]fica)\b/i;

// Dot-terminated abbreviations that genuinely precede a number (e.g. "art. 5º", "n. 8.112", "cap. 2")
const DOT_ABBR_BEFORE_NUMBER = new Set([
  "art", "arts", "n", "nº", "n°", "no", "inc", "al", "par",
  "p", "pp", "pág", "pag", "págs", "vol", "ed", "cap", "sec",
  "tít", "tit", "fl", "fls", "res", "port", "dec", "obs", "ex", "ref",
]);

// Words that precede a number inside running text when there is NO sentence punctuation before the number
const INLINE_NUMBER_BLOCKERS = new Set([
  "art", "arts", "artigo", "artigos", "n", "nº", "n°", "no", "n.º", "n.°",
  "inc", "inciso", "incisos", "al", "alínea", "alinea", "par", "parágrafo", "paragrafo",
  "§", "§§", "lei", "leis", "decreto", "decretos", "decreto-lei", "portaria", "portarias",
  "resolução", "resolucao", "resoluções", "instrução", "instrucao", "súmula", "sumula",
  "súmulas", "enunciado", "emenda", "ec", "lc", "mp", "in", "cf", "cp", "cc", "cpc", "cpp",
  "ctn", "clt", "ctb", "cdc", "eca", "lgpd", "lrf", "nbr", "iso", "iec", "abnt", "rfc",
  "windows", "linux", "office", "word", "excel", "powerpoint", "libreoffice", "android", "ios",
  "versão", "versao", "item", "itens", "subitem", "anexo", "capítulo", "capitulo",
  "título", "titulo", "seção", "secao", "livro", "parte", "bloco", "módulo", "modulo",
  "nível", "nivel", "grau", "graus", "ano", "anos", "dia", "dias", "mês", "meses", "século",
  "de", "da", "do", "das", "dos", "e", "ou", "a", "o", "as", "os", "um", "uma", "uns", "umas",
  "à", "às", "ao", "aos", "em", "no", "na", "nos", "nas", "com", "sem", "por", "para",
  "pelo", "pela", "pelos", "pelas", "até", "ate", "entre", "sobre", "sob", "após", "apos",
  "desde", "contra", "perante", "conforme", "segundo", "r$", "us$",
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

// Compound prefixes that genuinely retain a hyphen across line breaks
const HYPHENATED_PREFIXES = new Set([
  "lógico", "sócio", "ético", "político", "técnico", "jurídico", "econômico",
  "físico", "químico", "médico", "pós", "pré", "pró", "recém", "além", "aquém",
  "decreto", "custo", "matéria", "segunda", "terça", "quarta", "quinta", "sexta",
]);

// ONLY true prepositions, conjunctions, articles, and incomplete citation prefixes (NEVER nouns/adjectives!)
const DANGLING_END_WORDS = new Set([
  "de", "da", "do", "das", "dos", "e", "ou", "a", "o", "as", "os", "à", "às", "ao", "aos",
  "em", "no", "na", "nos", "nas", "com", "sem", "por", "para", "pelo", "pela", "pelos",
  "pelas", "que", "entre", "sobre", "sob", "ante", "após", "até", "contra", "desde",
  "perante", "segundo", "conforme", "mediante", "durante", "nº", "n°", "n.", "art.", "arts.",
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
    // Marker followed by tab (e.g. "1.\tCompreensão", "•\tItem", "a)\tItem") -> space
    .replace(/(^|\n)([ \t]*(?:[-•*▪▸►➢➤✓✔–—]|\d{1,2}(?:\.\d{1,2}){0,4}[.)\-–—]?|[a-zA-Z]\)|[IVXLCDM]{1,5}[.)\-–—]))\t+/g, "$1$2 ")
    // Table column tabs (e.g. "Língua Portuguesa\t1. Compreensão...") -> newline
    .replace(/\t+/g, "\n");
}

function cleanSpaces(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

function stripMarkdownHeading(line: string): { level: number; text: string } {
  const m = line.match(/^(#{1,6})\s+(.+?)\s*#*$/);
  if (m) {
    return { level: m[1].length, text: cleanSpaces(m[2]) };
  }
  const bold = line.match(/^(?:\*\*|__)(.+?)(?:\*\*|__)$/);
  if (bold) {
    return { level: 0, text: cleanSpaces(bold[1]) };
  }
  return { level: 0, text: line };
}

function isAllCapsText(str: string): boolean {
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
  if (PDF_NOISE_PATTERNS.some((re) => re.test(trimmed))) return true;
  if (PREAMBLE_NOISE_PATTERNS.some((re) => re.test(trimmed))) return true;
  return false;
}

function isCargoHeaderOnly(trimmed: string): boolean {
  // e.g. "CARGO 1: ANALISTA JUDICIÁRIO - ÁREA ADMINISTRATIVA" (with no syllabus after it)
  if (!/^(?:CARGO|EMPREGO|FUN[ÇC][ÃA]O|ESPECIALIDADE)\s*(?:\d+|[IVXLCDM]+)?\s*[:–—-]\s*/i.test(trimmed)) {
    return false;
  }
  const afterFirstColon = trimmed.replace(/^(?:CARGO|EMPREGO|FUN[ÇC][ÃA]O|ESPECIALIDADE)\s*(?:\d+|[IVXLCDM]+)?\s*[:–—-]\s*/i, "");
  // If it doesn't contain a numbered topic list "1 " or multiple semicolons, it's just a Cargo title header
  return !/:\s*0?1(?:[.)\-–—]|\s)/.test(afterFirstColon) && (afterFirstColon.match(/;/g)?.length ?? 0) < 2 && afterFirstColon.length < 120;
}

function startsWithTopicOne(str: string): boolean {
  return /^0?1(?:\.0?1){0,2}(?:\s*[.)\-–—]+|\s+[A-ZÁÀÂÃÉÊÍÓÔÕÚÇa-záàâãéêíóôõúç("“'\[])/.test(str.trim());
}

function isAreaHeader(line: string): boolean {
  const { level, text } = stripMarkdownHeading(line);
  if (level === 1 && text.length <= 95) return true;

  const cleaned = cleanSpaces(text).replace(/[:–—-]+$/, "").trim();
  if (!cleaned || cleaned.length > 125) return false;
  if (/[;.]$/.test(text) && text.length > 85) return false;

  // If it has a colon followed by numbered syllabus content, preSplitStructuralBoundaries handles splitting it first
  if (/:\s*(?:0?1[\s.)-]|a\)|[-•*])/.test(text)) return false;

  return AREA_PATTERNS.some((re) => re.test(cleaned));
}

function normalizeAreaName(line: string): string {
  const { text } = stripMarkdownHeading(line);
  return cleanSpaces(text)
    .replace(/^(?:[ÁA]REA(?:\s+DE\s+CONHECIMENTO)?)\s*[:–—-]\s*/i, "")
    .replace(/[:–—-]+$/, "")
    .trim();
}

function stripLeadingOrderPrefix(str: string): {
  prefix: string | null;
  rest: string;
  numParts: number[] | null;
  isRoman: boolean;
} {
  // Check numbered prefix: "4. NOÇÕES DE DIREITO", "14.2.1.1 LÍNGUA PORTUGUESA", "01 - DIREITO"
  const numMatch = str.match(/^(\d{1,2}(?:\.\d{1,2}){0,4})\s*(?:[.)\-–—]+\s*|\s+)(.+)$/);
  if (numMatch && !/^\d+\.\d{3}\b/.test(str)) {
    const parts = numMatch[1].split(".").map(Number);
    if (parts.every((n) => n >= 1 && n <= 99)) {
      return { prefix: numMatch[1], rest: numMatch[2].trim(), numParts: parts, isRoman: false };
    }
  }
  // Check Roman numeral prefix: "I - LÍNGUA PORTUGUESA", "II. DIREITO"
  const romanMatch = str.match(/^([IVXLCDM]{1,5})\s*[.)\-–—]+\s+(.+)$/);
  if (
    romanMatch &&
    /^(?:M{0,3})(?:CM|CD|D?C{0,3})(?:XC|XL|L?X{0,3})(?:IX|IV|V?I{0,3})$/.test(romanMatch[1])
  ) {
    return { prefix: romanMatch[1], rest: romanMatch[2].trim(), numParts: null, isRoman: true };
  }
  return { prefix: null, rest: str, numParts: null, isRoman: false };
}

function matchesKnownSubject(candidate: string): boolean {
  const cleaned = cleanSpaces(candidate)
    .replace(/^(?:DISCIPLINA|MAT[ÉE]RIA|COMPONENTE\s+CURRICULAR)\s*(?:\d+|[IVXLCDM]+)?\s*[:–—-]\s*/i, "")
    .replace(/[:–—.-]+$/, "")
    .trim();

  if (!cleaned || cleaned.length > 105 || cleaned.includes(";")) return false;
  if (TOPIC_DETAIL_DISQUALIFIERS.test(cleaned)) return false;

  const { rest } = stripLeadingOrderPrefix(cleaned);
  const words = rest.split(/\s+/).filter(Boolean);
  if (words.length > 14) return false;

  return KNOWN_SUBJECT_REGEX.test(cleaned) || (rest !== cleaned && KNOWN_SUBJECT_REGEX.test(rest));
}

interface InlineSubjectSplit {
  materiaName: string;
  content: string;
  numDepth: number | null;
}

/**
 * Checks if a line has the pattern `MATÉRIA: conteúdo...` or `MATÉRIA – conteúdo...`
 * Supports multiple colons (e.g. "DISCIPLINA 1: LÍNGUA PORTUGUESA: 1 ...", "2 ESTADO DE DIREITO: CIDADANIA: 2.1 ..."),
 * multi-level section prefixes ("14.2.1.1 LÍNGUA PORTUGUESA: 1 ..."), and dash separators.
 */
function tryExtractInlineSubject(line: string): InlineSubjectSplit | null {
  const { text } = stripMarkdownHeading(line);

  // Explicit "DISCIPLINA: Português" with NO syllabus after it -> standalone subject, not inline
  if (/^(?:DISCIPLINA|MAT[ÉE]RIA)\s*(?:\d+|[IVXLCDM]+)?\s*[:–—-]\s*[^:;]{2,70}$/i.test(text)) {
    const afterLabel = text.replace(/^(?:DISCIPLINA|MAT[ÉE]RIA)\s*(?:\d+|[IVXLCDM]+)?\s*[:–—-]\s*/i, "").trim();
    if (!startsWithTopicOne(afterLabel) && !afterLabel.includes(":")) {
      return null;
    }
  }

  // Collect candidate separator positions: all colons up to index 115, plus top-level " - " / " – " / " — " up to index 85
  const candidates: { sepStart: number; sepEnd: number; isColon: boolean }[] = [];
  let parenDepth = 0;

  for (let i = 0; i < Math.min(text.length, 115); i++) {
    const ch = text[i];
    if (ch === "(" || ch === "[") parenDepth++;
    else if (ch === ")" || ch === "]") parenDepth = Math.max(0, parenDepth - 1);
    else if (parenDepth === 0) {
      if (ch === ":" && i >= 2) {
        candidates.push({ sepStart: i, sepEnd: i + 1, isColon: true });
      } else if (
        i >= 3 &&
        i <= 85 &&
        (ch === "-" || ch === "–" || ch === "—") &&
        /\s/.test(text[i - 1]) &&
        /\s/.test(text[i + 1] || "")
      ) {
        candidates.push({ sepStart: i - 1, sepEnd: i + 2, isColon: false });
      }
    }
  }

  // Prefer colon matches first (trying rightmost valid subject colon when subject itself contains a colon, or leftmost valid)
  const colonCandidates = candidates.filter((c) => c.isColon);
  const dashCandidates = candidates.filter((c) => !c.isColon);

  for (const group of [colonCandidates, dashCandidates]) {
    // Evaluate in reverse order for multi-colon subject titles like "DISCIPLINA 1: LÍNGUA PORTUGUESA: 1 ..."
    // or "2 DESAFIOS DO ESTADO DE DIREITO: DEMOCRACIA E CIDADANIA: 2.1 ..."
    const ordered = group.length > 1 ? [...group].reverse() : group;

    for (const cand of ordered) {
      const rawPrefix = text.slice(0, cand.sepStart).trim();
      const rest = text.slice(cand.sepEnd).trim();
      if (!rawPrefix || !rest || rest.length < 4) continue;

      // Strip optional "DISCIPLINA 1:" / "MATÉRIA:" wrapper from rawPrefix before testing
      const prefix = rawPrefix
        .replace(/^(?:DISCIPLINA|MAT[ÉE]RIA)\s*(?:\d+|[IVXLCDM]+)?\s*[:–—-]\s*/i, "")
        .trim();

      if (!prefix || NON_SUBJECT_PREFIXES.test(prefix)) continue;
      if (/^[-•*▪▸►➢➤✓✔]/.test(prefix)) continue;
      if (/^(?:[a-z]\)|\([a-z]\))/i.test(prefix)) continue;
      if (isAreaHeader(prefix)) continue;
      if (/^(?:CARGO|EMPREGO|FUN[ÇC][ÃA]O)\b/i.test(prefix)) continue;

      const { numParts, isRoman, rest: unprefixed } = stripLeadingOrderPrefix(prefix);
      const words = unprefixed.split(/\s+/).filter(Boolean);
      if (words.length === 0 || words.length > 13) continue;
      // Prefix should not contain sentence-ending punctuation or semicolons
      if (/[;?!]/.test(unprefixed)) continue;

      const restStartsOne = startsWithTopicOne(rest);
      const expectedSubPrefix = numParts ? `${numParts.join(".")}.1` : null;
      const restStartsExpectedSub = expectedSubPrefix
        ? new RegExp(`^${expectedSubPrefix.replace(/\./g, "\\.")}(?:\\b|[.)\\-–—])`).test(rest)
        : false;
      const restHasSyllabusBody =
        (rest.match(/;/g)?.length ?? 0) >= 2 ||
        (rest.length >= 65 && (rest.match(/\.\s+[A-ZÁÀÂÃÉÊÍÓÔÕÚÇ0-9]/g)?.length ?? 0) >= 1);

      const prefixAllCaps = isAllCapsText(unprefixed);
      const prefixKnown = matchesKnownSubject(prefix);

      if (cand.isColon) {
        // Numbered prefix before colon: e.g. "1. LÍNGUA PORTUGUESA: 1.1 ...", "14.2.1.1 LÍNGUA PORTUGUESA: 1 ..."
        // Must NOT match ordinary subtopics like "3.2 Extinção do ato: cassação, caducidade..."
        if (numParts && numParts.length >= 1) {
          if (
            (prefixAllCaps || prefixKnown) &&
            (restStartsOne || restStartsExpectedSub || (prefixKnown && (restHasSyllabusBody || rest.length >= 25)))
          ) {
            return { materiaName: cleanSpaces(prefix), content: rest, numDepth: numParts.length };
          }
          continue;
        }

        // Roman numeral or unnumbered prefix before colon
        if (prefixAllCaps && (restStartsOne || restHasSyllabusBody || prefixKnown || rest.length >= 20)) {
          return { materiaName: cleanSpaces(prefix), content: rest, numDepth: isRoman ? 0 : null };
        }

        if (prefixKnown && (restStartsOne || restHasSyllabusBody || rest.length >= 15)) {
          return { materiaName: cleanSpaces(prefix), content: rest, numDepth: isRoman ? 0 : null };
        }

        if (
          words.length <= 8 &&
          /^[A-ZÁÀÂÃÉÊÍÓÔÕÚÇ]/.test(unprefixed) &&
          !/\./.test(unprefixed) &&
          restStartsOne
        ) {
          return { materiaName: cleanSpaces(prefix), content: rest, numDepth: isRoman ? 0 : null };
        }
      } else {
        // Dash separator ("LÍNGUA PORTUGUESA – 1. Compreensão..." or "LÍNGUA PORTUGUESA – Leitura e interpretação... Pontuação.")
        if (numParts && !(prefixAllCaps && (restStartsOne || restStartsExpectedSub))) continue;

        if ((prefixAllCaps || prefixKnown) && (restStartsOne || (restHasSyllabusBody && rest.length >= 55))) {
          return { materiaName: cleanSpaces(prefix), content: rest, numDepth: numParts ? numParts.length : null };
        }
      }
    }
  }

  return null;
}

interface ParserContextState {
  insideMateria: boolean;
  materiaNumDepth: number | null;
}

/**
 * Checks whether a standalone line is a Matéria (Subject) header using surrounding line context.
 */
function isStandaloneSubjectHeader(
  lines: RawLine[],
  index: number,
  state: ParserContextState
): { isSubject: boolean; numDepth: number | null } {
  const NO = { isSubject: false, numDepth: null };
  const current = lines[index];
  const { level, text } = stripMarkdownHeading(current.text);
  const cleaned = cleanSpaces(text);

  if (!cleaned || cleaned.length < 2 || cleaned.length > 110) return NO;
  if (isAreaHeader(cleaned) || isCargoHeaderOnly(cleaned)) return NO;

  // Markdown ## or ### heading
  if (level >= 2 && level <= 3) return { isSubject: true, numDepth: null };

  // Explicit prefix "DISCIPLINA: ..." or "MATÉRIA: ..."
  if (/^(?:DISCIPLINA|MAT[ÉE]RIA|COMPONENTE\s+CURRICULAR)\s*(?:\d+|[IVXLCDM]+)?\s*[:–—-]\s*.+/i.test(cleaned)) {
    return { isSubject: true, numDepth: null };
  }

  // Never a subject if it starts with bullets, lowercase letter, or legal divisions
  if (/^[-•*▪▸►➢➤✓✔–—]/.test(cleaned)) return NO;
  if (/^[a-z]\)/.test(cleaned) || /^\([a-z]\)/i.test(cleaned)) return NO;
  if (NON_SUBJECT_PREFIXES.test(cleaned)) return NO;
  if (/[;,]$/.test(cleaned)) return NO;

  const next = lines[index + 1];
  const nextText = next ? stripMarkdownHeading(next.text).text.trim() : "";
  const prev = index > 0 ? lines[index - 1] : null;
  const prevText = prev ? stripMarkdownHeading(prev.text).text.trim() : "";

  const nextIsAreaOrEnd = !next || isAreaHeader(nextText);
  if (nextIsAreaOrEnd) return NO;

  const nextStartsOne = startsWithTopicOne(nextText);
  const nextIsBullet = /^[-•*▪▸►➢➤✓✔–—]\s+/.test(nextText);
  const nextIsProse =
    nextText.length >= 75 ||
    (nextText.match(/;/g)?.length ?? 0) >= 2 ||
    (nextText.match(/\.\s+[A-ZÁÀÂÃÉÊÍÓÔÕÚÇ]/g)?.length ?? 0) >= 1;
  const prevWasAreaOrStart = !prev || isAreaHeader(prevText) || !state.insideMateria;

  const { numParts, isRoman, rest: unprefixed } = stripLeadingOrderPrefix(cleaned);
  const isAllCaps = isAllCapsText(unprefixed);
  const isKnown = matchesKnownSubject(cleaned);
  const endsWithPeriod = /\.$/.test(cleaned);
  const endsWithColon = /:$/.test(cleaned);
  const words = unprefixed.replace(/:$/, "").split(/\s+/).filter(Boolean);

  if (words.length > 14) return NO;

  // Case A: Numbered line (e.g. "1. LÍNGUA PORTUGUESA", "2. Raciocínio Lógico", "14.2.1.1 LÍNGUA PORTUGUESA")
  if (numParts && numParts.length >= 1) {
    const depth = numParts.length;
    const subPrefix = `${numParts.join(".")}.`;
    const nextStartsChildSub =
      nextText.startsWith(`${subPrefix}1`) || nextText.startsWith(`${subPrefix}01`);

    // Check if next line is a sibling at the same depth (e.g. "1. ..." followed directly by "2. ...")
    const nextNum = stripLeadingOrderPrefix(nextText).numParts;
    const nextIsImmediateSibling =
      nextNum !== null &&
      nextNum.length === depth &&
      nextNum[depth - 1] === numParts[depth - 1] + 1 &&
      nextNum.slice(0, depth - 1).every((v, idx) => v === numParts[idx]);

    if (nextIsImmediateSibling) return NO;

    // 1. Numbering resets to "1." on the very next line (e.g. "2. DIREITO PENAL" -> "1. Aplicação da lei")
    if (nextStartsOne && !(depth === 1 && numParts[0] === 1 && nextNum?.length === 2)) {
      if (isAllCaps || isKnown || (!endsWithPeriod && words.length <= 9)) {
        return { isSubject: true, numDepth: depth };
      }
    }

    // 2. Next line is child sub-numbering (e.g. "1. Língua Portuguesa" -> "1.1 Compreensão..." or "14.2.1.1 ..." -> "14.2.1.1.1 ...")
    if (nextStartsChildSub) {
      const atSubjectLevel = !state.insideMateria || state.materiaNumDepth === depth;
      if (atSubjectLevel) {
        // Check if there are deeper grandchildren (e.g. 1.1.1) within the next few lines
        const grandchildPrefix = `${numParts.join(".")}.1.1`;
        let hasGrandchildren = false;
        for (let k = index + 1; k < Math.min(lines.length, index + 8); k++) {
          const kt = lines[k].text;
          if (kt.startsWith(grandchildPrefix) || /^(?:t[íi]tulo|cap[íi]tulo|[a-z]\))/i.test(kt)) {
            hasGrandchildren = true;
            break;
          }
        }

        if (isKnown || isAllCaps || hasGrandchildren) {
          return { isSubject: true, numDepth: depth };
        }
      }
    }

    // 3. Numbered subject followed by unnumbered syllabus lines / bullets / prose (e.g. "1. Língua Portuguesa\nLeitura e interpretação...")
    const nextHasNoNumber = nextNum === null;
    if (
      nextHasNoNumber &&
      (!state.insideMateria || state.materiaNumDepth === depth) &&
      (isKnown || (isAllCaps && !endsWithPeriod && words.length <= 10))
    ) {
      return { isSubject: true, numDepth: depth };
    }

    return NO;
  }

  // Case B: Roman numeral line (e.g. "I - LÍNGUA PORTUGUESA", "II - Raciocínio Lógico")
  if (isRoman) {
    if (
      (isAllCaps || isKnown || nextStartsOne) &&
      (!state.insideMateria || state.materiaNumDepth === 0 || nextStartsOne || nextIsBullet || nextIsProse)
    ) {
      return { isSubject: true, numDepth: 0 };
    }
    return NO;
  }

  // Case C: Unnumbered standalone line
  if (endsWithPeriod && !isKnown && !(isAllCaps && nextStartsOne)) {
    return NO;
  }

  // 1. Any short heading (<= 11 words, no semicolon) immediately followed by "1." / "01." / "1 -"
  if (nextStartsOne && !endsWithPeriod && words.length <= 11 && !cleaned.includes(";")) {
    return { isSubject: true, numDepth: null };
  }

  // 2. Known Brazilian subject on its own line!
  if (isKnown && !endsWithPeriod) {
    if (
      prevWasAreaOrStart ||
      current.blankBefore ||
      nextStartsOne ||
      nextIsProse ||
      nextIsBullet ||
      isAllCaps ||
      endsWithColon ||
      /[.;]$/.test(prevText)
    ) {
      return { isSubject: true, numDepth: null };
    }
  }

  // 3. ALL CAPS standalone line (e.g. "LEGISLAÇÃO PORTUÁRIA", "GOVERNANÇA CORPORATIVA")
  if (isAllCaps && words.length <= 12 && !endsWithPeriod) {
    const nextIsAlsoShortCaps =
      !next.blankBefore &&
      isAllCapsText(nextText) &&
      nextText.length < 85 &&
      !isAreaHeader(nextText) &&
      !nextStartsOne &&
      !tryExtractInlineSubject(nextText);

    // If an entire list of topics is in ALL CAPS, don't mistake every line for a subject
    if (nextIsAlsoShortCaps && !isKnown && !endsWithColon) {
      return NO;
    }

    if (
      prevWasAreaOrStart ||
      current.blankBefore ||
      nextStartsOne ||
      nextIsProse ||
      nextIsBullet ||
      endsWithColon ||
      /[.;]$/.test(prevText)
    ) {
      return { isSubject: true, numDepth: null };
    }
  }

  // 4. Short Title-Case heading ending with ":" or followed by prose/bullets at a section boundary
  if (
    !endsWithPeriod &&
    words.length <= 9 &&
    /^[A-ZÁÀÂÃÉÊÍÓÔÕÚÇ]/.test(cleaned) &&
    !cleaned.includes(";")
  ) {
    if (endsWithColon && (prevWasAreaOrStart || current.blankBefore || /[.;]$/.test(prevText))) {
      return { isSubject: true, numDepth: null };
    }
    if (
      (prevWasAreaOrStart || current.blankBefore || /[.;]$/.test(prevText)) &&
      nextIsProse &&
      !nextText.includes(":")
    ) {
      return { isSubject: true, numDepth: null };
    }
  }

  return NO;
}

function cleanSubjectName(name: string): string {
  const { text } = stripMarkdownHeading(name);
  return cleanSpaces(text)
    .replace(/^(?:DISCIPLINA|MAT[ÉE]RIA|COMPONENTE\s+CURRICULAR)\s*(?:\d+|[IVXLCDM]+)?\s*[:–—-]\s*/i, "")
    .replace(/:\s*$/, "")
    .trim();
}

// ============================================================================
// STAGE 1 & 2: PRE-SPLITTING INLINE HEADERS & SAFE PDF LINE REFLOW
// ============================================================================

/**
 * Splits lines where mobile PDF viewers or DOU two-column layouts merged:
 * 1) Area headers (`CONHECIMENTOS BÁSICOS`, `CONHECIMENTOS ESPECÍFICOS`, etc.) with following text
 * 2) Multiple `SUBJECT: 1 ...` blocks into the same paragraph (e.g. `... 5.2 Concordância. NOÇÕES DE INFORMÁTICA: 1 ...`)
 */
function preSplitStructuralBoundaries(normalizedText: string): string {
  const areaInlineRegex = new RegExp(
    `(?:^|(?<=[.;!?\\n]|\\s{2,}))\\s*(${AREA_ORDER_PREFIX}CONHECIMENTOS\\s+${AREA_CORE_TYPES}(?:\\s*\\([^)]{1,60}\\))?)\\s*(?:[:–—-]\\s*|(?=\\s+[A-ZÁÀÂÃÉÊÍÓÔÕÚÇ0-9]))`,
    "g"
  );

  // 1. Put inline UPPERCASE "CONHECIMENTOS BÁSICOS / ESPECÍFICOS / GERAIS" onto its own line
  let text = normalizedText.replace(areaInlineRegex, (fullMatch, areaHeader: string) => {
    // Only split inline if CONHECIMENTOS is uppercase (prevents splitting lowercase prose "conhecimentos gerais")
    if (!/CONHECIMENTOS/.test(areaHeader)) return fullMatch;
    return `\n${areaHeader.trim()}\n`;
  });

  // 2. Split mid-line inline subjects after sentence endings:
  // e.g. "... nominal. NOÇÕES DE INFORMÁTICA: 1 Conceito..." or "... CF/88. 14.2.1.2 DIREITO PENAL: 1 Aplicação..."
  const outLines: string[] = [];
  for (const rawLine of text.split("\n")) {
    if (rawLine.length < 45 || !rawLine.includes(":")) {
      outLines.push(rawLine);
      continue;
    }

    // Look for `[.;)]\s+` followed by an ALL-CAPS (or numbered ALL-CAPS) subject candidate + `:`
    const midSubjectRegex =
      /([.;)])\s+((?:(?:\d{1,2}(?:\.\d{1,2}){0,4}|[IVXLCDM]{1,5})\s*[.)\-–—]\s*)?[A-ZÁÀÂÃÉÊÍÓÔÕÚÇ][A-ZÁÀÂÃÉÊÍÓÔÕÚÇ0-9\s,/()\-–—çãõáéíóúâêôà]{2,80}):\s+(?=\S)/g;

    let lastCut = 0;
    let match: RegExpExecArray | null;

    while ((match = midSubjectRegex.exec(rawLine)) !== null) {
      const punctIdx = match.index;
      if (countUnclosedParens(rawLine.slice(0, punctIdx + 1)) > 0) continue;

      const candidateSubj = match[2].trim();
      const afterColonIdx = match.index + match[0].length;
      const previewRest = rawLine.slice(afterColonIdx, afterColonIdx + 140).trim();

      if (NON_SUBJECT_PREFIXES.test(candidateSubj)) continue;
      const { rest: unprefixed } = stripLeadingOrderPrefix(candidateSubj);
      const wordCount = unprefixed.split(/\s+/).filter(Boolean).length;
      if (wordCount > 11 || !isAllCapsText(unprefixed)) continue;

      // Accept mid-line subject split if it's a known subject OR its syllabus starts at item 1
      if (matchesKnownSubject(candidateSubj) || startsWithTopicOne(previewRest)) {
        const beforeChunk = rawLine.slice(lastCut, punctIdx + 1).trim();
        if (beforeChunk) outLines.push(beforeChunk);
        lastCut = punctIdx + 1;
      }
    }

    const remaining = rawLine.slice(lastCut).trim();
    if (remaining) outLines.push(remaining);
  }

  return outLines.join("\n");
}

function preprocessLines(rawText: string): RawLine[] {
  const normalized = preSplitStructuralBoundaries(normalizeUnicode(rawText));
  const rawSplit = normalized.split("\n");

  const lines: RawLine[] = [];
  let sawBlank = false;

  for (const raw of rawSplit) {
    const trimmed = raw.trim();
    if (!trimmed) {
      sawBlank = true;
      continue;
    }
    if (isNoiseLine(trimmed) || isCargoHeaderOnly(trimmed)) {
      sawBlank = true;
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

  // Pass 2: Safe PDF soft-wrap reflow while preserving all Area, Subject, and Topic boundaries
  const reflowed: RawLine[] = [];
  let simState: ParserContextState = { insideMateria: false, materiaNumDepth: null };

  for (let i = 0; i < lines.length; i++) {
    const curr = { ...lines[i] };

    if (isAreaHeader(curr.text)) {
      reflowed.push(curr);
      simState = { insideMateria: false, materiaNumDepth: null };
      continue;
    }

    const currInline = tryExtractInlineSubject(curr.text);
    if (currInline) {
      simState = { insideMateria: true, materiaNumDepth: currInline.numDepth };
    } else {
      const currStandalone = isStandaloneSubjectHeader(lines, i, simState);
      if (currStandalone.isSubject) {
        reflowed.push(curr);
        simState = { insideMateria: true, materiaNumDepth: currStandalone.numDepth };
        continue;
      }
      simState = { ...simState, insideMateria: true };
    }

    while (i + 1 < lines.length) {
      const next = lines[i + 1];
      if (next.blankBefore) break;
      if (isAreaHeader(next.text)) break;
      if (tryExtractInlineSubject(next.text)) break;
      if (startsWithStructuralMarker(next.text)) break;
      if (isStandaloneSubjectHeader(lines, i + 1, simState).isSubject) break;

      // 1. Hyphenated word break: "administra-\nção"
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

      const nextStartsLower = /^[a-záàâãéêíóôõúç]/.test(next.text);
      const currUnclosedParen = countUnclosedParens(curr.text) > 0;
      const currEndsDanglingNumber = /(?:^|[.;:!?\)\]]\s+)\d{1,2}(?:\.\d{1,2}){0,4}\.?$/.test(curr.text);
      const currEndsConnector =
        /[,\/\-–—]$/.test(curr.text) ||
        (() => {
          const lastWord = curr.text.split(/\s+/).pop()?.toLowerCase().replace(/^[(["“']+/, "") || "";
          return DANGLING_END_WORDS.has(lastWord);
        })();
      const currEndsSentence = /[.;!?]$/.test(curr.text);

      let shouldJoin = false;

      if (currEndsDanglingNumber) {
        shouldJoin = true;
      } else if (nextStartsLower) {
        if (!curr.text.endsWith(":") || next.indent <= curr.indent + 1) {
          shouldJoin = true;
        }
      } else if (currUnclosedParen) {
        shouldJoin = true;
      } else if (currEndsConnector) {
        shouldJoin = true;
      } else if (
        // Wrapped PDF paragraph line ending before a Capitalized proper noun (only when paragraph clearly uses punctuation/numbering)
        !currEndsSentence &&
        !curr.text.endsWith(":") &&
        !isAllCapsText(curr.text) &&
        curr.text.length >= 62 &&
        (/[.;]\s+/.test(curr.text) || currInline !== null) &&
        /[.;]$/.test(next.text)
      ) {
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
  if (/^\d{1,3}(?:\.\d{1,2}){0,4}(?:\s*[.)\-–—]+\s*|\s+)(?=[A-ZÁÀÂÃÉÊÍÓÔÕÚÇa-z0-9("“'\[])/.test(t)) {
    if (/^\d{1,3}\.\d{3}\b/.test(t)) return false;
    if (/^\d{1,3}[ºª°]/.test(t)) return false;
    return true;
  }
  if (/^(?:[a-z]\)|\([a-z]\))\s+/i.test(t)) return true;
  if (/^[IVXLCDM]{1,5}\s*[.)\-–—]+\s+/.test(t)) return true;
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
  strongBoundary: boolean;
  hasExplicitPunct: boolean;
}

function getPreviousWordBefore(text: string, pos: number): string {
  const before = text.slice(0, pos).trimEnd();
  const m = before.match(/([A-Za-zÁÀÂÃÉÊÍÓÔÕÚÇáàâãéêíóôõúç§$º°.\-]+)[.,;:!?\)\]/\-–—]*$/);
  if (!m) return "";
  return m[1].toLowerCase().replace(/\.+$/, "");
}

function isPlausibleSequenceStep(
  prev: number[] | null,
  curr: number[],
  strictUnpunctuated = false
): boolean {
  if (curr.length === 0) return false;
  // Single-level topic numbers can go up to 200; sub-levels up to 99; never years 1900-2100
  if (curr[0] < 1 || curr[0] > 200) return false;
  if (curr.slice(1).some((n) => n < 1 || n > 99)) return false;

  if (!prev) {
    if (curr[0] === 1) return true;
    if (!strictUnpunctuated && curr.length === 1 && curr[0] <= 50) return true;
    if (curr.length >= 2 && curr[curr.length - 1] <= 5) return true;
    return false;
  }

  const prevLen = prev.length;
  const currLen = curr.length;
  const maxJump = strictUnpunctuated ? 1 : 6;

  // Same depth: e.g. [4] -> [5], or [4, 1] -> [4, 2], or [14, 2, 1, 1] -> [14, 2, 1, 2]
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
      return diff >= 1 && diff <= maxJump;
    }
    // Jump to next parent's first child: [1, 2] -> [2, 1]
    if (currLen >= 2 && curr[currLen - 1] === 1) {
      for (let prefixIdx = currLen - 2; prefixIdx >= 0; prefixIdx--) {
        if (
          curr[prefixIdx] === prev[prefixIdx] + 1 &&
          curr.slice(0, prefixIdx).every((v, k) => v === prev[k]) &&
          curr.slice(prefixIdx + 1).every((v) => v === 1)
        ) {
          return true;
        }
      }
    }
    return false;
  }

  // Going deeper: [4] -> [4, 1] or [4, 1] -> [4, 1, 1]
  if (currLen > prevLen && currLen <= prevLen + 2) {
    for (let i = 0; i < prevLen; i++) {
      if (curr[i] !== prev[i]) return false;
    }
    return curr[currLen - 1] >= 1 && curr[currLen - 1] <= (strictUnpunctuated ? 2 : 5);
  }

  // Popping up to shallower depth: [4, 2] -> [5] or [4, 1, 2] -> [4, 2] or [5]
  if (currLen < prevLen) {
    for (let i = 0; i < currLen - 1; i++) {
      if (curr[i] !== prev[i]) return false;
    }
    const diff = curr[currLen - 1] - prev[currLen - 1];
    return diff >= 1 && diff <= maxJump;
  }

  return false;
}

/**
 * Splits a line/paragraph containing inline numbered items:
 * - Cebraspe: "1 Compreensão... 2 Reconhecimento... 4.1 Emprego..."
 * - Cesgranrio/IBFC/AOCP: "1 - Compreensão... 2 - Argumentação... 03 - Ortografia..."
 * - Lowercase numbered clauses: "1. números inteiros; 2. razão e proporção; 3. porcentagem."
 * - Unpunctuated inline lists: "1 Compreensão de textos 2 Tipologia textual 3 Ortografia"
 * While strictly protecting law numbers (Lei nº 14.133/2021, 8.112/1990), articles (art. 5º), and versions (Windows 10).
 */
function splitInlineNumberedParagraph(
  line: string,
  lastSeenParts: number[] | null
): { segments: string[]; lastParts: number[] | null } {
  const candidates: InlineMarker[] = [];

  // Match number tokens at start of string, after sentence punctuation (even with 0 spaces after letter+dot), or after whitespace
  const regex = /(?:^|(?<=[.;:!?\)\]]\s*)|(?<=[\s,\/]))(\d{1,3}(?:\.\d{1,3}){0,4})(?=\s*[.)\-–—]|\s+)/g;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(line)) !== null) {
    const numStr = match[1];
    const startIdx = match.index;
    const afterNumIdx = startIdx + numStr.length;
    const afterText = line.slice(afterNumIdx);

    // Reject thousands-separated numbers like "8.112", "14.133", "1.171" (dot followed by exact 3 digits)
    if (/\.\d{3}(?!\d)/.test(numStr)) continue;

    // Reject if immediately followed by /year (14.133/2021), ordinal (1º, 1.º, 1ª), %, comma, or digit
    if (/^(?:\/\d|\.\s*[ºª°]|[ºª°%,\d])/.test(afterText)) continue;

    // If startIdx > 0 and immediately preceded by a digit or slash (e.g. inside "8.112/1990" after "."), reject!
    if (startIdx > 0 && /[\d\/]/.test(line[startIdx - 1])) continue;

    // Consume full separator after number (e.g. ". ", " - ", ". - ", ") ", or " ")
    const sepMatch = afterText.match(/^((?:\s*[.)\-–—]+)+\s*|\s+)(.*)$/);
    if (!sepMatch) continue;
    const rawSep = sepMatch[1];
    const contentAfter = sepMatch[2];
    if (!contentAfter) continue;

    const hasExplicitPunct = /[.)\-–—]/.test(rawSep);
    const isDotted = numStr.includes(".");

    // Reject ranges and dates like "1 a 10", "5 e 6", "10 de maio"
    if (
      /^(?:a\s+\d|e\s+\d|ou\s+\d|ao\s+\d|até\s+\d|de\s+(?:janeiro|fevereiro|mar[çc]o|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro|\d{4}))/i.test(
        contentAfter
      )
    ) {
      continue;
    }

    let strongBoundary = true;

    if (startIdx > 0) {
      // Must not be inside unclosed parentheses/brackets
      if (countUnclosedParens(line.slice(0, startIdx)) > 0) continue;

      const beforeTrimmed = line.slice(0, startIdx).trimEnd();
      const lastCharBefore = beforeTrimmed[beforeTrimmed.length - 1] || "";
      strongBoundary = /[.;:!?\)\]]/.test(lastCharBefore);

      const prevWord = getPreviousWordBefore(line, startIdx);

      if (strongBoundary) {
        // Must not be preceded by a dot-terminated abbreviation (art. 5, n. 8, cap. 2)
        if (lastCharBefore === "." && DOT_ABBR_BEFORE_NUMBER.has(prevWord)) continue;

        // If single integer with NO explicit punctuation after it ("2 Compreensão"), require Uppercase start
        if (!isDotted && !hasExplicitPunct && !/^[A-ZÁÀÂÃÉÊÍÓÔÕÚÇ("“'\[]/.test(contentAfter)) {
          continue;
        }
        // With explicit punctuation ("2. razão", "2 - emprego") or dotted ("2.1 emprego"), allow letters/quotes/parens
        if (!/^[A-ZÁÀÂÃÉÊÍÓÔÕÚÇa-záàâãéêíóôõúç("“'\[]/.test(contentAfter)) {
          continue;
        }
      } else {
        // Weak boundary (no period/semicolon before the number, e.g. "1 Compreensão de textos 2 Tipologia textual")
        if (INLINE_NUMBER_BLOCKERS.has(prevWord)) continue;

        // Require Uppercase start (unless dotted like "4.1 " or explicit punct after comma ", 2. ")
        if (!isDotted && !(lastCharBefore === "," && hasExplicitPunct)) {
          if (!/^[A-ZÁÀÂÃÉÊÍÓÔÕÚÇ("“'\[]/.test(contentAfter)) continue;
        }
      }
    }

    const parts = numStr.split(".").map(Number);
    candidates.push({ index: startIdx, parts, strongBoundary, hasExplicitPunct });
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
      if (
        !currentPrev ||
        isPlausibleSequenceStep(currentPrev, cand.parts, false) ||
        cand.parts[0] === 1
      ) {
        accepted.push(cand);
        currentPrev = cand.parts;
      }
    } else if (isPlausibleSequenceStep(currentPrev, cand.parts, !cand.strongBoundary)) {
      accepted.push(cand);
      currentPrev = cand.parts;
    } else if (
      // Allow starting a fresh sequence at 1 mid-line if followed by 2 or 1.1
      !currentPrev &&
      cand.parts[0] === 1 &&
      i + 1 < candidates.length &&
      isPlausibleSequenceStep(cand.parts, candidates[i + 1].parts, !candidates[i + 1].strongBoundary)
    ) {
      accepted.push(cand);
      currentPrev = cand.parts;
    }
  }

  if (accepted.length <= 1) {
    if (accepted.length === 1 && accepted[0].index > 0) {
      const before = line.slice(0, accepted[0].index).trim();
      const after = line.slice(accepted[0].index).trim();
      return { segments: [before, after].filter(Boolean), lastParts: currentPrev };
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
 * Splits a colon-tail enumeration by commas `,`, respecting parentheses and protecting legal dates/modifiers
 * (e.g. "Lei nº 14.133, de 1º de abril de 2021, princípios, modalidades" -> keeps law date intact, splits list items!).
 */
function splitColonListByCommas(tail: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;

  for (let i = 0; i < tail.length; i++) {
    const ch = tail[i];
    if (ch === "(" || ch === "[") depth++;
    else if (ch === ")" || ch === "]") depth = Math.max(0, depth - 1);
    else if (ch === "," && depth === 0) {
      const afterComma = tail.slice(i + 1).trimStart();
      // Protect legal dates, qualifiers, and non-list appositives
      if (
        /^(?:de\s+\d|e\s+(?:suas\s+)?altera[çc][õo]es|alterad[ao]|atualizad[ao]|regulamentad[ao]|com\s+(?:as\s+)?altera[çc][õo]es|conforme\b|nos\s+termos\b|inclusive\b|exceto\b|bem\s+como\b|tais\s+como\b|especialmente\b|em\s+especial\b|que\s+(?:disp[õo]e|institui|regulamenta|trata|altera)\b|n[º°.]|art\.?|arts\.?|inciso\b|§)/i.test(
          afterComma
        )
      ) {
        continue;
      }

      const piece = tail.slice(start, i).trim();
      if (piece) parts.push(piece);
      start = i + 1;
    }
  }

  const last = tail.slice(start).trim();
  if (last) parts.push(last);
  return parts;
}

/**
 * Splits prose by sentences (`. `) while protecting abbreviations, law numbers, and parentheticals.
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
      const rest = text.slice(i + 1);
      const nextMatch = rest.match(/^\s+([A-ZÁÀÂÃÉÊÍÓÔÕÚÇ])/);
      if (!nextMatch) continue;

      const before = text.slice(start, i);
      const trimmedBefore = before.trim();
      const wordMatch = before.match(/([A-Za-zÁÀÂÃÉÊÍÓÔÕÚÇáàâãéêíóôõúç0-9ºª°]+)$/);
      if (wordMatch) {
        const prevToken = wordMatch[1].toLowerCase();
        const isLeadingItemNumber = /^\d{1,3}(?:\.\d{1,2})*$/.test(trimmedBefore);
        if (
          ABBREVIATIONS.has(prevToken) ||
          isLeadingItemNumber ||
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
    if (!m[1] && countUnclosedParens(text.slice(0, m.index)) > 0) continue;
    matches.push({ index: m.index, letter });
  }

  if (matches.length < 2) return null;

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
// STAGE 5: CLASSIFYING ITEMS AND BUILDING THE TREE (TOPICOS -> SUBTOPICOS)
// ============================================================================

type ItemKind = "numbered" | "legal" | "roman" | "letter" | "bullet" | "plain";

interface ParsedItem {
  kind: ItemKind;
  text: string;
  indent: number;
  numParts?: number[];
  legalRank?: number;
}

function classifyItem(rawText: string, indent: number): ParsedItem {
  const text = cleanSpaces(rawText);

  // 1. Numbered: "1 ...", "01. ...", "1 - ...", "4.1 ...", "14.2.1.1 ..."
  const numMatch = text.match(/^(\d{1,3}(?:\.\d{1,2}){0,4})(?:(?:\s*[.)\-–—]+)+\s*|\s+)(.+)$/);
  if (numMatch) {
    const parts = numMatch[1].split(".").map(Number);
    const rest = numMatch[2];
    const isLawOrOrdinal =
      /^(?:\/\d|[ºª°%])/.test(text.slice(numMatch[1].length)) ||
      /^\d{1,3}\.\d{3}\b/.test(text);
    if (
      !isLawOrOrdinal &&
      parts[0] >= 1 &&
      parts[0] <= 200 &&
      parts.slice(1).every((n) => n >= 1 && n <= 99) &&
      rest.trim().length > 0
    ) {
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
  const romanMatch = strippedBullet.match(/^([IVXLCDM]{1,5})\s*[.)\-–—]+\s+(.+)$/);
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

function findTopLevelColon(str: string): number {
  let depth = 0;
  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    if (ch === "(" || ch === "[") depth++;
    else if (ch === ")" || ch === "]") depth = Math.max(0, depth - 1);
    else if (ch === ":" && depth === 0) return i;
  }
  return -1;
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

function createSubSubtopico(titulo: string): SubSubtopico {
  return {
    id: uuidv4(),
    titulo: cleanSpaces(titulo),
    visto: false,
    data_estudo: null,
    revisoes_agendadas: [],
  };
}

/**
 * Enriches a leaf Topico (one without explicit 1.1 / a) / bullet subtopicos) by extracting
 * clean Subtopicos from:
 * 1) `Tópico: item 1; item 2; item 3` (colon + semicolons)
 * 2) `Tópico: item 1, item 2, item 3 e item 4` (colon + commas, protecting law dates)
 * 3) Multi-sentence or multi-semicolon numbered topics (FCC / Cebraspe / FGV style:
 *    `2. Direitos fundamentais. Direitos individuais. Direitos sociais. Nacionalidade.`)
 */
function enrichTopicoWithSubtopicos(
  topico: Topico,
  isNumberedTopico: boolean,
  options: Required<EditalParseOptions>
): void {
  if (topico.subtopicos.length > 0) return;

  const text = topico.titulo;

  // Case 1: Topic contains a top-level colon `Heading: details...`
  const colonIdx = findTopLevelColon(text);
  if (options.splitBySemicolon && colonIdx >= 3 && colonIdx <= 115) {
    const head = text.slice(0, colonIdx).trim();
    const tail = text.slice(colonIdx + 1).trim();

    if (
      tail.length >= 5 &&
      !/^(?:obs\.?|observa[çc][ãa]o|nota|ex\.?|exemplo)$/i.test(head) &&
      !/^(?:t[íi]tulo|cap[íi]tulo|se[çc][ãa]o|livro)\s+[ivxlcdm\d]+$/i.test(head)
    ) {
      // First split tail by sentences if numbered topic has multiple sentences after colon, then by `;` or `,`
      const subCandidates: string[] = [];

      if (tail.includes(";")) {
        const semiParts = splitBySemicolonRespectingParens(tail);
        for (const sp of semiParts) {
          const cleaned = capitalizeFirst(sp.replace(/[.;]+$/, "").trim());
          if (cleaned) subCandidates.push(cleaned);
        }
      } else {
        // Check if tail has multiple sentences AND/OR comma list
        const sentences = options.splitSentencesWhenUnnumbered
          ? splitBySentencesRespectingAbbr(tail)
          : [tail];

        if (sentences.length >= 2) {
          // Check if first sentence itself is a comma list
          const firstCommaParts = splitColonListByCommas(sentences[0]);
          if (firstCommaParts.length >= 2 && firstCommaParts.every((p) => p.length >= 2)) {
            for (const cp of firstCommaParts) {
              const cleaned = capitalizeFirst(cp.replace(/[.;]+$/, "").trim());
              if (cleaned) subCandidates.push(cleaned);
            }
          } else {
            subCandidates.push(capitalizeFirst(sentences[0].replace(/[.;]+$/, "").trim()));
          }
          for (let sIdx = 1; sIdx < sentences.length; sIdx++) {
            const cleaned = capitalizeFirst(sentences[sIdx].replace(/[.;]+$/, "").trim());
            if (cleaned) subCandidates.push(cleaned);
          }
        } else {
          const commaParts = splitColonListByCommas(tail);
          if (commaParts.length >= 2 && commaParts.every((p) => p.length >= 3 && p.length <= 150)) {
            for (const cp of commaParts) {
              const cleaned = capitalizeFirst(cp.replace(/[.;]+$/, "").trim());
              if (cleaned) subCandidates.push(cleaned);
            }
          }
        }
      }

      if (subCandidates.length >= 2) {
        topico.titulo = head;
        topico.subtopicos = subCandidates.map((s) => createSubtopico(s));
        return;
      }
    }
  }

  // Case 2: Numbered topic WITHOUT colon that contains multiple `;` clauses or multiple `. ` sentences
  // e.g. "2. Direitos e garantias fundamentais. Direitos individuais e coletivos. Direitos sociais."
  // or   "3. Razões e proporções; divisão proporcional; regra de três simples e composta; porcentagem."
  if (isNumberedTopico) {
    if (options.splitBySemicolon && text.includes(";")) {
      const semiParts = splitBySemicolonRespectingParens(text);
      if (semiParts.length >= 2 && semiParts[0].length <= 130) {
        topico.titulo = semiParts[0].replace(/[;]+$/, "").trim();
        topico.subtopicos = semiParts
          .slice(1)
          .map((p) => capitalizeFirst(p.replace(/[.;]+$/, "").trim()))
          .filter(Boolean)
          .map((s) => createSubtopico(s));
        return;
      }
    }

    if (options.splitSentencesWhenUnnumbered) {
      const sentences = splitBySentencesRespectingAbbr(text);
      if (sentences.length >= 2 && sentences[0].length <= 135) {
        topico.titulo = sentences[0];
        topico.subtopicos = sentences
          .slice(1)
          .map((s) => s.trim())
          .filter(Boolean)
          .map((s) => createSubtopico(s));
        return;
      }
    }
  }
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

  const legalItems = expandedItems.filter((it) => it.kind === "legal");
  const minLegalRank =
    legalItems.length > 0 ? Math.min(...legalItems.map((it) => it.legalRank ?? 2)) : 2;

  const baseIndent =
    expandedItems.length > 0 ? Math.min(...expandedItems.map((it) => it.indent)) : 0;

  // Step 3: Expand inline lettered lists, unnumbered semicolon lists, and unnumbered sentence paragraphs
  const finalStream: ParsedItem[] = [];
  for (const item of expandedItems) {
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

    // Unnumbered plain/bullet text with semicolons
    if (
      options.splitBySemicolon &&
      (item.kind === "plain" || item.kind === "bullet") &&
      item.text.includes(";")
    ) {
      const semiParts = splitBySemicolonRespectingParens(item.text);
      if (semiParts.length >= 2) {
        // In non-exact (detailed) mode, keep `Topic Heading: sub 1; sub 2; sub 3` together for Step 5 subtopic expansion
        const firstColon = findTopLevelColon(semiParts[0]);
        const restHaveOwnColons = semiParts.slice(1).some((p) => findTopLevelColon(p) > 2);
        if (
          !options.exactEditalMode &&
          !hasNumbered &&
          firstColon >= 3 &&
          firstColon <= 80 &&
          !restHaveOwnColons &&
          rawLines.length > 1
        ) {
          finalStream.push(item);
          continue;
        }

        for (const piece of semiParts) {
          finalStream.push({
            kind: item.kind,
            text: options.exactEditalMode ? piece.trim() : capitalizeFirst(piece),
            indent: item.indent,
          });
        }
        continue;
      }
    }

    // Unnumbered plain prose without semicolons -> split sentences into discrete Topics
    if (
      options.splitSentencesWhenUnnumbered &&
      !hasNumbered &&
      item.kind === "plain" &&
      !item.text.includes(";") &&
      item.text.length >= 45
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

  // Step 4: Assemble Topicos, Subtopicos & 3rd-level Subitens hierarchy
  const topicos: { node: Topico; isNumbered: boolean }[] = [];
  let currentTopico: Topico | null = null;
  let currentSubtopico: Subtopico | null = null;
  let currentTopicoIndent = baseIndent;
  let currentTopicoKind: ItemKind | null = null;

  for (const item of finalStream) {
    if (!item.text) continue;

    if (item.kind === "numbered" && item.numParts) {
      if (item.numParts.length <= minNumDepth) {
        currentTopico = createTopico(item.text);
        currentSubtopico = null;
        currentTopicoIndent = item.indent;
        currentTopicoKind = "numbered";
        topicos.push({ node: currentTopico, isNumbered: true });
      } else if (item.numParts.length === minNumDepth + 1 || !options.exactEditalMode || !currentSubtopico) {
        if (!currentTopico) {
          currentTopico = createTopico(item.text);
          currentSubtopico = null;
          currentTopicoIndent = item.indent;
          currentTopicoKind = "numbered";
          topicos.push({ node: currentTopico, isNumbered: true });
        } else if (
          options.exactEditalMode &&
          item.numParts.length >= minNumDepth + 2 &&
          currentSubtopico
        ) {
          if (!currentSubtopico.subitens) currentSubtopico.subitens = [];
          currentSubtopico.subitens.push(createSubSubtopico(item.text));
        } else {
          currentSubtopico = createSubtopico(item.text);
          currentTopico.subtopicos.push(currentSubtopico);
        }
      } else {
        // Exact edital mode with 3rd+ numbering level (e.g. 1.1.1 under 1.1) -> Subitem
        if (!currentSubtopico.subitens) currentSubtopico.subitens = [];
        currentSubtopico.subitens.push(createSubSubtopico(item.text));
      }
      continue;
    }

    if (item.kind === "legal") {
      if (hasNumbered && currentTopico) {
        if (options.exactEditalMode && currentSubtopico && (item.legalRank ?? 3) >= 3) {
          // e.g. Capítulo inside a 4.1 Subtópico when Título was already a Subtópico
          currentSubtopico = createSubtopico(item.text);
          currentTopico.subtopicos.push(currentSubtopico);
        } else {
          currentSubtopico = createSubtopico(item.text);
          currentTopico.subtopicos.push(currentSubtopico);
        }
      } else if ((item.legalRank ?? 2) <= minLegalRank) {
        currentTopico = createTopico(item.text);
        currentSubtopico = null;
        currentTopicoIndent = item.indent;
        currentTopicoKind = "legal";
        topicos.push({ node: currentTopico, isNumbered: false });
      } else if (currentTopico) {
        currentSubtopico = createSubtopico(item.text);
        currentTopico.subtopicos.push(currentSubtopico);
      } else {
        currentTopico = createTopico(item.text);
        currentSubtopico = null;
        currentTopicoIndent = item.indent;
        currentTopicoKind = "legal";
        topicos.push({ node: currentTopico, isNumbered: false });
      }
      continue;
    }

    if (item.kind === "letter") {
      if (options.exactEditalMode && currentSubtopico && currentTopicoKind === "numbered") {
        if (!currentSubtopico.subitens) currentSubtopico.subitens = [];
        currentSubtopico.subitens.push(createSubSubtopico(item.text));
      } else if (currentTopico && currentTopicoKind !== "letter") {
        currentSubtopico = createSubtopico(item.text);
        currentTopico.subtopicos.push(currentSubtopico);
      } else {
        currentTopico = createTopico(item.text);
        currentSubtopico = null;
        currentTopicoIndent = item.indent;
        currentTopicoKind = "letter";
        topicos.push({ node: currentTopico, isNumbered: false });
      }
      continue;
    }

    if (item.kind === "roman") {
      if (hasNumbered && currentTopico) {
        currentSubtopico = createSubtopico(item.text);
        currentTopico.subtopicos.push(currentSubtopico);
      } else {
        currentTopico = createTopico(item.text);
        currentSubtopico = null;
        currentTopicoIndent = item.indent;
        currentTopicoKind = "roman";
        topicos.push({ node: currentTopico, isNumbered: false });
      }
      continue;
    }

    if (item.kind === "bullet") {
      const isDeepSubitem =
        options.exactEditalMode &&
        currentSubtopico !== null &&
        item.indent >= currentTopicoIndent + 4;
      const isIndentedSub = currentTopico !== null && item.indent >= currentTopicoIndent + 2;
      const isBulletUnderStructured =
        currentTopico !== null &&
        (currentTopicoKind === "numbered" ||
          currentTopicoKind === "roman" ||
          currentTopicoKind === "legal" ||
          (currentTopicoKind === "plain" && currentTopico.titulo.endsWith(":")));

      if (isDeepSubitem) {
        if (!currentSubtopico!.subitens) currentSubtopico!.subitens = [];
        currentSubtopico!.subitens.push(createSubSubtopico(item.text));
      } else if (isIndentedSub || isBulletUnderStructured) {
        if (!options.exactEditalMode) {
          currentTopico!.titulo = currentTopico!.titulo.replace(/:\s*$/, "");
        }
        currentSubtopico = createSubtopico(item.text);
        currentTopico!.subtopicos.push(currentSubtopico);
      } else {
        currentTopico = createTopico(item.text);
        currentSubtopico = null;
        currentTopicoIndent = item.indent;
        currentTopicoKind = "bullet";
        topicos.push({ node: currentTopico, isNumbered: false });
      }
      continue;
    }

    // Plain item
    if (options.exactEditalMode && currentSubtopico !== null && item.indent >= currentTopicoIndent + 4) {
      if (!currentSubtopico.subitens) currentSubtopico.subitens = [];
      currentSubtopico.subitens.push(createSubSubtopico(item.text));
    } else if (currentTopico !== null && item.indent >= currentTopicoIndent + 2) {
      if (!options.exactEditalMode) {
        currentTopico.titulo = currentTopico.titulo.replace(/:\s*$/, "");
      }
      currentSubtopico = createSubtopico(item.text);
      currentTopico.subtopicos.push(currentSubtopico);
    } else if (
      hasNumbered &&
      currentTopico &&
      item.text.length <= 140 &&
      currentTopicoKind === "numbered"
    ) {
      currentSubtopico = createSubtopico(item.text);
      currentTopico.subtopicos.push(currentSubtopico);
    } else {
      currentTopico = createTopico(item.text);
      currentSubtopico = null;
      currentTopicoIndent = item.indent;
      currentTopicoKind = "plain";
      topicos.push({ node: currentTopico, isNumbered: false });
    }
  }

  // Step 5: Only subdivide colons/commas/multi-sentences when NOT in exactEditalMode
  if (!options.exactEditalMode) {
    for (const entry of topicos) {
      enrichTopicoWithSubtopicos(entry.node, entry.isNumbered, options);
    }
  }

  return topicos.map((e) => e.node);
}

// ============================================================================
// EXPLICIT / PREFORMATTED EDITAL FORMATTER & LITERAL PARSER
// (`[ÁREA]`, `[MATÉRIA]`, `[TÓPICO]`, `[SUBTÓPICO]`, `[SUBITEM]` + indentation)
// ============================================================================

const EXPLICIT_TAG_REGEX =
  /(?:^|\n)\s*\[(?:[ÁA]REA|MAT[ÉE]RIA|DISCIPLINA|T[ÓO]PICO|SUBT[ÓO]PICO|SUBITEM)\]\s*\S/i;

export function isPreformattedEditalText(text: string): boolean {
  return EXPLICIT_TAG_REGEX.test(text || "");
}

function parsePreformattedEdital(
  rawText: string,
  options: Required<EditalParseOptions>
): AreaConhecimento[] {
  const normalized = rawText
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .replace(/[\u00A0\u2007\u202F]/g, " ")
    .replace(/[\u200B-\u200D\uFEFF\u200E\u200F]/g, "");

  const areas: AreaConhecimento[] = [];
  let currentArea: AreaConhecimento | null = null;
  let currentMateria: Materia | null = null;
  let currentTopico: Topico | null = null;
  let currentTopicoNumDepth: number | null = null;
  let currentSubtopico: Subtopico | null = null;
  let currentSubtopicoNumDepth: number | null = null;

  const ensureArea = (): AreaConhecimento => {
    if (!currentArea) {
      currentArea = {
        id: uuidv4(),
        area: options.defaultAreaName,
        materias: [],
      };
      areas.push(currentArea);
    }
    return currentArea;
  };

  const ensureMateria = (): Materia => {
    const area = ensureArea();
    if (!currentMateria) {
      currentMateria = {
        id: uuidv4(),
        nome: area.area || options.defaultMateriaName,
        topicos: [],
      };
      area.materias.push(currentMateria);
    }
    return currentMateria;
  };

  const addTopicoNode = (title: string, numDepth: number | null = null) => {
    const mat = ensureMateria();
    currentTopico = createTopico(title);
    currentTopicoNumDepth = numDepth;
    currentSubtopico = null;
    currentSubtopicoNumDepth = null;
    mat.topicos.push(currentTopico);
  };

  const addSubtopicoNode = (title: string, numDepth: number | null = null) => {
    if (!currentTopico) {
      addTopicoNode(title, numDepth);
      return;
    }
    currentSubtopico = createSubtopico(title);
    currentSubtopicoNumDepth = numDepth;
    currentTopico.subtopicos.push(currentSubtopico);
  };

  const addSubitemNode = (title: string) => {
    if (!currentTopico) {
      addTopicoNode(title);
      return;
    }
    if (!currentSubtopico) {
      addSubtopicoNode(title);
      return;
    }
    if (!currentSubtopico.subitens) currentSubtopico.subitens = [];
    currentSubtopico.subitens.push(createSubSubtopico(title));
  };

  for (const rawLine of normalized.split("\n")) {
    const ExpandedTabs = rawLine.replace(/^\t+/, (m) => "  ".repeat(m.length));
    const trimmed = ExpandedTabs.trim();
    if (!trimmed) continue;

    const indent = ExpandedTabs.length - ExpandedTabs.trimStart().length;

    // 1. Explicit [ÁREA] or # Heading
    const areaTag = trimmed.match(/^(?:\[[ÁA]REA\]|#)\s+(.+)$/i);
    if (areaTag) {
      currentArea = {
        id: uuidv4(),
        area: cleanSpaces(areaTag[1]),
        materias: [],
      };
      areas.push(currentArea);
      currentMateria = null;
      currentTopico = null;
      currentSubtopico = null;
      continue;
    }

    // 2. Explicit [MATÉRIA] / [DISCIPLINA] or ## Heading
    const matTag = trimmed.match(/^(?:\[(?:MAT[ÉE]RIA|DISCIPLINA)\]|##)\s+(.+)$/i);
    if (matTag) {
      const area = ensureArea();
      const rawMatContent = cleanSpaces(matTag[1]);
      // Check if user left inline syllabus after `[MATÉRIA] PORTUGUÊS: 1 ...`
      const inlineCheck = tryExtractInlineSubject(rawMatContent);
      if (inlineCheck) {
        currentMateria = {
          id: uuidv4(),
          nome: cleanSubjectName(inlineCheck.materiaName),
          topicos: buildTopicsForMateria(
            [{ text: inlineCheck.content, indent: 0, blankBefore: true }],
            options
          ),
        };
        area.materias.push(currentMateria);
        currentTopico = currentMateria.topicos[currentMateria.topicos.length - 1] || null;
        currentSubtopico =
          currentTopico?.subtopicos[currentTopico.subtopicos.length - 1] || null;
      } else {
        currentMateria = {
          id: uuidv4(),
          nome: cleanSubjectName(rawMatContent),
          topicos: [],
        };
        area.materias.push(currentMateria);
        currentTopico = null;
        currentSubtopico = null;
      }
      continue;
    }

    // 3. Explicit [SUBITEM] or #### Heading
    const subitemTag = trimmed.match(/^(?:\[SUBITEM\]|####)\s+(.+)$/i);
    if (subitemTag) {
      addSubitemNode(subitemTag[1]);
      continue;
    }

    // 4. Explicit [SUBTÓPICO] or ### Heading
    const subTag = trimmed.match(/^(?:\[SUBT[ÓO]PICO\]|###)\s+(.+)$/i);
    if (subTag) {
      const classified = classifyItem(subTag[1], 2);
      addSubtopicoNode(subTag[1], classified.numParts?.length ?? null);
      continue;
    }

    // 5. Explicit [TÓPICO]
    const topTag = trimmed.match(/^\[T[ÓO]PICO\]\s+(.+)$/i);
    if (topTag) {
      const classified = classifyItem(topTag[1], 0);
      addTopicoNode(topTag[1], classified.numParts?.length ?? null);
      continue;
    }

    // 6. Indentation-based or inline-numbered content line
    if (indent >= 4) {
      addSubitemNode(trimmed);
      continue;
    }

    if (indent >= 2) {
      const classified = classifyItem(trimmed, indent);
      addSubtopicoNode(trimmed, classified.numParts?.length ?? null);
      continue;
    }

    // Top-level (indent < 2) untagged line: check if it contains multiple inline numbered items
    const { segments } = splitInlineNumberedParagraph(trimmed, null);
    if (segments.length > 1) {
      const built = buildTopicsForMateria(
        [{ text: trimmed, indent: 0, blankBefore: false }],
        options
      );
      const mat = ensureMateria();
      mat.topicos.push(...built);
      currentTopico = mat.topicos[mat.topicos.length - 1] || null;
      currentSubtopico =
        currentTopico?.subtopicos[currentTopico.subtopicos.length - 1] || null;
      continue;
    }

    // Single top-level line: check if its numbering is deeper than currentTopico (e.g. "1.1 ..." under "1 ...")
    const classified = classifyItem(trimmed, 0);
    if (classified.kind === "numbered" && classified.numParts) {
      const depth = classified.numParts.length;
      if (
        currentSubtopico &&
        currentSubtopicoNumDepth !== null &&
        depth > currentSubtopicoNumDepth
      ) {
        addSubitemNode(trimmed);
        continue;
      }
      if (
        currentTopico &&
        currentTopicoNumDepth !== null &&
        depth > currentTopicoNumDepth
      ) {
        addSubtopicoNode(trimmed, depth);
        continue;
      }
      addTopicoNode(trimmed, depth);
      continue;
    }

    addTopicoNode(trimmed, null);
  }

  return areas
    .map((a) => ({
      ...a,
      materias: a.materias.filter((m) => m.topicos.length > 0),
    }))
    .filter((a) => a.materias.length > 0);
}

/**
 * Converts messy raw PDF / DOU / inline edital text into a clean, line-by-line
 * standardized format (`[ÁREA]`, `[MATÉRIA]`, Tópicos, `  Subtópicos`, `    Subitens`)
 * preserving the exact wording and numbering of the official edital.
 */
export function convertTextToEditalFormat(
  rawText: string,
  userOptions?: EditalParseOptions
): string {
  if (!rawText || !rawText.trim()) return "";

  const parsed = parseEditalLocal(rawText, {
    ...userOptions,
    exactEditalMode: userOptions?.exactEditalMode ?? true,
  });

  if (parsed.length === 0) return rawText.trim();

  const out: string[] = [];

  parsed.forEach((area, areaIdx) => {
    if (areaIdx > 0) out.push("");
    out.push(`[ÁREA] ${area.area}`);

    area.materias.forEach((materia) => {
      out.push("");
      out.push(`[MATÉRIA] ${materia.nome}`);

      materia.topicos.forEach((topico) => {
        out.push(topico.titulo);
        (topico.subtopicos || []).forEach((sub) => {
          out.push(`  ${sub.titulo}`);
          (sub.subitens || []).forEach((subitem) => {
            out.push(`    ${subitem.titulo}`);
          });
        });
      });
    });
  });

  return out.join("\n");
}

// ============================================================================
// MAIN ENTRY POINT
// ============================================================================

interface RawAreaBucket {
  area: string;
  explicitArea: boolean;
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
    exactEditalMode: userOptions?.exactEditalMode ?? false,
    splitBySemicolon: userOptions?.splitBySemicolon ?? true,
    splitSentencesWhenUnnumbered: userOptions?.splitSentencesWhenUnnumbered ?? true,
    defaultAreaName: userOptions?.defaultAreaName ?? "CONHECIMENTOS GERAIS",
    defaultMateriaName: userOptions?.defaultMateriaName ?? "Conteúdo Programático",
  };

  if (!rawText || !rawText.trim()) {
    return [];
  }

  // If the text has already been converted / formatted with explicit [ÁREA] / [MATÉRIA] tags,
  // parse it literally line-by-line so user edits are respected 100% verbatim!
  if (isPreformattedEditalText(rawText)) {
    const formattedResult = parsePreformattedEdital(rawText, options);
    if (formattedResult.length > 0) {
      return formattedResult;
    }
  }

  const lines = preprocessLines(rawText);
  if (lines.length === 0) {
    return [];
  }

  const buckets: RawAreaBucket[] = [];
  let currentArea: RawAreaBucket | null = null;
  let currentMateria: { nome: string; lines: RawLine[] } | null = null;
  let contextState: ParserContextState = { insideMateria: false, materiaNumDepth: null };

  const ensureArea = () => {
    if (!currentArea) {
      currentArea = { area: options.defaultAreaName, explicitArea: false, materias: [] };
      buckets.push(currentArea);
    }
    return currentArea;
  };

  const ensureMateria = () => {
    const area = ensureArea();
    if (!currentMateria) {
      const fallbackName = area.explicitArea ? area.area : options.defaultMateriaName;
      currentMateria = { nome: fallbackName, lines: [] };
      area.materias.push(currentMateria);
      contextState = { insideMateria: true, materiaNumDepth: null };
    }
    return currentMateria;
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    // 1. Check Area de Conhecimento header
    if (isAreaHeader(line.text)) {
      const areaName = normalizeAreaName(line.text);
      currentArea = {
        area: areaName || options.defaultAreaName,
        explicitArea: true,
        materias: [],
      };
      buckets.push(currentArea);
      currentMateria = null;
      contextState = { insideMateria: false, materiaNumDepth: null };
      continue;
    }

    // 2. Check Inline Subject header (e.g. "LÍNGUA PORTUGUESA: 1 Compreensão...", "14.2.1.1 DIREITO PENAL: 1...")
    const inlineSubject = tryExtractInlineSubject(line.text);
    if (inlineSubject) {
      const area = ensureArea();
      currentMateria = {
        nome: cleanSubjectName(inlineSubject.materiaName),
        lines: [{ text: inlineSubject.content, indent: line.indent, blankBefore: true }],
      };
      area.materias.push(currentMateria);
      contextState = { insideMateria: true, materiaNumDepth: inlineSubject.numDepth };
      continue;
    }

    // 3. Check Standalone Subject header
    const standaloneCheck = isStandaloneSubjectHeader(lines, i, contextState);
    if (standaloneCheck.isSubject) {
      const area = ensureArea();
      currentMateria = {
        nome: cleanSubjectName(line.text),
        lines: [],
      };
      area.materias.push(currentMateria);
      contextState = { insideMateria: true, materiaNumDepth: standaloneCheck.numDepth };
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

  // Fallback if user pasted only a few lines that looked like headings with 0 topics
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
  let subitens = 0;

  for (const area of areas) {
    materias += area.materias.length;
    for (const mat of area.materias) {
      topicos += mat.topicos.length;
      for (const top of mat.topicos) {
        subtopicos += top.subtopicos.length;
        for (const sub of top.subtopicos) {
          subitens += sub.subitens?.length || 0;
        }
      }
    }
  }

  return {
    areas: areas.length,
    materias,
    topicos,
    subtopicos,
    subitens,
    totalItens: topicos + subtopicos + subitens,
  };
}

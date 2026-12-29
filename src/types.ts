export interface Cartao {
  id: string;
  pergunta: string;
  resposta: string;
  imagemPergunta?: string;
  imagemResposta?: string;
  origem?: string;
  acertos?: number;
  erros?: number;
  repetition?: number; // SM-2
  interval?: number; // SM-2 interval in days
  easeFactor?: number; // SM-2 ease factor
  nextReview?: string; // ISO 8601 string
}

export interface SubSubtopico {
  id: string;
  titulo: string;
  visto: boolean;
  data_estudo: string | null;
  revisoes_agendadas: string[]; // ISO 8601 strings
  revisoes_concluidas?: number;
  notas?: string;
  cartoes?: Cartao[];
  cartoes_erros?: Cartao[];
  acertos?: number;
  erros?: number;
}

export interface Subtopico {
  id: string;
  titulo: string;
  visto: boolean;
  data_estudo: string | null;
  revisoes_agendadas: string[]; // ISO 8601 strings
  revisoes_concluidas?: number;
  notas?: string;
  cartoes?: Cartao[];
  cartoes_erros?: Cartao[];
  acertos?: number;
  erros?: number;
  subitens?: SubSubtopico[];
}

export interface Topico {
  id: string;
  titulo: string;
  visto: boolean;
  data_estudo: string | null;
  revisoes_agendadas: string[]; // ISO 8601 strings
  revisoes_concluidas?: number;
  notas?: string;
  cartoes?: Cartao[];
  cartoes_erros?: Cartao[];
  acertos?: number;
  erros?: number;
  subtopicos: Subtopico[];
}

export interface Materia {
  id: string;
  nome: string;
  topicos: Topico[];
}

export interface AreaConhecimento {
  id: string;
  area: string;
  materias: Materia[];
}

export interface Edital {
  id: string;
  userId?: string;
  titulo: string;
  areas: AreaConhecimento[];
  isPublic?: boolean;
  ownerName?: string;
  importedFrom?: string;
  managedBy?: string;
  copiedByEmail?: string;
  copiedByName?: string;
  originalEditalId?: string;
}

export interface StudyCycleItem {
  id: string;
  materiaId: string;
  materiaNome: string;
  duracao: number; // minutes
  concluido: boolean;
}

export interface StudyCycle {
  id: string;
  editalId: string;
  userId?: string;
  nome: string;
  items: StudyCycleItem[];
  created_at: string;
  targetMinutes?: number;
  ordem?: number;
  isPublic?: boolean;
  ownerName?: string;
  managedBy?: string;
  copiedByEmail?: string;
  copiedByName?: string;
  originalCycleId?: string;
}

// Logic Models for Revision Queue
export interface RevisaoAgendada {
  editalId: string;
  editalTitulo: string;
  areaId: string;
  areaNome: string;
  materiaId: string;
  materiaNome: string;
  topicoOuSubId: string;
  tituloItem: string;
  dataRevisao: string;
  atrasada: boolean;
  diasAtraso: number;
}

export type DiscursivaBanca = 'cebraspe' | 'fgv_fcc' | 'personalizado';

export interface DiscursivaQuesito {
  id: string;
  descricao: string;
  valor_maximo: number;
}

export interface AvaliacaoTopicoItem {
  topico: string;
  valor_maximo: number;
  nota_obtida: number;
  status: 'Atendido' | 'Parcialmente Atendido' | 'Não Atendido' | string;
  justificativa: string;
  trecho_candidato: string;
}

export interface ErroMicroestruturaItem {
  linha: number;
  trecho_errado: string;
  correcao_sugerida: string;
  tipo: string;
  explicacao: string;
}

export interface DiscursivaEvaluation {
  nota_macro: number;
  avaliacao_por_topico: AvaliacaoTopicoItem[];
  erros_microestrutura: ErroMicroestruturaItem[];
  desconto_micro: number;
  nota_final: number;
  percentual_aproveitamento: number;
  pontos_fortes: string[];
  lacunas_gabarito: string[];
  sugestao_reescrita: string;
  provider_used?: string;
  provider_label?: string;
  total_linhas?: number;
  nota_maxima?: number;
}

export interface DiscursivaTentativa {
  id: string;
  data: string; // ISO 8601
  modoEntrada: 'manuscrito' | 'digitado';
  transcricaoLiteral?: string;
  transcricaoAprovada: string;
  totalLinhas: number;
  ocrProviderUsed?: string;
  avaliacao: DiscursivaEvaluation;
  flashcardsEnviados?: string[]; // keys of errors/lacunas already sent to Flashcards de Erros
}

export interface DiscursivaVinculoEdital {
  editalId: string;
  areaId: string;
  materiaId: string;
  topicoId: string;
  subtopicoId?: string;
}

export interface Discursiva {
  id: string;
  userId?: string;
  topico: string;
  disciplina?: string;
  concluido: boolean;
  pontuacaoMaxima: number;
  pontuacaoObtida: number;
  textoBase: string;
  comandoQuestao: string;
  minhaResposta: string;
  dataCriacao: string;
  dataConclusao?: string;
  banca?: DiscursivaBanca;
  minLinhas?: number;
  maxLinhas?: number;
  criteriosExtras?: string;
  quesitos?: DiscursivaQuesito[];
  espelhoResposta?: string;
  espelhoNomeArquivo?: string;
  vinculoEdital?: DiscursivaVinculoEdital;
  tentativas?: DiscursivaTentativa[];
}

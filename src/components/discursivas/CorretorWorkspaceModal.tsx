import React, { useState, useMemo, useEffect } from "react";
import { motion } from "framer-motion";
import {
  X,
  Upload,
  RotateCw,
  Trash2,
  ZoomIn,
  ZoomOut,
  Loader2,
  Sparkles,
  CheckCircle2,
  ShieldAlert,
  FileText,
  History,
  Edit3,
  ChevronLeft,
  ChevronRight,
  AlertTriangle,
  Cpu,
  ListOrdered,
  Plus,
  Eye,
} from "lucide-react";
import { v4 as uuidv4 } from "uuid";
import {
  Discursiva,
  DiscursivaTentativa,
  DiscursivaVinculoEdital,
  Edital,
} from "../../types";
import {
  CompressedSheetPage,
  formatBytes,
  loadAttemptSheetsLocally,
  processUploadedFilesToPages,
  rotateCompressedPage90,
  saveAttemptSheetsLocally,
} from "../../lib/imageProcessor";
import {
  evaluateApprovedTranscription,
  transcribeHandwrittenPages,
} from "../../services/discursivaApi";
import { BoletimDiscursiva } from "./BoletimDiscursiva";

interface CorretorWorkspaceModalProps {
  discursiva: Discursiva;
  editais: Edital[];
  onClose: () => void;
  onEditProposta: () => void;
  onUpdateDiscursiva: (updated: Discursiva) => void;
  onSendErrorToFlashcards: (params: {
    pergunta: string;
    resposta: string;
    origem: string;
    disciplina?: string;
    tema?: string;
    destination?: DiscursivaVinculoEdital;
  }) => DiscursivaVinculoEdital;
}

function countNonEmptyWrittenLines(text: string): number {
  if (!text.trim()) return 0;
  return text
    .split(/\r?\n/)
    .map((l) => l.replace(/^linha\s*\d+\s*[:.-]\s*/i, "").trim())
    .filter((l) => l.length > 0).length;
}

function formatAsNumberedLines(text: string): string {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.replace(/^linha\s*\d+\s*[:.-]\s*/i, "").trim())
    .filter((l) => l.length > 0);
  return lines.map((l, idx) => `Linha ${idx + 1}: ${l}`).join("\n");
}

export function CorretorWorkspaceModal({
  discursiva,
  editais,
  onClose,
  onEditProposta,
  onUpdateDiscursiva,
  onSendErrorToFlashcards,
}: CorretorWorkspaceModalProps) {
  const tentativas = discursiva.tentativas || [];
  const latestAttempt = tentativas.length > 0 ? tentativas[0] : null;

  const [mainTab, setMainTab] = useState<"corretor" | "proposta" | "historico">(
    latestAttempt ? "historico" : "corretor"
  );

  // Fluxo do Corretor em 3 passos: upload -> revisao -> boletim
  const [step, setStep] = useState<"upload" | "revisao" | "boletim">("upload");
  const [inputMode, setInputMode] = useState<"manuscrito" | "digitado">(
    "manuscrito"
  );

  // Upload e compressão Canvas
  const [pages, setPages] = useState<CompressedSheetPage[]>([]);
  const [activePageIndex, setActivePageIndex] = useState(0);
  const [compressing, setCompressing] = useState(false);
  const [typedDraft, setTypedDraft] = useState("");

  // Etapa 1: OCR Literal & Split View
  const [ocrLoading, setOcrLoading] = useState(false);
  const [rawTranscription, setRawTranscription] = useState("");
  const [editableTranscription, setEditableTranscription] = useState("");
  const [ocrProviderUsed, setOcrProviderUsed] = useState("");
  const [zoomLevel, setZoomLevel] = useState(1);

  // Etapa 2: Avaliação da Banca
  const [evalLoading, setEvalLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [currentAttempt, setCurrentAttempt] =
    useState<DiscursivaTentativa | null>(latestAttempt);
  const [historySelectedId, setHistorySelectedId] = useState<string>(
    latestAttempt?.id || ""
  );
  const [historyCachedPages, setHistoryCachedPages] = useState<
    CompressedSheetPage[]
  >([]);
  const [showHistoryTranscription, setShowHistoryTranscription] =
    useState(false);

  const selectedHistoryAttempt = useMemo(() => {
    if (!tentativas.length) return null;
    return (
      tentativas.find((t) => t.id === historySelectedId) || tentativas[0]
    );
  }, [tentativas, historySelectedId]);

  useEffect(() => {
    if (selectedHistoryAttempt) {
      loadAttemptSheetsLocally(selectedHistoryAttempt.id).then(
        setHistoryCachedPages
      );
    } else {
      setHistoryCachedPages([]);
    }
  }, [selectedHistoryAttempt?.id]);

  const writtenLineCount = useMemo(
    () => countNonEmptyWrittenLines(editableTranscription),
    [editableTranscription]
  );

  const illegibleCount = useMemo(() => {
    const matches = editableTranscription.match(/\[ileg[ií]vel\]/gi);
    return matches ? matches.length : 0;
  }, [editableTranscription]);

  const minL = discursiva.minLinhas || 20;
  const maxL = discursiva.maxLinhas || 30;

  const handleFilesSelected = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    setCompressing(true);
    setErrorMsg("");
    try {
      const newPages = await processUploadedFilesToPages(files);
      setPages((prev) => {
        const combined = [...prev, ...newPages];
        return combined;
      });
    } catch (err: any) {
      setErrorMsg(
        err?.message || "Não foi possível processar o arquivo selecionado."
      );
    } finally {
      setCompressing(false);
      e.target.value = "";
    }
  };

  const handleRotatePage = async (idx: number) => {
    const target = pages[idx];
    if (!target) return;
    const rotated = await rotateCompressedPage90(target);
    setPages((prev) => prev.map((p, i) => (i === idx ? rotated : p)));
  };

  const handleRemovePage = (idx: number) => {
    setPages((prev) => {
      const next = prev.filter((_, i) => i !== idx);
      if (activePageIndex >= next.length) {
        setActivePageIndex(Math.max(0, next.length - 1));
      }
      return next;
    });
  };

  // Etapa 1: Executar OCR Literal
  const handleRunOcrStep1 = async () => {
    if (pages.length === 0) return;
    setOcrLoading(true);
    setErrorMsg("");

    try {
      const res = await transcribeHandwrittenPages(
        pages.map((p, idx) => ({
          dataUrl: p.dataUrl,
          mimeType: "image/jpeg",
          pageNumber: idx + 1,
        })),
        "manuscrito"
      );
      setRawTranscription(res.transcription);
      setEditableTranscription(res.transcription);
      setOcrProviderUsed(res.provider_used);
      setActivePageIndex(0);
      setZoomLevel(1);
      setStep("revisao");
    } catch (err: any) {
      setErrorMsg(
        err?.message ||
          "Falha ao transcrever a folha manuscrita. Verifique sua conexão ou tente novamente."
      );
    } finally {
      setOcrLoading(false);
    }
  };

  // Seguir para Revisão a partir do Texto Digitado
  const handleProceedFromTyped = () => {
    if (!typedDraft.trim()) return;
    const numbered = formatAsNumberedLines(typedDraft);
    setRawTranscription(numbered);
    setEditableTranscription(numbered);
    setOcrProviderUsed("entrada-digitada");
    setStep("revisao");
  };

  // Etapa 2: Aprovar Transcrição e Corrigir como Banca
  const handleApproveAndEvaluateStep2 = async () => {
    if (!editableTranscription.trim()) return;
    setEvalLoading(true);
    setErrorMsg("");

    try {
      const tl = Math.max(1, countNonEmptyWrittenLines(editableTranscription));
      const quesitos =
        discursiva.quesitos && discursiva.quesitos.length > 0
          ? discursiva.quesitos
          : [
              {
                id: "q-default",
                descricao:
                  discursiva.comandoQuestao ||
                  discursiva.topico ||
                  "Desenvolvimento integral do tema proposto",
                valor_maximo: discursiva.pontuacaoMaxima || 100,
              },
            ];

      const avaliacao = await evaluateApprovedTranscription({
        tema: discursiva.topico,
        disciplina: discursiva.disciplina,
        textoMotivador: discursiva.textoBase,
        enunciado: discursiva.comandoQuestao,
        quesitos,
        notaMaxima: discursiva.pontuacaoMaxima,
        banca: discursiva.banca || "cebraspe",
        minLinhas: minL,
        maxLinhas: maxL,
        criteriosExtras: discursiva.criteriosExtras,
        espelhoResposta: discursiva.espelhoResposta,
        transcricaoAprovada: editableTranscription,
        totalLinhas: tl,
      });

      const attemptId = uuidv4();
      const nowIso = new Date().toISOString();

      const novaTentativa: DiscursivaTentativa = {
        id: attemptId,
        data: nowIso,
        modoEntrada: inputMode,
        transcricaoLiteral: rawTranscription,
        transcricaoAprovada: editableTranscription,
        totalLinhas: tl,
        ocrProviderUsed,
        avaliacao,
        flashcardsEnviados: [],
      };

      if (pages.length > 0) {
        await saveAttemptSheetsLocally(attemptId, pages);
      }

      const notaMaxReal =
        avaliacao.nota_maxima || discursiva.pontuacaoMaxima || 100;

      const updatedDiscursiva: Discursiva = {
        ...discursiva,
        concluido: true,
        dataConclusao: nowIso,
        pontuacaoMaxima: notaMaxReal,
        pontuacaoObtida: avaliacao.nota_final,
        minhaResposta: editableTranscription,
        tentativas: [novaTentativa, ...(discursiva.tentativas || [])],
      };

      onUpdateDiscursiva(updatedDiscursiva);
      setCurrentAttempt(novaTentativa);
      setHistorySelectedId(novaTentativa.id);
      setStep("boletim");
    } catch (err: any) {
      setErrorMsg(
        err?.message ||
          "Falha ao corrigir a transcrição. Tente novamente em instantes."
      );
    } finally {
      setEvalLoading(false);
    }
  };

  const handleSendToFlashcardsForAttempt = (
    attempt: DiscursivaTentativa,
    params: {
      itemKey: string;
      pergunta: string;
      resposta: string;
      destination?: DiscursivaVinculoEdital;
    }
  ) => {
    const usedDestination = onSendErrorToFlashcards({
      pergunta: params.pergunta,
      resposta: params.resposta,
      origem: `Discursiva: ${discursiva.topico}`,
      disciplina: discursiva.disciplina,
      tema: discursiva.topico,
      destination: params.destination ?? discursiva.vinculoEdital,
    });

    const updatedSent = Array.from(
      new Set([...(attempt.flashcardsEnviados || []), params.itemKey])
    );

    const updatedAttempt: DiscursivaTentativa = {
      ...attempt,
      flashcardsEnviados: updatedSent,
    };

    const updatedTentativas = (discursiva.tentativas || []).map((t) =>
      t.id === attempt.id ? updatedAttempt : t
    );

    const updatedDiscursiva: Discursiva = {
      ...discursiva,
      vinculoEdital: discursiva.vinculoEdital || usedDestination,
      tentativas: updatedTentativas,
    };

    onUpdateDiscursiva(updatedDiscursiva);
    if (currentAttempt?.id === attempt.id) {
      setCurrentAttempt(updatedAttempt);
    }
  };

  const handleChangeDestination = (
    dest: DiscursivaVinculoEdital | undefined
  ) => {
    onUpdateDiscursiva({
      ...discursiva,
      vinculoEdital: dest,
    });
  };

  const resetForNewAttempt = () => {
    setPages([]);
    setTypedDraft("");
    setRawTranscription("");
    setEditableTranscription("");
    setErrorMsg("");
    setStep("upload");
    setMainTab("corretor");
  };

  const bancaLabel =
    discursiva.banca === "fgv_fcc"
      ? "FGV / FCC"
      : discursiva.banca === "personalizado"
      ? "Personalizado"
      : "Cebraspe (2*NE/TL)";

  const activePage = pages[activePageIndex] || null;
  const totalBytes = pages.reduce((acc, p) => acc + p.sizeBytes, 0);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4">
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="absolute inset-0 bg-slate-900/65 backdrop-blur-sm"
        onClick={onClose}
      />
      <motion.div
        initial={{ opacity: 0, scale: 0.97, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.97, y: 12 }}
        className="relative bg-slate-50 w-full max-w-6xl h-[94dvh] rounded-2xl shadow-2xl overflow-hidden flex flex-col border border-slate-200"
      >
        {/* Top Header */}
        <div className="px-4 sm:px-6 py-4 bg-white border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2 mb-1">
              <span className="text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-blue-900/10 text-blue-900 border border-blue-900/15">
                {bancaLabel}
              </span>
              {discursiva.disciplina && (
                <span className="text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
                  {discursiva.disciplina}
                </span>
              )}
              <span className="text-[10px] font-mono font-bold px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                Máx: {discursiva.pontuacaoMaxima} pts · {minL}–{maxL} linhas
              </span>
            </div>
            <h3
              className="text-base sm:text-lg font-display font-bold text-slate-900 truncate"
              title={discursiva.topico}
            >
              {discursiva.topico}
            </h3>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onEditProposta}
              className="px-3 py-2 text-xs font-bold text-slate-600 hover:text-blue-700 bg-slate-100 hover:bg-blue-50 rounded-xl transition-colors inline-flex items-center gap-1.5"
            >
              <Edit3 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Editar Proposta / Espelho</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-xl transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="px-4 sm:px-6 bg-white border-b border-slate-200 flex items-center gap-1 sm:gap-3 overflow-x-auto shrink-0">
          <button
            type="button"
            onClick={() => setMainTab("corretor")}
            className={`px-3.5 py-3 text-xs font-bold uppercase tracking-wider border-b-2 transition-all whitespace-nowrap inline-flex items-center gap-1.5 ${
              mainTab === "corretor"
                ? "border-blue-600 text-blue-700"
                : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            Nova Correção com IA
          </button>

          <button
            type="button"
            onClick={() => setMainTab("historico")}
            className={`px-3.5 py-3 text-xs font-bold uppercase tracking-wider border-b-2 transition-all whitespace-nowrap inline-flex items-center gap-1.5 ${
              mainTab === "historico"
                ? "border-blue-600 text-blue-700"
                : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            <History className="w-3.5 h-3.5" />
            Boletins & Histórico ({tentativas.length})
          </button>

          <button
            type="button"
            onClick={() => setMainTab("proposta")}
            className={`px-3.5 py-3 text-xs font-bold uppercase tracking-wider border-b-2 transition-all whitespace-nowrap inline-flex items-center gap-1.5 ${
              mainTab === "proposta"
                ? "border-blue-600 text-blue-700"
                : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            Enunciado, Quesitos & Espelho
          </button>
        </div>

        {/* Main Workspace Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 custom-scrollbar">
          {errorMsg && (
            <div className="mb-4 p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700 flex items-start justify-between gap-3">
              <div className="flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
              <button
                type="button"
                onClick={() => setErrorMsg("")}
                className="text-rose-400 hover:text-rose-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* TAB 1: CORRETOR PIPELINE 2 ETAPAS */}
          {mainTab === "corretor" && (
            <div className="space-y-5">
              {/* Stepper indicator */}
              <div className="bg-white border border-slate-200 rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-2 shadow-xs">
                <div className="flex flex-wrap items-center gap-2 sm:gap-4 text-xs font-bold">
                  <span
                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full ${
                      step === "upload"
                        ? "bg-blue-900 text-white"
                        : "bg-emerald-50 text-emerald-700 border border-emerald-200"
                    }`}
                  >
                    1. Folha Manuscrita / Texto
                  </span>
                  <span className="text-slate-300">→</span>
                  <span
                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full ${
                      step === "revisao"
                        ? "bg-blue-900 text-white"
                        : step === "boletim"
                        ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                        : "bg-slate-100 text-slate-400"
                    }`}
                  >
                    2. Revisão Humana (Split View)
                  </span>
                  <span className="text-slate-300">→</span>
                  <span
                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full ${
                      step === "boletim"
                        ? "bg-blue-900 text-white"
                        : "bg-slate-100 text-slate-400"
                    }`}
                  >
                    3. Boletim Oficial da Banca
                  </span>
                </div>

                {step !== "upload" && (
                  <button
                    type="button"
                    onClick={() =>
                      setStep(step === "boletim" ? "upload" : "upload")
                    }
                    className="text-xs font-bold text-slate-500 hover:text-slate-800 px-2.5 py-1 rounded-lg hover:bg-slate-100"
                  >
                    {step === "boletim"
                      ? "+ Nova Tentativa"
                      : "← Voltar ao Upload"}
                  </button>
                )}
              </div>

              {/* STEP 1: UPLOAD FOLHA MANUSCRITA OU TEXTO DIGITADO */}
              {step === "upload" && (
                <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 shadow-sm space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="inline-flex p-1 bg-slate-100 rounded-xl border border-slate-200">
                      <button
                        type="button"
                        onClick={() => setInputMode("manuscrito")}
                        className={`px-4 py-2 rounded-lg text-xs font-bold transition-all ${
                          inputMode === "manuscrito"
                            ? "bg-white text-blue-900 shadow-xs"
                            : "text-slate-500 hover:text-slate-800"
                        }`}
                      >
                        Folha Manuscrita (Foto / PDF)
                      </button>
                      <button
                        type="button"
                        onClick={() => setInputMode("digitado")}
                        className={`px-4 py-2 rounded-lg text-xs font-bold transition-all ${
                          inputMode === "digitado"
                            ? "bg-white text-blue-900 shadow-xs"
                            : "text-slate-500 hover:text-slate-800"
                        }`}
                      >
                        Colar Texto Digitado
                      </button>
                    </div>

                    {inputMode === "manuscrito" && pages.length > 0 && (
                      <span className="text-xs font-mono text-slate-500">
                        {pages.length} pág. · Total comprimido:{" "}
                        <strong className="text-emerald-700">
                          {formatBytes(totalBytes)}
                        </strong>
                      </span>
                    )}
                  </div>

                  {inputMode === "manuscrito" ? (
                    <div className="space-y-4">
                      {/* Aviso discreto obrigatório de privacidade */}
                      <div className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl bg-amber-50/70 border border-amber-200/80 text-xs text-amber-900">
                        <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0" />
                        <span>
                          Evite incluir nome completo, CPF ou dados pessoais na
                          folha fotografada.
                        </span>
                      </div>

                      {/* Dropzone / Upload Button */}
                      <label className="block border-2 border-dashed border-slate-300 hover:border-blue-500 bg-slate-50/70 hover:bg-blue-50/30 rounded-2xl p-6 sm:p-8 text-center cursor-pointer transition-all">
                        {compressing ? (
                          <div className="flex flex-col items-center gap-2">
                            <Loader2 className="w-8 h-8 text-blue-600 animate-spin" />
                            <p className="text-sm font-bold text-slate-800">
                              Otimizando folha via Canvas (1600px · JPEG 0.82)...
                            </p>
                          </div>
                        ) : (
                          <div className="flex flex-col items-center gap-2">
                            <div className="w-12 h-12 rounded-2xl bg-blue-100 text-blue-700 flex items-center justify-center mb-1">
                              <Upload className="w-6 h-6" />
                            </div>
                            <p className="text-sm font-bold text-slate-900">
                              {pages.length === 0
                                ? "Enviar Foto(s) da Folha Manuscrita (Frente / Verso) ou PDF"
                                : "Adicionar Mais Páginas (Verso / Continuação)"}
                            </p>
                            <p className="text-xs text-slate-500 max-w-md">
                              Aceita JPG, PNG, WEBP ou PDF. Compressão automática no
                              navegador (máx. 1600px) para envio rápido e nitidez ideal no OCR.
                            </p>
                          </div>
                        )}
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp,application/pdf"
                          multiple
                          disabled={compressing || ocrLoading}
                          onChange={handleFilesSelected}
                          className="hidden"
                        />
                      </label>

                      {/* Preview das páginas comprimidas com botão Rotacionar 90° */}
                      {pages.length > 0 && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                          {pages.map((page, idx) => (
                            <div
                              key={page.id}
                              className="bg-slate-50 border border-slate-200 rounded-2xl overflow-hidden flex flex-col shadow-xs"
                            >
                              <div className="px-3 py-2 bg-white border-b border-slate-200 flex items-center justify-between gap-2">
                                <span className="text-xs font-bold text-slate-800 truncate">
                                  Página {idx + 1} · {page.name}
                                </span>
                                <span className="text-[10px] font-mono text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200 shrink-0">
                                  {formatBytes(page.sizeBytes)}
                                </span>
                              </div>
                              <div className="h-48 bg-slate-900/5 flex items-center justify-center p-2 overflow-hidden">
                                <img
                                  src={page.dataUrl}
                                  alt={`Folha página ${idx + 1}`}
                                  className="max-h-full max-w-full object-contain rounded-lg shadow-xs"
                                />
                              </div>
                              <div className="px-3 py-2.5 bg-white border-t border-slate-200 flex items-center justify-between gap-2">
                                <span className="text-[10px] font-mono text-slate-400">
                                  {page.width}×{page.height}px
                                </span>
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => handleRotatePage(idx)}
                                    disabled={ocrLoading}
                                    className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-blue-50 text-slate-700 hover:text-blue-700 text-[11px] font-bold inline-flex items-center gap-1 transition-colors"
                                    title="Rotacionar 90°"
                                  >
                                    <RotateCw className="w-3.5 h-3.5" />
                                    Rotacionar 90°
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleRemovePage(idx)}
                                    disabled={ocrLoading}
                                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                                    title="Remover página"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      <div className="pt-2 flex justify-end">
                        <button
                          type="button"
                          onClick={handleRunOcrStep1}
                          disabled={
                            pages.length === 0 || compressing || ocrLoading
                          }
                          className="w-full sm:w-auto px-6 py-3 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold uppercase tracking-wider shadow-lg shadow-blue-600/20 transition-all flex items-center justify-center gap-2"
                        >
                          {ocrLoading ? (
                            <>
                              <Loader2 className="w-4 h-4 animate-spin" />
                              Transcrevendo Manuscrito Linha por Linha...
                            </>
                          ) : (
                            <>
                              <Sparkles className="w-4 h-4" />
                              Transcrever Folha Manuscrita (Etapa 1 — OCR Literal)
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  ) : (
                    /* ABA ALTERNATIVA: COLAR TEXTO DIGITADO */
                    <div className="space-y-4">
                      <div>
                        <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                          Cole ou Digite sua Resposta Discursiva
                        </label>
                        <textarea
                          value={typedDraft}
                          onChange={(e) => setTypedDraft(e.target.value)}
                          placeholder="Cole aqui o texto da sua redação ou questão discursiva (uma linha por linha da folha ou parágrafos)..."
                          className="w-full h-64 p-4 bg-slate-50 border border-slate-200 rounded-xl text-base sm:text-sm text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 resize-y font-serif leading-relaxed"
                        />
                        <p className="text-[11px] text-slate-400 mt-1.5">
                          O texto será numerado em linhas para sua conferência antes de enviar à correção oficial da banca.
                        </p>
                      </div>
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={handleProceedFromTyped}
                          disabled={!typedDraft.trim()}
                          className="w-full sm:w-auto px-6 py-3 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold uppercase tracking-wider shadow-lg shadow-blue-600/20 transition-all flex items-center justify-center gap-2"
                        >
                          Revisar Linhas e Prosseguir →
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* STEP 2: SPLIT VIEW OBRIGATÓRIO COM REVISÃO HUMANA */}
              {step === "revisao" && (
                <div className="space-y-4">
                  <div className="bg-blue-50/80 border border-blue-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-0.5">
                      <h4 className="text-xs font-bold uppercase tracking-wider text-blue-900">
                        Etapa 1 Concluída · Revisão Humana da Transcrição Literal
                      </h4>
                      <p className="text-xs text-blue-800/80">
                        Confira a imagem ao lado do texto. A IA preservou a escrita original sem corrigir erros; ajuste apenas caso alguma letra tenha sido mal lida pela câmera ou marcada como{" "}
                        <code className="bg-white px-1.5 py-0.5 rounded border border-blue-200 font-mono text-[11px]">
                          [ilegível]
                        </code>
                        .
                      </p>
                    </div>
                    {ocrProviderUsed && (
                      <span className="text-[11px] font-mono text-blue-700 bg-white px-2.5 py-1 rounded-lg border border-blue-200 shrink-0 inline-flex items-center gap-1">
                        <Cpu className="w-3.5 h-3.5" />
                        OCR: {ocrProviderUsed}
                      </span>
                    )}
                  </div>

                  {/* SPLIT VIEW: IMAGEM COM ZOOM À ESQUERDA + EDITOR À DIREITA */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    {/* Painel Esquerdo: Folha com Zoom ou Enunciado */}
                    <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden flex flex-col h-[420px] lg:h-[540px] shadow-sm">
                      {activePage ? (
                        <>
                          <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
                            <div className="flex items-center gap-1.5">
                              {pages.length > 1 && (
                                <>
                                  <button
                                    type="button"
                                    disabled={activePageIndex === 0}
                                    onClick={() =>
                                      setActivePageIndex((i) =>
                                        Math.max(0, i - 1)
                                      )
                                    }
                                    className="p-1 rounded-lg bg-white border border-slate-200 disabled:opacity-40"
                                  >
                                    <ChevronLeft className="w-4 h-4" />
                                  </button>
                                  <span className="text-xs font-bold text-slate-700 px-1">
                                    Pág. {activePageIndex + 1} / {pages.length}
                                  </span>
                                  <button
                                    type="button"
                                    disabled={
                                      activePageIndex === pages.length - 1
                                    }
                                    onClick={() =>
                                      setActivePageIndex((i) =>
                                        Math.min(pages.length - 1, i + 1)
                                      )
                                    }
                                    className="p-1 rounded-lg bg-white border border-slate-200 disabled:opacity-40"
                                  >
                                    <ChevronRight className="w-4 h-4" />
                                  </button>
                                </>
                              )}
                              {pages.length === 1 && (
                                <span className="text-xs font-bold text-slate-700">
                                  Folha Original Manuscrita
                                </span>
                              )}
                            </div>

                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  setZoomLevel((z) =>
                                    Math.max(0.6, Math.round((z - 0.25) * 100) / 100)
                                  )
                                }
                                className="p-1.5 rounded-lg bg-white border border-slate-200 text-slate-700 hover:bg-slate-100"
                                title="Diminuir Zoom"
                              >
                                <ZoomOut className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setZoomLevel(1)}
                                className="px-2 py-1 rounded-lg bg-white border border-slate-200 text-[11px] font-mono font-bold text-slate-700 hover:bg-slate-100"
                              >
                                {Math.round(zoomLevel * 100)}%
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setZoomLevel((z) =>
                                    Math.min(3, Math.round((z + 0.25) * 100) / 100)
                                  )
                                }
                                className="p-1.5 rounded-lg bg-white border border-slate-200 text-slate-700 hover:bg-slate-100"
                                title="Aumentar Zoom"
                              >
                                <ZoomIn className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  handleRotatePage(activePageIndex)
                                }
                                className="p-1.5 rounded-lg bg-white border border-slate-200 text-slate-700 hover:bg-slate-100"
                                title="Rotacionar 90°"
                              >
                                <RotateCw className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          <div className="flex-1 overflow-auto bg-slate-900/10 p-3 custom-scrollbar">
                            <div
                              style={{
                                width: `${Math.round(zoomLevel * 100)}%`,
                                minWidth: "100%",
                              }}
                              className="mx-auto transition-all"
                            >
                              <img
                                src={activePage.dataUrl}
                                alt="Folha manuscrita para conferência"
                                className="w-full h-auto rounded-lg shadow-md bg-white"
                              />
                            </div>
                          </div>
                        </>
                      ) : (
                        <div className="p-5 overflow-y-auto flex-1 space-y-4 custom-scrollbar">
                          <h5 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                            Referência da Proposta & Quesitos
                          </h5>
                          {discursiva.comandoQuestao && (
                            <p className="text-xs text-slate-700 bg-slate-50 p-3.5 rounded-xl border border-slate-200 whitespace-pre-line">
                              {discursiva.comandoQuestao}
                            </p>
                          )}
                          <div className="space-y-2">
                            {(discursiva.quesitos || []).map((q, idx) => (
                              <div
                                key={q.id || idx}
                                className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs flex justify-between gap-2"
                              >
                                <span className="text-slate-800">
                                  {q.descricao}
                                </span>
                                <span className="font-mono font-bold text-emerald-700 shrink-0">
                                  {q.valor_maximo} pts
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Painel Direito: Editor Revisável Linha por Linha */}
                    <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden flex flex-col h-[420px] lg:h-[540px] shadow-sm">
                      <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`text-xs font-mono font-bold px-2.5 py-1 rounded-lg border ${
                              writtenLineCount < minL || writtenLineCount > maxL
                                ? "bg-amber-50 text-amber-800 border-amber-300"
                                : "bg-emerald-50 text-emerald-700 border-emerald-200"
                            }`}
                          >
                            TL: {writtenLineCount} linha(s) (Edital: {minL}–
                            {maxL})
                          </span>
                          {illegibleCount > 0 && (
                            <span className="text-xs font-bold px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700 border border-rose-200">
                              {illegibleCount}× [ilegível]
                            </span>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() =>
                            setEditableTranscription(
                              formatAsNumberedLines(editableTranscription)
                            )
                          }
                          className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-[11px] font-bold text-slate-700 inline-flex items-center gap-1"
                          title="Renumerar Linha 1, Linha 2..."
                        >
                          <ListOrdered className="w-3.5 h-3.5" />
                          Renumerar Linhas
                        </button>
                      </div>

                      <textarea
                        value={editableTranscription}
                        onChange={(e) =>
                          setEditableTranscription(e.target.value)
                        }
                        disabled={evalLoading}
                        className="flex-1 w-full p-4 font-mono text-base sm:text-xs leading-relaxed text-slate-800 bg-white focus:outline-none resize-none custom-scrollbar"
                        placeholder="Linha 1: ..."
                      />
                    </div>
                  </div>

                  {/* CTA Etapa 2 */}
                  <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 shadow-sm">
                    <div className="text-xs text-slate-500">
                      Ao aprovar, a banca corrigirá os{" "}
                      <strong className="text-slate-800">
                        {discursiva.quesitos?.length || 1} quesito(s)
                      </strong>{" "}
                      e calculará os desvios gramaticais sobre{" "}
                      <strong className="text-slate-800">
                        {writtenLineCount} linhas (TL)
                      </strong>
                      .
                    </div>
                    <button
                      type="button"
                      onClick={handleApproveAndEvaluateStep2}
                      disabled={!editableTranscription.trim() || evalLoading}
                      className="px-6 py-3 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold uppercase tracking-wider shadow-lg shadow-emerald-600/20 transition-all flex items-center justify-center gap-2 shrink-0"
                    >
                      {evalLoading ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          Corrigindo como Banca Examinadora...
                        </>
                      ) : (
                        <>
                          <CheckCircle2 className="w-4 h-4" />
                          Aprovar Transcrição e Corrigir como Banca
                        </>
                      )}
                    </button>
                  </div>
                </div>
              )}

              {/* STEP 3: BOLETIM RECÉM-GERADO */}
              {step === "boletim" && currentAttempt && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="inline-flex items-center gap-2 text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-3.5 py-1.5 rounded-full">
                      <CheckCircle2 className="w-4 h-4" />
                      Correção Oficial Concluída e Salva no Mapa da Discursiva!
                    </div>
                    <button
                      type="button"
                      onClick={resetForNewAttempt}
                      className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold inline-flex items-center gap-1.5 shadow-sm"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Enviar Reescrita / Nova Tentativa
                    </button>
                  </div>

                  <BoletimDiscursiva
                    discursiva={discursiva}
                    avaliacao={currentAttempt.avaliacao}
                    totalLinhas={currentAttempt.totalLinhas}
                    dataAvaliacao={currentAttempt.data}
                    sentFlashcardKeys={currentAttempt.flashcardsEnviados || []}
                    editais={editais}
                    onSendToFlashcards={(p) =>
                      handleSendToFlashcardsForAttempt(currentAttempt, p)
                    }
                    onChangeDestination={handleChangeDestination}
                  />
                </div>
              )}
            </div>
          )}

          {/* TAB 2: HISTÓRICO DE TENTATIVAS & BOLETINS */}
          {mainTab === "historico" && (
            <div className="space-y-5">
              {tentativas.length === 0 ? (
                <div className="bg-white border border-slate-200 border-dashed rounded-2xl p-10 text-center space-y-3">
                  <History className="w-10 h-10 text-slate-300 mx-auto" />
                  <h4 className="text-base font-bold text-slate-900">
                    Nenhuma correção realizada ainda
                  </h4>
                  <p className="text-xs text-slate-500 max-w-md mx-auto">
                    Envie a foto da sua folha manuscrita (ou texto digitado) para gerar o primeiro boletim detalhado da banca.
                  </p>
                  <button
                    type="button"
                    onClick={() => setMainTab("corretor")}
                    className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold uppercase tracking-wider rounded-xl shadow-md shadow-blue-600/20"
                  >
                    Iniciar Correção Agora
                  </button>
                </div>
              ) : (
                <>
                  {/* Seletor horizontal de tentativas */}
                  <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      {tentativas.map((t, index) => {
                        const attemptNumber = tentativas.length - index;
                        const active = selectedHistoryAttempt?.id === t.id;
                        return (
                          <button
                            key={t.id}
                            type="button"
                            onClick={() => setHistorySelectedId(t.id)}
                            className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all border ${
                              active
                                ? "bg-blue-900 text-white border-blue-900 shadow-sm"
                                : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                            }`}
                          >
                            Tentativa #{attemptNumber} ·{" "}
                            {t.avaliacao.nota_final.toFixed(2)} pts (
                            {t.avaliacao.percentual_aproveitamento.toFixed(0)}%)
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setShowHistoryTranscription((prev) => !prev)
                        }
                        className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold inline-flex items-center gap-1.5"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        {showHistoryTranscription
                          ? "Ocultar Transcrição"
                          : "Ver Transcrição / Folha"}
                      </button>
                      <button
                        type="button"
                        onClick={resetForNewAttempt}
                        className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold inline-flex items-center gap-1.5"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Nova Tentativa
                      </button>
                    </div>
                  </div>

                  {selectedHistoryAttempt && showHistoryTranscription && (
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                      {historyCachedPages.length > 0 && (
                        <div className="bg-white border border-slate-200 rounded-2xl p-4 max-h-96 overflow-y-auto space-y-3 custom-scrollbar">
                          <span className="text-xs font-bold uppercase tracking-wider text-slate-500 block">
                            Folha Manuscrita Salva neste Dispositivo
                          </span>
                          {historyCachedPages.map((pg, i) => (
                            <img
                              key={pg.id || i}
                              src={pg.dataUrl}
                              alt={`Página ${i + 1}`}
                              className="w-full h-auto rounded-xl border border-slate-200"
                            />
                          ))}
                        </div>
                      )}
                      <div
                        className={`bg-white border border-slate-200 rounded-2xl p-4 max-h-96 overflow-y-auto custom-scrollbar ${
                          historyCachedPages.length === 0 ? "lg:col-span-2" : ""
                        }`}
                      >
                        <span className="text-xs font-bold uppercase tracking-wider text-slate-500 block mb-2">
                          Transcrição Aprovada ({selectedHistoryAttempt.totalLinhas} linhas)
                        </span>
                        <pre className="text-xs font-mono text-slate-800 whitespace-pre-wrap leading-relaxed">
                          {selectedHistoryAttempt.transcricaoAprovada}
                        </pre>
                      </div>
                    </div>
                  )}

                  {selectedHistoryAttempt && (
                    <BoletimDiscursiva
                      discursiva={discursiva}
                      avaliacao={selectedHistoryAttempt.avaliacao}
                      totalLinhas={selectedHistoryAttempt.totalLinhas}
                      dataAvaliacao={selectedHistoryAttempt.data}
                      sentFlashcardKeys={
                        selectedHistoryAttempt.flashcardsEnviados || []
                      }
                      editais={editais}
                      onSendToFlashcards={(p) =>
                        handleSendToFlashcardsForAttempt(
                          selectedHistoryAttempt,
                          p
                        )
                      }
                      onChangeDestination={handleChangeDestination}
                    />
                  )}
                </>
              )}
            </div>
          )}

          {/* TAB 3: CONSULTA DA PROPOSTA, QUESITOS E ESPELHO */}
          {mainTab === "proposta" && (
            <div className="space-y-4">
              <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-4">
                <div className="flex items-center justify-between">
                  <h4 className="text-sm font-display font-bold text-slate-900">
                    Dados da Proposta Discursiva
                  </h4>
                  <button
                    type="button"
                    onClick={onEditProposta}
                    className="text-xs font-bold text-blue-600 hover:text-blue-800 inline-flex items-center gap-1"
                  >
                    <Edit3 className="w-3.5 h-3.5" /> Editar Proposta
                  </button>
                </div>

                {discursiva.textoBase && (
                  <div>
                    <span className="text-[11px] font-bold uppercase text-slate-400 block mb-1">
                      Texto Motivador
                    </span>
                    <p className="text-xs text-slate-700 bg-slate-50 p-3.5 rounded-xl border border-slate-200 whitespace-pre-line leading-relaxed">
                      {discursiva.textoBase}
                    </p>
                  </div>
                )}

                {discursiva.comandoQuestao && (
                  <div>
                    <span className="text-[11px] font-bold uppercase text-slate-400 block mb-1">
                      Enunciado / Comando
                    </span>
                    <p className="text-xs text-slate-800 bg-slate-50 p-3.5 rounded-xl border border-slate-200 whitespace-pre-line leading-relaxed">
                      {discursiva.comandoQuestao}
                    </p>
                  </div>
                )}

                <div>
                  <span className="text-[11px] font-bold uppercase text-slate-400 block mb-2">
                    Quesitos & Pontuação ({discursiva.pontuacaoMaxima} pts)
                  </span>
                  <div className="space-y-2">
                    {(discursiva.quesitos && discursiva.quesitos.length > 0
                      ? discursiva.quesitos
                      : [
                          {
                            id: "default",
                            descricao: discursiva.topico,
                            valor_maximo: discursiva.pontuacaoMaxima,
                          },
                        ]
                    ).map((q, i) => (
                      <div
                        key={q.id || i}
                        className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-3 text-xs"
                      >
                        <span className="text-slate-800 font-medium">
                          {i + 1}. {q.descricao}
                        </span>
                        <span className="font-mono font-bold text-emerald-700 shrink-0">
                          {q.valor_maximo} pts
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {discursiva.espelhoResposta && (
                  <div>
                    <span className="text-[11px] font-bold uppercase text-slate-400 block mb-1">
                      Espelho de Resposta / Gabarito Padrão
                    </span>
                    <div className="text-xs text-slate-700 bg-emerald-50/40 p-4 rounded-xl border border-emerald-200/70 whitespace-pre-line leading-relaxed">
                      {discursiva.espelhoResposta}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </motion.div>
    </div>
  );
}

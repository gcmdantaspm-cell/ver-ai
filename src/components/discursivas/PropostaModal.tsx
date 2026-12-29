import React, { useState, useMemo } from "react";
import { motion } from "framer-motion";
import {
  X,
  Plus,
  Trash2,
  FileText,
  Upload,
  Loader2,
  Scale,
  BookOpen,
  ListChecks,
  Sparkles,
  Check,
  Link2,
} from "lucide-react";
import { v4 as uuidv4 } from "uuid";
import {
  Discursiva,
  DiscursivaBanca,
  DiscursivaQuesito,
  DiscursivaVinculoEdital,
  Edital,
} from "../../types";
import {
  extractSelectableTextFromPdf,
  processUploadedFilesToPages,
} from "../../lib/imageProcessor";
import { transcribeHandwrittenPages } from "../../services/discursivaApi";

interface PropostaModalProps {
  initialDiscursiva?: Discursiva | null;
  editais: Edital[];
  onClose: () => void;
  onSaveSingle: (discursiva: Discursiva, openCorretorAfterSave?: boolean) => void;
  onSaveBatch?: (discursivas: Discursiva[]) => void;
}

export function PropostaModal({
  initialDiscursiva,
  editais,
  onClose,
  onSaveSingle,
  onSaveBatch,
}: PropostaModalProps) {
  const isEditing = Boolean(initialDiscursiva);
  const [modeTab, setModeTab] = useState<"completa" | "lote">("completa");

  // Campos da Proposta Completa
  const [tema, setTema] = useState(initialDiscursiva?.topico || "");
  const [disciplina, setDisciplina] = useState(initialDiscursiva?.disciplina || "");
  const [textoBase, setTextoBase] = useState(initialDiscursiva?.textoBase || "");
  const [comandoQuestao, setComandoQuestao] = useState(
    initialDiscursiva?.comandoQuestao || ""
  );
  const [banca, setBanca] = useState<DiscursivaBanca>(
    initialDiscursiva?.banca || "cebraspe"
  );
  const [minLinhas, setMinLinhas] = useState<number>(
    initialDiscursiva?.minLinhas ?? 20
  );
  const [maxLinhas, setMaxLinhas] = useState<number>(
    initialDiscursiva?.maxLinhas ?? 30
  );
  const [criteriosExtras, setCriteriosExtras] = useState(
    initialDiscursiva?.criteriosExtras || ""
  );

  const [quesitos, setQuesitos] = useState<DiscursivaQuesito[]>(() => {
    if (initialDiscursiva?.quesitos && initialDiscursiva.quesitos.length > 0) {
      return initialDiscursiva.quesitos;
    }
    return [
      {
        id: uuidv4(),
        descricao: "",
        valor_maximo: initialDiscursiva?.pontuacaoMaxima || 10,
      },
    ];
  });

  const [espelhoResposta, setEspelhoResposta] = useState(
    initialDiscursiva?.espelhoResposta || ""
  );
  const [espelhoNomeArquivo, setEspelhoNomeArquivo] = useState(
    initialDiscursiva?.espelhoNomeArquivo || ""
  );
  const [loadingEspelho, setLoadingEspelho] = useState(false);
  const [espelhoError, setEspelhoError] = useState("");

  // Vínculo opcional com Edital para Flashcards de Erros
  const [selEditalId, setSelEditalId] = useState(
    initialDiscursiva?.vinculoEdital?.editalId || ""
  );
  const [selAreaId, setSelAreaId] = useState(
    initialDiscursiva?.vinculoEdital?.areaId || ""
  );
  const [selMateriaId, setSelMateriaId] = useState(
    initialDiscursiva?.vinculoEdital?.materiaId || ""
  );
  const [selTopicoId, setSelTopicoId] = useState(
    initialDiscursiva?.vinculoEdital?.topicoId || ""
  );

  // Importação rápida em lote
  const [batchText, setBatchText] = useState("");
  const [batchBanca, setBatchBanca] = useState<DiscursivaBanca>("cebraspe");
  const [batchMaxScore, setBatchMaxScore] = useState<number>(30);

  // Sugestões de disciplinas a partir dos editais cadastrados
  const disciplinasSugeridas = useMemo(() => {
    const set = new Set<string>();
    editais.forEach((ed) =>
      (ed.areas || []).forEach((ar) =>
        (ar.materias || []).forEach((m) => {
          if (m.nome?.trim()) set.add(m.nome.trim());
        })
      )
    );
    return Array.from(set).sort();
  }, [editais]);

  const somaQuesitos = useMemo(() => {
    const sum = quesitos.reduce(
      (acc, q) => acc + (Number(q.valor_maximo) || 0),
      0
    );
    return Math.round(sum * 100) / 100;
  }, [quesitos]);

  const selectedEditalObj = useMemo(
    () => editais.find((e) => e.id === selEditalId),
    [editais, selEditalId]
  );
  const selectedAreaObj = useMemo(
    () => selectedEditalObj?.areas.find((a) => a.id === selAreaId),
    [selectedEditalObj, selAreaId]
  );
  const selectedMateriaObj = useMemo(
    () => selectedAreaObj?.materias.find((m) => m.id === selMateriaId),
    [selectedAreaObj, selMateriaId]
  );

  const handleAddQuesito = () => {
    setQuesitos((prev) => [
      ...prev,
      { id: uuidv4(), descricao: "", valor_maximo: 5 },
    ]);
  };

  const handleRemoveQuesito = (id: string) => {
    setQuesitos((prev) =>
      prev.length > 1 ? prev.filter((q) => q.id !== id) : prev
    );
  };

  const handleUpdateQuesito = (
    id: string,
    field: "descricao" | "valor_maximo",
    value: string | number
  ) => {
    setQuesitos((prev) =>
      prev.map((q) => (q.id === id ? { ...q, [field]: value } : q))
    );
  };

  const handleEspelhoFileUpload = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    setLoadingEspelho(true);
    setEspelhoError("");
    const firstFile = files[0];

    try {
      const isPdf =
        firstFile.type === "application/pdf" ||
        firstFile.name.toLowerCase().endsWith(".pdf");

      if (isPdf) {
        const selectableText = await extractSelectableTextFromPdf(firstFile);
        if (selectableText && selectableText.length >= 40) {
          setEspelhoResposta((prev) =>
            prev.trim() ? `${prev.trim()}\n\n${selectableText}` : selectableText
          );
          setEspelhoNomeArquivo(firstFile.name);
          return;
        }
      }

      // Caso seja imagem ou PDF escaneado, comprime via Canvas e roda OCR no servidor
      const compressedPages = await processUploadedFilesToPages(files);
      const ocr = await transcribeHandwrittenPages(
        compressedPages.map((p, idx) => ({
          dataUrl: p.dataUrl,
          mimeType: "image/jpeg",
          pageNumber: idx + 1,
        })),
        "espelho"
      );

      setEspelhoResposta((prev) =>
        prev.trim()
          ? `${prev.trim()}\n\n${ocr.transcription}`
          : ocr.transcription
      );
      setEspelhoNomeArquivo(firstFile.name);
    } catch (err: any) {
      setEspelhoError(
        err?.message ||
          "Não foi possível extrair o texto do anexo. Você também pode colar o espelho manualmente."
      );
    } finally {
      setLoadingEspelho(false);
      e.target.value = "";
    }
  };

  const buildDiscursivaPayload = (): Discursiva => {
    const validQuesitos = quesitos
      .map((q, idx) => ({
        id: q.id || uuidv4(),
        descricao:
          q.descricao.trim() ||
          (quesitos.length === 1
            ? tema.trim() || "Desenvolvimento integral do tema proposto"
            : `Tópico / Quesito ${idx + 1}`),
        valor_maximo: Math.max(0.1, Number(q.valor_maximo) || 0),
      }));

    const maxPts =
      Math.round(
        validQuesitos.reduce((acc, q) => acc + q.valor_maximo, 0) * 100
      ) / 100;

    const vinculoEdital: DiscursivaVinculoEdital | undefined =
      selEditalId && selAreaId && selMateriaId && selTopicoId
        ? {
            editalId: selEditalId,
            areaId: selAreaId,
            materiaId: selMateriaId,
            topicoId: selTopicoId,
          }
        : undefined;

    return {
      id: initialDiscursiva?.id || uuidv4(),
      userId: initialDiscursiva?.userId,
      topico: tema.trim(),
      disciplina: disciplina.trim() || undefined,
      concluido: initialDiscursiva?.concluido ?? false,
      pontuacaoMaxima: maxPts > 0 ? maxPts : 100,
      pontuacaoObtida: initialDiscursiva?.pontuacaoObtida ?? 0,
      textoBase: textoBase.trim(),
      comandoQuestao: comandoQuestao.trim(),
      minhaResposta: initialDiscursiva?.minhaResposta || "",
      dataCriacao: initialDiscursiva?.dataCriacao || new Date().toISOString(),
      dataConclusao: initialDiscursiva?.dataConclusao,
      banca,
      minLinhas: Math.max(1, Number(minLinhas) || 20),
      maxLinhas: Math.max(1, Number(maxLinhas) || 30),
      criteriosExtras: criteriosExtras.trim() || undefined,
      quesitos: validQuesitos,
      espelhoResposta: espelhoResposta.trim() || undefined,
      espelhoNomeArquivo: espelhoNomeArquivo || undefined,
      vinculoEdital,
      tentativas: initialDiscursiva?.tentativas || [],
    };
  };

  const handleSubmitCompleta = (openCorretor: boolean) => {
    if (!tema.trim()) return;
    onSaveSingle(buildDiscursivaPayload(), openCorretor);
  };

  const handleSubmitBatch = () => {
    if (!batchText.trim() || !onSaveBatch) return;
    const lines = batchText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const items: Discursiva[] = lines.map((line) => ({
      id: uuidv4(),
      topico: line,
      disciplina: disciplina.trim() || undefined,
      concluido: false,
      pontuacaoMaxima: Math.max(1, Number(batchMaxScore) || 30),
      pontuacaoObtida: 0,
      textoBase: "",
      comandoQuestao: "",
      minhaResposta: "",
      banca: batchBanca,
      minLinhas: 20,
      maxLinhas: 30,
      quesitos: [
        {
          id: uuidv4(),
          descricao: line,
          valor_maximo: Math.max(1, Number(batchMaxScore) || 30),
        },
      ],
      dataCriacao: new Date().toISOString(),
      tentativas: [],
    }));
    onSaveBatch(items);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4">
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm"
        onClick={onClose}
      />
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 16 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: 16 }}
        className="relative bg-white w-full max-w-4xl max-h-[92dvh] rounded-2xl shadow-2xl overflow-hidden flex flex-col border border-slate-200"
      >
        {/* Header */}
        <div className="px-5 sm:px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50 shrink-0">
          <div>
            <h3 className="text-lg font-display font-bold text-slate-900">
              {isEditing
                ? "Editar Proposta Discursiva"
                : "Cadastrar Proposta Discursiva"}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Configure os quesitos, critérios da banca e espelho oficial para correção com IA.
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 rounded-xl transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tabs (apenas ao criar) */}
        {!isEditing && onSaveBatch && (
          <div className="px-5 sm:px-6 pt-3 bg-white border-b border-slate-100 flex gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setModeTab("completa")}
              className={`px-4 py-2 text-xs font-bold uppercase tracking-wider rounded-t-xl border-b-2 transition-all ${
                modeTab === "completa"
                  ? "border-blue-600 text-blue-700 bg-blue-50/50"
                  : "border-transparent text-slate-500 hover:text-slate-800"
              }`}
            >
              Proposta Completa (Com Quesitos & Banca)
            </button>
            <button
              type="button"
              onClick={() => setModeTab("lote")}
              className={`px-4 py-2 text-xs font-bold uppercase tracking-wider rounded-t-xl border-b-2 transition-all ${
                modeTab === "lote"
                  ? "border-blue-600 text-blue-700 bg-blue-50/50"
                  : "border-transparent text-slate-500 hover:text-slate-800"
              }`}
            >
              Importar Lista Rápida
            </button>
          </div>
        )}

        {/* Body */}
        <div className="p-5 sm:p-6 overflow-y-auto flex-1 space-y-6 custom-scrollbar bg-slate-50/40">
          {modeTab === "lote" && !isEditing ? (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                    Disciplina (Opcional)
                  </label>
                  <input
                    type="text"
                    list="disciplinas-ver-ai"
                    value={disciplina}
                    onChange={(e) => setDisciplina(e.target.value)}
                    placeholder="Ex: Direito Administrativo"
                    className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl text-base sm:text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                    Banca Padrão
                  </label>
                  <select
                    value={batchBanca}
                    onChange={(e) =>
                      setBatchBanca(e.target.value as DiscursivaBanca)
                    }
                    className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl text-base sm:text-sm text-slate-800 focus:outline-none focus:border-blue-600"
                  >
                    <option value="cebraspe">
                      Cebraspe (Macro + desconto 2*NE/TL)
                    </option>
                    <option value="fgv_fcc">FGV / FCC</option>
                    <option value="personalizado">Personalizado</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                    Nota Máxima Padrão
                  </label>
                  <input
                    type="number"
                    min={1}
                    step="0.5"
                    value={batchMaxScore}
                    onChange={(e) =>
                      setBatchMaxScore(parseFloat(e.target.value) || 30)
                    }
                    className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl text-base sm:text-sm text-slate-800 focus:outline-none focus:border-blue-600"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                  Temas / Tópicos (um por linha)
                </label>
                <textarea
                  value={batchText}
                  onChange={(e) => setBatchText(e.target.value)}
                  className="w-full h-48 p-4 bg-white border border-slate-200 rounded-xl text-base sm:text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 resize-none"
                  placeholder={
                    "Ex:\nPoder de Polícia e seus atributos\nControle de Constitucionalidade no STF\nResponsabilidade Civil do Estado"
                  }
                />
                <p className="text-[11px] text-slate-400 mt-1.5">
                  Você poderá abrir qualquer tópico depois para detalhar os quesitos, anexar o espelho e corrigir folhas manuscritas.
                </p>
              </div>
            </div>
          ) : (
            <>
              {/* 1. Identificação: Tema + Disciplina */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                    Tema / Título da Discursiva *
                  </label>
                  <input
                    type="text"
                    value={tema}
                    onChange={(e) => setTema(e.target.value)}
                    placeholder="Ex: Poder de Polícia, Proporcionalidade e Abuso de Poder"
                    className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl text-base sm:text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5 flex items-center gap-1.5">
                    <BookOpen className="w-3.5 h-3.5 text-blue-600" />
                    Disciplina
                  </label>
                  <input
                    type="text"
                    list="disciplinas-ver-ai"
                    value={disciplina}
                    onChange={(e) => setDisciplina(e.target.value)}
                    placeholder="Ex: Direito Administrativo"
                    className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl text-base sm:text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                  />
                  <datalist id="disciplinas-ver-ai">
                    {disciplinasSugeridas.map((d) => (
                      <option key={d} value={d} />
                    ))}
                  </datalist>
                </div>
              </div>

              {/* 2. Seletor de Banca + Limite de Linhas + Critérios */}
              <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4 shadow-sm">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-800 uppercase tracking-wider">
                  <Scale className="w-4 h-4 text-blue-600" />
                  Banca Examinadora & Regras do Edital
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">
                      Modelo de Correção da Banca
                    </label>
                    <select
                      value={banca}
                      onChange={(e) =>
                        setBanca(e.target.value as DiscursivaBanca)
                      }
                      className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-base sm:text-sm font-semibold text-slate-800 focus:outline-none focus:border-blue-600"
                    >
                      <option value="cebraspe">
                        Cebraspe (Macroestrutura + desconto 2*NE/TL)
                      </option>
                      <option value="fgv_fcc">FGV / FCC</option>
                      <option value="personalizado">Personalizado</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">
                      Mín. de Linhas
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={150}
                      value={minLinhas}
                      onChange={(e) =>
                        setMinLinhas(parseInt(e.target.value, 10) || 1)
                      }
                      className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-base sm:text-sm font-mono font-bold text-slate-800 focus:outline-none focus:border-blue-600"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">
                      Máx. de Linhas
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={200}
                      value={maxLinhas}
                      onChange={(e) =>
                        setMaxLinhas(parseInt(e.target.value, 10) || 30)
                      }
                      className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-base sm:text-sm font-mono font-bold text-slate-800 focus:outline-none focus:border-blue-600"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">
                    Critérios Extras do Edital (Opcional)
                  </label>
                  <input
                    type="text"
                    value={criteriosExtras}
                    onChange={(e) => setCriteriosExtras(e.target.value)}
                    placeholder="Ex: Desconto de 0,50 por linha abaixo do mínimo; apresentação e estrutura textual valem 1,50 pt..."
                    className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-base sm:text-xs text-slate-700 focus:outline-none focus:border-blue-600"
                  />
                </div>
              </div>

              {/* 3. Enunciado / Texto Motivador */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5 flex items-center gap-1.5">
                    <FileText className="w-3.5 h-3.5 text-slate-400" />
                    Texto Motivador / Situação Hipotética
                  </label>
                  <textarea
                    value={textoBase}
                    onChange={(e) => setTextoBase(e.target.value)}
                    placeholder="Cole o texto motivador ou caso prático da questão..."
                    className="w-full h-28 p-3.5 bg-white border border-slate-200 rounded-xl text-base sm:text-xs text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 resize-y"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-blue-600" />
                    Enunciado / Comando Geral
                  </label>
                  <textarea
                    value={comandoQuestao}
                    onChange={(e) => setComandoQuestao(e.target.value)}
                    placeholder="Ex: Em face dessa situação hipotética, redija um texto dissertativo acerca do poder de polícia, abordando necessariamente os aspectos a seguir..."
                    className="w-full h-28 p-3.5 bg-white border border-slate-200 rounded-xl text-base sm:text-xs text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 resize-y"
                  />
                </div>
              </div>

              {/* 4. Lista Dinâmica de Tópicos / Quesitos */}
              <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <ListChecks className="w-4 h-4 text-blue-600" />
                    <span className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                      Tópicos / Quesitos Avaliados pela Banca
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-xs font-bold px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 font-mono">
                      Nota Máxima Total: {somaQuesitos} pts
                    </span>
                    <button
                      type="button"
                      onClick={handleAddQuesito}
                      className="px-3 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-700 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors border border-blue-200/70"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Adicionar Quesito
                    </button>
                  </div>
                </div>

                <div className="space-y-2.5">
                  {quesitos.map((q, index) => (
                    <div
                      key={q.id}
                      className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 bg-slate-50 p-2.5 rounded-xl border border-slate-200/80"
                    >
                      <span className="text-xs font-mono font-bold text-slate-400 px-1.5 shrink-0">
                        #{index + 1}
                      </span>
                      <input
                        type="text"
                        value={q.descricao}
                        onChange={(e) =>
                          handleUpdateQuesito(q.id, "descricao", e.target.value)
                        }
                        placeholder={`Ex: ${index + 1}) Apresentação/estrutura ou descrição do aspecto avaliado...`}
                        className="flex-1 px-3 py-2 bg-white border border-slate-200 rounded-lg text-base sm:text-xs text-slate-800 focus:outline-none focus:border-blue-600"
                      />
                      <div className="flex items-center gap-2 shrink-0">
                        <label className="text-[11px] font-bold text-slate-500">
                          Valor:
                        </label>
                        <input
                          type="number"
                          min={0.1}
                          step="0.25"
                          value={q.valor_maximo}
                          onChange={(e) =>
                            handleUpdateQuesito(
                              q.id,
                              "valor_maximo",
                              parseFloat(e.target.value) || 0
                            )
                          }
                          className="w-24 px-2.5 py-2 bg-white border border-slate-200 rounded-lg text-base sm:text-xs font-mono font-bold text-emerald-700 focus:outline-none focus:border-emerald-500"
                        />
                        <span className="text-[11px] text-slate-400 font-bold">
                          pts
                        </span>
                        <button
                          type="button"
                          onClick={() => handleRemoveQuesito(q.id)}
                          disabled={quesitos.length <= 1}
                          className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg disabled:opacity-30 transition-colors"
                          title="Remover quesito"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* 5. Espelho de Resposta / Gabarito Padrão */}
              <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="text-xs font-bold text-slate-800 uppercase tracking-wider block">
                      Espelho de Resposta / Gabarito Padrão da Banca
                    </span>
                    <span className="text-[11px] text-slate-400">
                      Cole o padrão de resposta oficial ou anexe o PDF/imagem do espelho para extração automática.
                    </span>
                  </div>
                  <label className="cursor-pointer px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold inline-flex items-center gap-2 transition-colors border border-slate-200">
                    {loadingEspelho ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600" />
                        Extraindo Espelho...
                      </>
                    ) : (
                      <>
                        <Upload className="w-3.5 h-3.5 text-blue-600" />
                        Anexar PDF / Imagem
                      </>
                    )}
                    <input
                      type="file"
                      accept="application/pdf,image/jpeg,image/png,image/webp"
                      multiple
                      className="hidden"
                      disabled={loadingEspelho}
                      onChange={handleEspelhoFileUpload}
                    />
                  </label>
                </div>

                {espelhoNomeArquivo && (
                  <div className="text-[11px] font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-1.5 rounded-lg inline-flex items-center gap-1.5">
                    <Check className="w-3.5 h-3.5" />
                    Extraído de: {espelhoNomeArquivo}
                  </div>
                )}

                {espelhoError && (
                  <div className="text-xs text-rose-600 bg-rose-50 border border-rose-100 px-3 py-2 rounded-xl">
                    {espelhoError}
                  </div>
                )}

                <textarea
                  value={espelhoResposta}
                  onChange={(e) => setEspelhoResposta(e.target.value)}
                  placeholder="Cole aqui o padrão de resposta / espelho oficial da banca (jurisprudência, artigos exigidos, conceitos-chave de cada quesito)..."
                  className="w-full h-36 p-3.5 bg-slate-50 border border-slate-200 rounded-xl text-base sm:text-xs text-slate-700 focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 resize-y custom-scrollbar"
                />
              </div>

              {/* 6. Vínculo Opcional com Edital (Flashcards de Erros) */}
              {editais.length > 0 && (
                <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3 shadow-sm">
                  <div className="flex items-center gap-2 text-xs font-bold text-slate-800 uppercase tracking-wider">
                    <Link2 className="w-4 h-4 text-amber-500" />
                    Destino Padrão para "Flashcards de Erros" (Opcional)
                  </div>
                  <p className="text-[11px] text-slate-500">
                    Se não selecionar, os erros enviados irão automaticamente para o seu{" "}
                    <strong className="text-slate-700">Caderno de Discursivas</strong>.
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                    <select
                      value={selEditalId}
                      onChange={(e) => {
                        setSelEditalId(e.target.value);
                        setSelAreaId("");
                        setSelMateriaId("");
                        setSelTopicoId("");
                      }}
                      className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-700 outline-none"
                    >
                      <option value="">Caderno de Discursivas (Automático)</option>
                      {editais.map((ed) => (
                        <option key={ed.id} value={ed.id}>
                          {ed.titulo}
                        </option>
                      ))}
                    </select>

                    {selectedEditalObj && (
                      <select
                        value={selAreaId}
                        onChange={(e) => {
                          setSelAreaId(e.target.value);
                          setSelMateriaId("");
                          setSelTopicoId("");
                        }}
                        className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-700 outline-none"
                      >
                        <option value="">Selecione a Área...</option>
                        {selectedEditalObj.areas.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.area}
                          </option>
                        ))}
                      </select>
                    )}

                    {selectedAreaObj && (
                      <select
                        value={selMateriaId}
                        onChange={(e) => {
                          setSelMateriaId(e.target.value);
                          setSelTopicoId("");
                        }}
                        className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-700 outline-none"
                      >
                        <option value="">Selecione a Matéria...</option>
                        {selectedAreaObj.materias.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.nome}
                          </option>
                        ))}
                      </select>
                    )}

                    {selectedMateriaObj && (
                      <select
                        value={selTopicoId}
                        onChange={(e) => setSelTopicoId(e.target.value)}
                        className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-700 outline-none"
                      >
                        <option value="">Selecione o Tópico...</option>
                        {selectedMateriaObj.topicos.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.titulo}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 sm:px-6 py-4 border-t border-slate-200 bg-white flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl uppercase tracking-wider transition-colors"
          >
            Cancelar
          </button>

          {modeTab === "lote" && !isEditing ? (
            <button
              type="button"
              onClick={handleSubmitBatch}
              disabled={!batchText.trim()}
              className="px-6 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-bold uppercase tracking-wider rounded-xl shadow-md shadow-blue-600/20 transition-all"
            >
              Importar Tópicos
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={() => handleSubmitCompleta(false)}
                disabled={!tema.trim() || loadingEspelho}
                className="px-5 py-2.5 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 text-slate-800 text-xs font-bold uppercase tracking-wider rounded-xl transition-all"
              >
                Salvar Proposta
              </button>
              <button
                type="button"
                onClick={() => handleSubmitCompleta(true)}
                disabled={!tema.trim() || loadingEspelho}
                className="px-6 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-bold uppercase tracking-wider rounded-xl shadow-md shadow-blue-600/20 transition-all flex items-center justify-center gap-2"
              >
                <Sparkles className="w-4 h-4" />
                {isEditing ? "Salvar e Abrir Corretor" : "Salvar e Enviar Resposta"}
              </button>
            </>
          )}
        </div>
      </motion.div>
    </div>
  );
}

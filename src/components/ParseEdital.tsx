import { useState, useMemo, useRef } from "react";
import {
  parseEditalLocal,
  getEditalParseStats,
  convertTextToEditalFormat,
  isPreformattedEditalText,
} from "../services/editalParser";
import { useEdital } from "../store";
import {
  PlusCircle,
  AlertCircle,
  Zap,
  ChevronDown,
  ChevronRight,
  Layers,
  BookOpen,
  ListTree,
  CheckCircle2,
  Eye,
  EyeOff,
  Trash2,
  Wand2,
  RotateCcw,
  Copy,
  Check,
  FileCheck2,
} from "lucide-react";
import { v4 as uuidv4 } from "uuid";

export function ParseEdital({ onSuccess }: { onSuccess: (editalId?: string) => void }) {
  const [text, setText] = useState("");
  const [rawBackupText, setRawBackupText] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [exactEditalMode, setExactEditalMode] = useState(true);
  const [splitBySemicolon, setSplitBySemicolon] = useState(true);
  const [splitSentencesWhenUnnumbered, setSplitSentencesWhenUnnumbered] = useState(true);
  const [showPreview, setShowPreview] = useState(true);
  const [expandedMaterias, setExpandedMaterias] = useState<Record<string, boolean>>({});
  const [convertedNotice, setConvertedNotice] = useState(false);
  const [copiedNotice, setCopiedNotice] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const { addEdital } = useEdital();

  const isFormatted = useMemo(() => isPreformattedEditalText(text), [text]);

  const parseOptions = useMemo(
    () => ({
      exactEditalMode,
      splitBySemicolon,
      splitSentencesWhenUnnumbered,
    }),
    [exactEditalMode, splitBySemicolon, splitSentencesWhenUnnumbered]
  );

  const previewAreas = useMemo(() => {
    if (!text.trim()) return [];
    return parseEditalLocal(text, parseOptions);
  }, [text, parseOptions]);

  const stats = useMemo(() => getEditalParseStats(previewAreas), [previewAreas]);

  const toggleMateriaPreview = (key: string) => {
    setExpandedMaterias((prev) => ({
      ...prev,
      [key]: prev[key] === undefined ? false : !prev[key],
    }));
  };

  const handleConvertText = () => {
    if (!text.trim()) {
      setError("Cole o texto bruto do edital antes de converter.");
      return;
    }
    setError(null);
    const sourceText = rawBackupText && isFormatted ? rawBackupText : text;
    if (!rawBackupText) {
      setRawBackupText(text);
    }
    const converted = convertTextToEditalFormat(sourceText, parseOptions);
    setText(converted);
    setConvertedNotice(true);
    setTimeout(() => setConvertedNotice(false), 4000);
  };

  const handleRestoreOriginal = () => {
    if (rawBackupText !== null) {
      setText(rawBackupText);
      setRawBackupText(null);
      setConvertedNotice(false);
    }
  };

  const handleCopyText = async () => {
    if (!text.trim()) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedNotice(true);
      setTimeout(() => setCopiedNotice(false), 2000);
    } catch {
      // Ignore clipboard errors in restricted contexts
    }
  };

  /**
   * Formats the current cursor line (or all selected lines) inside the textarea
   * so the user can mark any line as [ÁREA], [MATÉRIA], Tópico, Subtópico, or Subitem with 1 tap.
   */
  const applyLineFormat = (
    targetKind: "area" | "materia" | "topico" | "subtopico" | "subitem"
  ) => {
    const el = textareaRef.current;
    if (!el || !text) return;

    const selStart = el.selectionStart ?? 0;
    const selEnd = el.selectionEnd ?? selStart;

    const lineStart = text.lastIndexOf("\n", Math.max(0, selStart - 1)) + 1;
    const nextNewline = text.indexOf("\n", selEnd);
    const lineEnd = nextNewline === -1 ? text.length : nextNewline;

    // If the document wasn't converted yet and user tags a line as [ÁREA] or [MATÉRIA],
    // convert first only if needed? No: keep their exact text and save backup if not saved yet!
    if (!rawBackupText) {
      setRawBackupText(text);
    }

    const selectedBlock = text.slice(lineStart, lineEnd);
    const formattedLines = selectedBlock.split("\n").map((line) => {
      if (!line.trim()) return line;
      const stripped = line
        .trim()
        .replace(
          /^(?:\[(?:[ÁA]REA|MAT[ÉE]RIA|DISCIPLINA|T[ÓO]PICO|SUBT[ÓO]PICO|SUBITEM)\]|#{1,4})\s+/i,
          ""
        )
        .trim();

      switch (targetKind) {
        case "area":
          return `[ÁREA] ${stripped}`;
        case "materia":
          return `[MATÉRIA] ${stripped}`;
        case "topico":
          return stripped;
        case "subtopico":
          return `  ${stripped}`;
        case "subitem":
          return `    ${stripped}`;
      }
    });

    const replacement = formattedLines.join("\n");
    const updated = text.slice(0, lineStart) + replacement + text.slice(lineEnd);
    setText(updated);

    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(lineStart, lineStart + replacement.length);
    });
  };

  const handleParse = () => {
    if (!title.trim() || !text.trim()) {
      setError("Por favor, preencha o título e o texto do edital.");
      return;
    }

    setError(null);
    const areas = parseEditalLocal(text, parseOptions);

    if (areas.length === 0) {
      setError(
        "Não foi possível identificar tópicos válidos no texto informado. Verifique o conteúdo colado."
      );
      return;
    }

    const newId = uuidv4();
    addEdital({
      id: newId,
      titulo: title.trim(),
      areas,
    });
    onSuccess(newId);
  };

  return (
    <div className="flex-1 flex flex-col h-full min-w-0 bg-slate-50 text-slate-800 selection:bg-blue-900/30">
      <header className="px-4 sm:px-8 py-3.5 sm:py-0 sm:h-20 flex items-center justify-between shrink-0 border-b border-slate-200 bg-slate-50/90 backdrop-blur-xl sticky top-0 z-20">
        <div className="flex flex-col min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg sm:text-xl font-display font-bold text-slate-900 tracking-tight leading-tight">
              Verticalização de Edital
            </h2>
            <span className="text-[9px] sm:text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 whitespace-nowrap">
              Versão 1.4
            </span>
          </div>
          <p className="text-[9px] sm:text-[10px] text-blue-800 font-bold uppercase tracking-[0.12em] sm:tracking-[0.2em] mt-1 leading-snug">
            Conversor Fiel ao Edital · Instantâneo e Sem Chave de API
          </p>
        </div>
      </header>

      <div className="flex-1 px-3 sm:px-8 pb-28 sm:pb-32 pt-4 sm:pt-10 overflow-y-auto overflow-x-hidden custom-scrollbar">
        <div className="max-w-4xl mx-auto w-full">
          {error && (
            <div className="bg-rose-500/5 border border-rose-500/20 text-rose-600 px-4 sm:px-6 py-3.5 sm:py-4 rounded-xl sm:rounded-2xl text-xs font-bold tracking-wide flex items-start sm:items-center gap-2.5 sm:gap-3 mb-5 sm:mb-8 animate-in slide-in-from-top-2">
              <AlertCircle className="w-4 h-4 sm:w-5 sm:h-5 flex-shrink-0 mt-0.5 sm:mt-0" />
              <span className="leading-snug">{error}</span>
            </div>
          )}

          <div className="bg-white border border-slate-200 rounded-2xl sm:rounded-[2.5rem] shadow-lg sm:shadow-2xl overflow-hidden">
            <div className="p-4 sm:p-10 space-y-5 sm:space-y-7">
              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-[0.16em] sm:tracking-[0.2em] mb-2.5 sm:mb-4 ml-0.5 sm:ml-1">
                  Título do Plano de Estudo
                </label>
                <input
                  type="text"
                  className="w-full px-4 py-3 sm:px-6 sm:py-4 bg-white shadow-sm border border-slate-300 rounded-xl sm:rounded-2xl focus:bg-slate-50 sm:focus:bg-slate-100 focus:outline-none focus:ring-4 focus:ring-blue-900/10 focus:border-blue-900/40 transition-all text-base sm:text-sm font-bold text-slate-900 placeholder:text-slate-400"
                  placeholder="Ex: Polícia Federal - Agente 2026"
                  value={title}
                  onChange={(e) => {
                    setTitle(e.target.value);
                    if (error) setError(null);
                  }}
                />
              </div>

              {/* Ferramenta Conversora & Modo Fiel ao Edital */}
              <div className="rounded-xl sm:rounded-2xl border border-blue-900/15 bg-gradient-to-br from-blue-50/80 via-indigo-50/40 to-slate-50 p-3.5 sm:p-5 space-y-3.5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start sm:items-center gap-2.5">
                    <div className="w-8 h-8 rounded-xl bg-blue-900 text-white flex items-center justify-center shrink-0 shadow-sm">
                      <FileCheck2 className="w-4 h-4" />
                    </div>
                    <div>
                      <h3 className="text-xs sm:text-sm font-bold text-slate-900 leading-tight">
                        Conversor para Padrão Exato do Edital
                      </h3>
                      <p className="text-[11px] text-slate-600 leading-snug mt-0.5">
                        Limpa quebras de PDF e organiza o texto exatamente item por item conforme o edital oficial.
                      </p>
                    </div>
                  </div>

                  {/* Mode Selector */}
                  <div className="flex items-center p-1 bg-white border border-slate-200 rounded-xl shrink-0 self-start sm:self-auto">
                    <button
                      type="button"
                      onClick={() => setExactEditalMode(true)}
                      className={`px-3 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-wider transition-all ${
                        exactEditalMode
                          ? "bg-blue-900 text-white shadow-sm"
                          : "text-slate-500 hover:text-slate-900"
                      }`}
                      title="Preserva 100% do texto e numeração originais de cada item do edital"
                    >
                      Fiel ao Edital
                    </button>
                    <button
                      type="button"
                      onClick={() => setExactEditalMode(false)}
                      className={`px-3 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-wider transition-all ${
                        !exactEditalMode
                          ? "bg-blue-900 text-white shadow-sm"
                          : "text-slate-500 hover:text-slate-900"
                      }`}
                      title="Subdivide listas internas após dois-pontos (: , ;) em subtópicos extras"
                    >
                      Subdividir
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={handleConvertText}
                    disabled={!text.trim()}
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-blue-900 hover:bg-blue-800 active:scale-[0.99] text-white text-[11px] font-bold uppercase tracking-wider shadow-sm transition-all disabled:opacity-40"
                  >
                    <Wand2 className="w-3.5 h-3.5 shrink-0" />
                    <span>Converter Texto p/ Padrão do Edital</span>
                  </button>

                  {rawBackupText !== null && (
                    <button
                      type="button"
                      onClick={handleRestoreOriginal}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-[11px] font-bold uppercase tracking-wider transition-colors"
                    >
                      <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                      <span>Texto Original</span>
                    </button>
                  )}

                  {text.trim() && (
                    <button
                      type="button"
                      onClick={handleCopyText}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-[11px] font-bold uppercase tracking-wider transition-colors"
                    >
                      {copiedNotice ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          <span className="text-emerald-700">Copiado</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5 shrink-0" />
                          <span>Copiar</span>
                        </>
                      )}
                    </button>
                  )}
                </div>

                {convertedNotice && (
                  <div className="text-[11px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2 flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>
                      Texto convertido para o formato exato do edital! Se quiser ajustar alguma linha, use os botões rápidos abaixo.
                    </span>
                  </div>
                )}
              </div>

              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5 ml-0.5 sm:ml-1">
                  <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-[0.16em] sm:tracking-[0.2em]">
                    Conteúdo Programático {isFormatted ? "(Formato Estruturado)" : "Bruto"}
                  </label>
                  <div className="flex items-center gap-2">
                    {text.trim() && (
                      <button
                        type="button"
                        onClick={() => {
                          setText("");
                          setRawBackupText(null);
                          setConvertedNotice(false);
                          setError(null);
                        }}
                        className="text-[10px] font-bold text-slate-500 hover:text-rose-600 uppercase tracking-wider px-2 py-1 rounded-lg hover:bg-rose-50 transition-colors flex items-center gap-1"
                      >
                        <Trash2 className="w-3 h-3" />
                        Limpar
                      </button>
                    )}
                    <span className="text-[9px] font-bold text-emerald-700 uppercase tracking-wider sm:tracking-widest bg-emerald-50 px-2.5 py-1 rounded-full border border-emerald-200 flex items-center gap-1">
                      <Zap className="w-3 h-3 shrink-0" />
                      <span>100% Offline</span>
                    </span>
                  </div>
                </div>

                {/* Quick Line Formatting Toolbar */}
                {text.trim() && (
                  <div className="mb-2 flex items-center gap-1.5 overflow-x-auto pb-1 hide-scrollbar">
                    <span className="text-[9px] font-bold uppercase tracking-wider text-slate-400 mr-1 shrink-0">
                      Formatar linha:
                    </span>
                    <button
                      type="button"
                      onClick={() => applyLineFormat("area")}
                      className="px-2.5 py-1 rounded-lg text-[10px] font-bold bg-blue-50 text-blue-900 border border-blue-200 hover:bg-blue-100 transition-colors shrink-0"
                      title="Marcar linha selecionada como Área de Conhecimento"
                    >
                      [ÁREA]
                    </button>
                    <button
                      type="button"
                      onClick={() => applyLineFormat("materia")}
                      className="px-2.5 py-1 rounded-lg text-[10px] font-bold bg-indigo-50 text-indigo-900 border border-indigo-200 hover:bg-indigo-100 transition-colors shrink-0"
                      title="Marcar linha selecionada como Matéria / Disciplina"
                    >
                      [MATÉRIA]
                    </button>
                    <button
                      type="button"
                      onClick={() => applyLineFormat("topico")}
                      className="px-2.5 py-1 rounded-lg text-[10px] font-bold bg-slate-100 text-slate-800 border border-slate-200 hover:bg-slate-200 transition-colors shrink-0"
                      title="Definir linha selecionada como Tópico principal"
                    >
                      Tópico
                    </button>
                    <button
                      type="button"
                      onClick={() => applyLineFormat("subtopico")}
                      className="px-2.5 py-1 rounded-lg text-[10px] font-bold bg-slate-100 text-slate-700 border border-slate-200 hover:bg-slate-200 transition-colors shrink-0"
                      title="Recuar linha selecionada como Subtópico (2 espaços)"
                    >
                      ↳ Subtópico
                    </button>
                    <button
                      type="button"
                      onClick={() => applyLineFormat("subitem")}
                      className="px-2.5 py-1 rounded-lg text-[10px] font-bold bg-slate-100 text-slate-600 border border-slate-200 hover:bg-slate-200 transition-colors shrink-0"
                      title="Recuar linha selecionada como Subitem de 3º nível (4 espaços)"
                    >
                      ↳↳ Subitem
                    </button>
                  </div>
                )}

                <textarea
                  ref={textareaRef}
                  className="w-full h-[240px] sm:h-[360px] px-3.5 py-3.5 sm:px-6 sm:py-5 bg-white shadow-sm border border-slate-300 rounded-xl sm:rounded-2xl focus:bg-slate-50 sm:focus:bg-slate-100 focus:outline-none focus:ring-4 focus:ring-blue-900/10 focus:border-blue-900/40 transition-all resize-y font-mono text-base sm:text-[13px] leading-relaxed text-slate-800 placeholder:text-slate-400 custom-scrollbar"
                  placeholder={
                    "Cole o conteúdo programático copiado do PDF do edital e clique em 'Converter Texto p/ Padrão do Edital' para deixá-lo organizado exatamente item por item...\n\nExemplo:\n[ÁREA] CONHECIMENTOS BÁSICOS\n[MATÉRIA] LÍNGUA PORTUGUESA\n1 Compreensão e interpretação de textos de gêneros variados.\n2 Ortografia oficial.\n  2.1 Acentuação gráfica."
                  }
                  value={text}
                  onChange={(e) => {
                    setText(e.target.value);
                    if (error) setError(null);
                  }}
                />

                {/* Algorithm Options */}
                <div className="mt-3.5 sm:mt-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 px-0.5 sm:px-1">
                  <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2.5 sm:gap-5">
                    <label className="inline-flex items-center gap-2.5 cursor-pointer select-none text-xs font-medium text-slate-600 hover:text-slate-900 py-0.5">
                      <input
                        type="checkbox"
                        checked={splitBySemicolon}
                        onChange={(e) => setSplitBySemicolon(e.target.checked)}
                        className="w-4 h-4 rounded border-slate-300 text-blue-900 focus:ring-blue-900/20 shrink-0"
                      />
                      <span>Separar tópicos não numerados por (;)</span>
                    </label>
                    <label className="inline-flex items-center gap-2.5 cursor-pointer select-none text-xs font-medium text-slate-600 hover:text-slate-900 py-0.5">
                      <input
                        type="checkbox"
                        checked={splitSentencesWhenUnnumbered}
                        onChange={(e) => setSplitSentencesWhenUnnumbered(e.target.checked)}
                        className="w-4 h-4 rounded border-slate-300 text-blue-900 focus:ring-blue-900/20 shrink-0"
                      />
                      <span>Quebrar parágrafos sem numeração por frases (.)</span>
                    </label>
                  </div>

                  {previewAreas.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setShowPreview((v) => !v)}
                      className="self-start sm:self-auto text-[11px] font-bold text-blue-800 hover:text-blue-900 uppercase tracking-wider flex items-center gap-1.5 py-1.5 px-2.5 -ml-2.5 sm:ml-0 rounded-lg hover:bg-blue-50 transition-colors"
                    >
                      {showPreview ? (
                        <>
                          <EyeOff className="w-3.5 h-3.5 shrink-0" /> Ocultar Prévia
                        </>
                      ) : (
                        <>
                          <Eye className="w-3.5 h-3.5 shrink-0" /> Ver Prévia ({stats.totalItens} itens)
                        </>
                      )}
                    </button>
                  )}
                </div>
              </div>

              {/* Live Preview */}
              {previewAreas.length > 0 && showPreview && (
                <div className="border border-slate-200 rounded-xl sm:rounded-2xl bg-slate-50/70 overflow-hidden">
                  <div className="px-3.5 py-3 sm:px-5 sm:py-3.5 bg-white border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 sm:gap-3">
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span className="text-[10px] sm:text-[11px] font-bold text-slate-800 uppercase tracking-wider">
                        Pré-visualização ({exactEditalMode ? "Fiel ao Edital" : "Subdividido"})
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 text-[10px] font-bold uppercase tracking-wider">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-full bg-slate-100 text-slate-700">
                        <Layers className="w-3 h-3 shrink-0" /> {stats.areas}{" "}
                        {stats.areas === 1 ? "Área" : "Áreas"}
                      </span>
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-full bg-blue-50 text-blue-800">
                        <BookOpen className="w-3 h-3 shrink-0" /> {stats.materias}{" "}
                        {stats.materias === 1 ? "Matéria" : "Matérias"}
                      </span>
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-full bg-indigo-50 text-indigo-800">
                        <ListTree className="w-3 h-3 shrink-0" /> {stats.topicos} tóp. ·{" "}
                        {stats.subtopicos} sub.
                        {stats.subitens > 0 ? ` · ${stats.subitens} itens` : ""}
                      </span>
                    </div>
                  </div>

                  <div className="max-h-[300px] sm:max-h-[360px] overflow-y-auto p-3 sm:p-5 space-y-3 sm:space-y-4 custom-scrollbar">
                    {previewAreas.map((area, aIdx) => (
                      <div key={area.id} className="space-y-2">
                        <div className="text-[10px] font-extrabold uppercase tracking-[0.14em] sm:tracking-[0.18em] text-blue-900 bg-blue-900/5 border border-blue-900/10 px-2.5 py-1 rounded-lg inline-block max-w-full break-words">
                          {area.area}
                        </div>

                        <div className="space-y-2">
                          {area.materias.map((materia, mIdx) => {
                            const key = `${aIdx}-${mIdx}`;
                            const isExpanded = expandedMaterias[key] ?? true;
                            const subCount = materia.topicos.reduce(
                              (acc, t) => acc + t.subtopicos.length,
                              0
                            );

                            return (
                              <div
                                key={materia.id}
                                className="bg-white border border-slate-200 rounded-xl overflow-hidden"
                              >
                                <button
                                  type="button"
                                  onClick={() => toggleMateriaPreview(key)}
                                  className="w-full px-3 sm:px-4 py-2.5 flex items-start sm:items-center justify-between gap-2 text-left hover:bg-slate-50 transition-colors"
                                >
                                  <div className="flex items-start sm:items-center gap-2 min-w-0">
                                    {isExpanded ? (
                                      <ChevronDown className="w-4 h-4 text-slate-400 shrink-0 mt-0.5 sm:mt-0" />
                                    ) : (
                                      <ChevronRight className="w-4 h-4 text-slate-400 shrink-0 mt-0.5 sm:mt-0" />
                                    )}
                                    <span className="text-xs font-bold text-slate-900 break-words leading-snug">
                                      {materia.nome}
                                    </span>
                                  </div>
                                  <span className="text-[10px] font-semibold text-slate-500 shrink-0 whitespace-nowrap bg-slate-100 px-2 py-0.5 rounded-md">
                                    {materia.topicos.length} tóp.
                                    {subCount > 0 ? ` · ${subCount} sub.` : ""}
                                  </span>
                                </button>

                                {isExpanded && (
                                  <div className="px-3 sm:px-4 pb-3 pt-1.5 border-t border-slate-100 space-y-2">
                                    {materia.topicos.map((topico) => (
                                      <div key={topico.id} className="text-xs">
                                        <div className="font-medium text-slate-800 leading-snug break-words">
                                          {topico.titulo}
                                        </div>
                                        {topico.subtopicos.length > 0 && (
                                          <ul className="mt-1 ml-2.5 sm:ml-4 pl-2.5 sm:pl-3 border-l-2 border-slate-200 space-y-1">
                                            {topico.subtopicos.map((sub) => (
                                              <li
                                                key={sub.id}
                                                className="text-[11px] text-slate-600 leading-snug break-words"
                                              >
                                                <div>{sub.titulo}</div>
                                                {(sub.subitens || []).length > 0 && (
                                                  <ul className="mt-1 ml-2.5 pl-2.5 border-l border-slate-200 space-y-0.5">
                                                    {(sub.subitens || []).map((subitem) => (
                                                      <li
                                                        key={subitem.id}
                                                        className="text-[10px] text-slate-500 leading-snug break-words"
                                                      >
                                                        {subitem.titulo}
                                                      </li>
                                                    ))}
                                                  </ul>
                                                )}
                                              </li>
                                            ))}
                                          </ul>
                                        )}
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="bg-slate-50/60 sm:bg-white shadow-sm p-4 sm:p-8 sm:px-10 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4 sm:gap-6 border-t border-slate-200">
              <div className="flex items-center gap-3 sm:gap-4 text-slate-500">
                <Zap className="w-4 h-4 sm:w-5 sm:h-5 text-blue-800 shrink-0" />
                <p className="text-[10px] font-bold uppercase tracking-wider sm:tracking-widest leading-snug">
                  Verticalização fiel ao texto oficial do edital, sem depender de chave de API.
                </p>
              </div>
              <button
                onClick={handleParse}
                disabled={!title.trim() || !text.trim()}
                className="w-full sm:w-auto bg-blue-900 text-white text-xs font-bold px-6 sm:px-10 py-3.5 sm:py-4 rounded-xl sm:rounded-2xl uppercase tracking-[0.16em] sm:tracking-[0.2em] hover:bg-blue-800 transition-all disabled:opacity-50 flex items-center justify-center gap-3 shadow-lg shadow-blue-900/20 active:scale-[0.98] shrink-0"
              >
                <span>Verticalizar Agora</span>
              </button>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl sm:rounded-[2.5rem] shadow-lg sm:shadow-2xl overflow-hidden mt-5 sm:mt-10">
            <div className="p-5 sm:p-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 sm:gap-6">
              <div className="flex-1">
                <h3 className="text-sm font-bold text-slate-900 mb-1.5 sm:mb-2">
                  Já possui um Código de Importação?
                </h3>
                <p className="text-xs text-slate-500 font-medium leading-relaxed">
                  Insira o código compartilhado por outro usuário (Ex: EDT-xxxx) para importar o
                  Edital e/ou Ciclos de Estudo imediatamente.
                </p>
              </div>
              <button
                onClick={() => {
                  const code = window.prompt("Cole o código de exportação (Ex: EDT-xxxx...):");
                  if (code) {
                    let id = code;
                    let ciclosStr = "";
                    if (code.startsWith("EDT-")) {
                      const withoutPrefix = code.substring(4);
                      const parts = withoutPrefix.split(";;");
                      id = parts[0];
                      if (parts.length > 1) ciclosStr = parts[1];
                    } else if (code.includes(";;")) {
                      const parts = code.split(";;");
                      id = parts[0];
                      ciclosStr = parts[1];
                    }
                    let url = `/?import=${id}`;
                    if (ciclosStr) url += `&ciclos=${ciclosStr}`;
                    window.location.href = url;
                  }
                }}
                className="bg-indigo-50 border border-indigo-200 text-indigo-700 hover:bg-indigo-100 text-xs font-bold px-6 sm:px-8 py-3.5 sm:py-3 rounded-xl uppercase tracking-widest transition-all shadow-sm flex items-center justify-center gap-2 w-full md:w-auto shrink-0"
              >
                <PlusCircle className="w-4 h-4 shrink-0" />
                <span>Importar via Código</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

import { useState, useMemo } from "react";
import { parseEditalLocal, getEditalParseStats } from "../services/editalParser";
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
} from "lucide-react";
import { v4 as uuidv4 } from "uuid";

export function ParseEdital({ onSuccess }: { onSuccess: () => void }) {
  const [text, setText] = useState("");
  const [title, setTitle] = useState("");
  const [splitBySemicolon, setSplitBySemicolon] = useState(true);
  const [splitSentencesWhenUnnumbered, setSplitSentencesWhenUnnumbered] = useState(true);
  const [showPreview, setShowPreview] = useState(true);
  const [expandedMaterias, setExpandedMaterias] = useState<Record<string, boolean>>({});
  const [error, setError] = useState<string | null>(null);
  const { addEdital } = useEdital();

  const previewAreas = useMemo(() => {
    if (!text.trim()) return [];
    return parseEditalLocal(text, {
      splitBySemicolon,
      splitSentencesWhenUnnumbered,
    });
  }, [text, splitBySemicolon, splitSentencesWhenUnnumbered]);

  const stats = useMemo(() => getEditalParseStats(previewAreas), [previewAreas]);

  const toggleMateriaPreview = (key: string) => {
    setExpandedMaterias((prev) => ({
      ...prev,
      [key]: prev[key] === undefined ? false : !prev[key],
    }));
  };

  const handleParse = () => {
    if (!title.trim() || !text.trim()) {
      setError("Por favor, preencha o título e o texto do edital.");
      return;
    }

    setError(null);
    const areas = parseEditalLocal(text, {
      splitBySemicolon,
      splitSentencesWhenUnnumbered,
    });

    if (areas.length === 0) {
      setError("Não foi possível identificar tópicos válidos no texto informado. Verifique o conteúdo colado.");
      return;
    }

    addEdital({
      id: uuidv4(),
      titulo: title.trim(),
      areas,
    });
    onSuccess();
  };

  return (
    <div className="flex-1 flex flex-col h-full bg-slate-50 text-slate-800 selection:bg-blue-900/30">
      <header className="h-20 px-8 flex items-center justify-between shrink-0 border-b border-slate-200 bg-slate-50/50 backdrop-blur-xl sticky top-0 z-30">
        <div className="flex flex-col">
          <div className="flex items-center gap-2.5">
            <h2 className="text-xl font-display font-bold text-slate-900 tracking-tight">
              Verticalização de Edital
            </h2>
            <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
              Versão 1.1
            </span>
          </div>
          <p className="text-[10px] text-blue-800 font-bold uppercase tracking-[0.2em] mt-1">
            Algoritmo Local · Instantâneo e Sem Chave de API
          </p>
        </div>
      </header>

      <div className="flex-1 px-8 pb-32 pt-10 overflow-y-auto custom-scrollbar">
        <div className="max-w-4xl mx-auto">
          {error && (
            <div className="bg-rose-500/5 border border-rose-500/20 text-rose-600 px-6 py-4 rounded-2xl text-xs font-bold uppercase tracking-wide flex items-center gap-3 mb-8 animate-in slide-in-from-top-2">
              <AlertCircle className="w-5 h-5 flex-shrink-0" />
              {error}
            </div>
          )}

          <div className="bg-white border border-slate-200 rounded-[2.5rem] shadow-2xl overflow-hidden">
            <div className="p-10 space-y-8">
              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-[0.2em] mb-4 ml-1">
                  Título do Plano de Estudo
                </label>
                <input
                  type="text"
                  className="w-full px-6 py-4 bg-white shadow-sm border border-slate-300 rounded-2xl focus:bg-slate-100 focus:outline-none focus:ring-4 focus:ring-blue-900/10 focus:border-blue-900/40 transition-all text-sm font-bold text-slate-900 placeholder:text-slate-400"
                  placeholder="Ex: Polícia Federal - Agente 2026"
                  value={title}
                  onChange={(e) => {
                    setTitle(e.target.value);
                    if (error) setError(null);
                  }}
                />
              </div>

              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-4 ml-1">
                  <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-[0.2em]">
                    Conteúdo Programático Bruto
                  </label>
                  <span className="text-[9px] font-bold text-emerald-700 uppercase tracking-widest bg-emerald-50 px-2.5 py-1 rounded-full border border-emerald-200 flex items-center gap-1.5">
                    <Zap className="w-3 h-3" />
                    100% Offline · Sem Limite de API
                  </span>
                </div>
                <textarea
                  className="w-full h-[380px] px-6 py-5 bg-white shadow-sm border border-slate-300 rounded-2xl focus:bg-slate-100 focus:outline-none focus:ring-4 focus:ring-blue-900/10 focus:border-blue-900/40 transition-all resize-none font-mono text-[13px] leading-relaxed text-slate-800 placeholder:text-slate-400 custom-scrollbar"
                  placeholder={
                    "Cole o conteúdo programático diretamente do PDF do edital (Cebraspe, FGV, FCC, Vunesp, etc.)...\n\nExemplo:\nCONHECIMENTOS BÁSICOS\nLÍNGUA PORTUGUESA: 1 Compreensão e interpretação de textos. 2 Ortografia oficial. 2.1 Acentuação gráfica.\nDIREITO ADMINISTRATIVO: 1 Estado, governo e administração pública. 1.1 Conceitos."
                  }
                  value={text}
                  onChange={(e) => {
                    setText(e.target.value);
                    if (error) setError(null);
                  }}
                />

                {/* Algorithm Options */}
                <div className="mt-4 flex flex-wrap items-center justify-between gap-4 px-1">
                  <div className="flex flex-wrap items-center gap-5">
                    <label className="inline-flex items-center gap-2 cursor-pointer select-none text-xs font-medium text-slate-600 hover:text-slate-900">
                      <input
                        type="checkbox"
                        checked={splitBySemicolon}
                        onChange={(e) => setSplitBySemicolon(e.target.checked)}
                        className="rounded border-slate-300 text-blue-900 focus:ring-blue-900/20"
                      />
                      Separar itens por ponto e vírgula (;)
                    </label>
                    <label className="inline-flex items-center gap-2 cursor-pointer select-none text-xs font-medium text-slate-600 hover:text-slate-900">
                      <input
                        type="checkbox"
                        checked={splitSentencesWhenUnnumbered}
                        onChange={(e) => setSplitSentencesWhenUnnumbered(e.target.checked)}
                        className="rounded border-slate-300 text-blue-900 focus:ring-blue-900/20"
                      />
                      Quebrar frases sem numeração (.)
                    </label>
                  </div>

                  {previewAreas.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setShowPreview((v) => !v)}
                      className="text-[11px] font-bold text-blue-800 hover:text-blue-900 uppercase tracking-wider flex items-center gap-1.5"
                    >
                      {showPreview ? (
                        <>
                          <EyeOff className="w-3.5 h-3.5" /> Ocultar Prévia
                        </>
                      ) : (
                        <>
                          <Eye className="w-3.5 h-3.5" /> Ver Prévia ({stats.totalItens} itens)
                        </>
                      )}
                    </button>
                  )}
                </div>
              </div>

              {/* Live Preview */}
              {previewAreas.length > 0 && showPreview && (
                <div className="border border-slate-200 rounded-2xl bg-slate-50/70 overflow-hidden">
                  <div className="px-5 py-3.5 bg-white border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                      <span className="text-[11px] font-bold text-slate-800 uppercase tracking-wider">
                        Pré-visualização da Estrutura Detectada
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-[10px] font-bold uppercase tracking-wider">
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-100 text-slate-700">
                        <Layers className="w-3 h-3" /> {stats.areas}{" "}
                        {stats.areas === 1 ? "Área" : "Áreas"}
                      </span>
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-blue-50 text-blue-800">
                        <BookOpen className="w-3 h-3" /> {stats.materias}{" "}
                        {stats.materias === 1 ? "Matéria" : "Matérias"}
                      </span>
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-800">
                        <ListTree className="w-3 h-3" /> {stats.topicos} Tópicos ·{" "}
                        {stats.subtopicos} Subtópicos
                      </span>
                    </div>
                  </div>

                  <div className="max-h-[340px] overflow-y-auto p-5 space-y-4 custom-scrollbar">
                    {previewAreas.map((area, aIdx) => (
                      <div key={area.id} className="space-y-2.5">
                        <div className="text-[10px] font-extrabold uppercase tracking-[0.18em] text-blue-900 bg-blue-900/5 border border-blue-900/10 px-3 py-1.5 rounded-lg inline-block">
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
                                  className="w-full px-4 py-2.5 flex items-center justify-between text-left hover:bg-slate-50 transition-colors"
                                >
                                  <div className="flex items-center gap-2 min-w-0">
                                    {isExpanded ? (
                                      <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                                    ) : (
                                      <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                                    )}
                                    <span className="text-xs font-bold text-slate-900 truncate">
                                      {materia.nome}
                                    </span>
                                  </div>
                                  <span className="text-[10px] font-semibold text-slate-500 shrink-0 ml-3">
                                    {materia.topicos.length} tóp.
                                    {subCount > 0 ? ` · ${subCount} sub.` : ""}
                                  </span>
                                </button>

                                {isExpanded && (
                                  <div className="px-4 pb-3 pt-1 border-t border-slate-100 space-y-1.5">
                                    {materia.topicos.map((topico) => (
                                      <div key={topico.id} className="text-xs">
                                        <div className="font-medium text-slate-800 leading-snug">
                                          {topico.titulo}
                                        </div>
                                        {topico.subtopicos.length > 0 && (
                                          <ul className="mt-1 ml-4 pl-3 border-l-2 border-slate-200 space-y-1">
                                            {topico.subtopicos.map((sub) => (
                                              <li
                                                key={sub.id}
                                                className="text-[11px] text-slate-600 leading-snug"
                                              >
                                                {sub.titulo}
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

            <div className="bg-white shadow-sm p-8 px-10 flex flex-col sm:flex-row items-center justify-between gap-6 border-t border-slate-200">
              <div className="flex items-center gap-4 text-slate-500">
                <Zap className="w-5 h-5 text-blue-800 shrink-0" />
                <p className="text-[10px] font-bold uppercase tracking-widest leading-tight">
                  Verticalização algorítmica instantânea,
                  <br />
                  sem depender de chave de API externa.
                </p>
              </div>
              <button
                onClick={handleParse}
                disabled={!title.trim() || !text.trim()}
                className="w-full sm:w-auto bg-blue-900 text-white text-xs font-bold px-10 py-4 rounded-2xl uppercase tracking-[0.2em] hover:bg-blue-800 transition-all disabled:opacity-50 flex items-center justify-center gap-3 shadow-lg shadow-blue-900/20 active:scale-95"
              >
                <span>Verticalizar Agora</span>
              </button>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-[2.5rem] shadow-2xl overflow-hidden mt-10">
            <div className="p-10 flex flex-col md:flex-row items-center justify-between gap-6">
              <div className="flex-1">
                <h3 className="text-sm font-bold text-slate-900 mb-2">
                  Já possui um Código de Importação?
                </h3>
                <p className="text-xs text-slate-500 font-medium">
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
                className="bg-indigo-50 border border-indigo-200 text-indigo-700 hover:bg-indigo-100 text-xs font-bold px-8 py-3 rounded-xl uppercase tracking-widest transition-all shadow-sm flex items-center justify-center gap-2 w-full md:w-auto"
              >
                <PlusCircle className="w-4 h-4" />
                Importar via Código
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

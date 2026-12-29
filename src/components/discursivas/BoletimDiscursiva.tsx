import React, { useState, useMemo } from "react";
import {
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Sparkles,
  Copy,
  Check,
  Award,
  BookOpen,
  Layers,
  Cpu,
  ChevronDown,
} from "lucide-react";
import {
  Discursiva,
  DiscursivaEvaluation,
  DiscursivaVinculoEdital,
  Edital,
  ErroMicroestruturaItem,
} from "../../types";

interface BoletimDiscursivaProps {
  discursiva: Discursiva;
  avaliacao: DiscursivaEvaluation;
  totalLinhas: number;
  dataAvaliacao?: string;
  sentFlashcardKeys: string[];
  editais: Edital[];
  onSendToFlashcards: (params: {
    itemKey: string;
    pergunta: string;
    resposta: string;
    destination?: DiscursivaVinculoEdital;
  }) => void;
  onChangeDestination?: (dest: DiscursivaVinculoEdital | undefined) => void;
}

export function BoletimDiscursiva({
  discursiva,
  avaliacao,
  totalLinhas,
  dataAvaliacao,
  sentFlashcardKeys,
  editais,
  onSendToFlashcards,
  onChangeDestination,
}: BoletimDiscursivaProps) {
  const [copiedRewrite, setCopiedRewrite] = useState(false);
  const [showDestPicker, setShowDestPicker] = useState(false);

  const [selEditalId, setSelEditalId] = useState(
    discursiva.vinculoEdital?.editalId || ""
  );
  const [selAreaId, setSelAreaId] = useState(
    discursiva.vinculoEdital?.areaId || ""
  );
  const [selMateriaId, setSelMateriaId] = useState(
    discursiva.vinculoEdital?.materiaId || ""
  );
  const [selTopicoId, setSelTopicoId] = useState(
    discursiva.vinculoEdital?.topicoId || ""
  );

  const notaMaxima =
    avaliacao.nota_maxima || discursiva.pontuacaoMaxima || 100;
  const tl = avaliacao.total_linhas || totalLinhas || 1;
  const ne = avaliacao.erros_microestrutura?.length || 0;

  const destinationLabel = useMemo(() => {
    const v = discursiva.vinculoEdital;
    if (!v) return "Caderno de Discursivas (Automático)";
    const ed = editais.find((e) => e.id === v.editalId);
    const ar = ed?.areas.find((a) => a.id === v.areaId);
    const mat = ar?.materias.find((m) => m.id === v.materiaId);
    const top = mat?.topicos.find((t) => t.id === v.topicoId);
    if (!ed || !mat || !top) return "Caderno de Discursivas (Automático)";
    return `${ed.titulo} › ${mat.nome} › ${top.titulo}`;
  }, [discursiva.vinculoEdital, editais]);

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

  const applyDestination = () => {
    if (selEditalId && selAreaId && selMateriaId && selTopicoId) {
      onChangeDestination?.({
        editalId: selEditalId,
        areaId: selAreaId,
        materiaId: selMateriaId,
        topicoId: selTopicoId,
      });
    } else {
      onChangeDestination?.(undefined);
    }
    setShowDestPicker(false);
  };

  const handleSendMicroError = (err: ErroMicroestruturaItem, idx: number) => {
    const itemKey = `micro-${idx}-L${err.linha}-${err.trecho_errado}`;
    const pergunta = `[Discursiva · ${err.tipo}] Qual a correção na norma culta e a regra aplicável ao trecho manuscrito "${err.trecho_errado}" (Linha ${err.linha})?`;
    const resposta = `✅ Forma correta: "${err.correcao_sugerida}"\n\n📖 Regra / Explicação: ${err.explicacao}\n\n📝 Tema da Discursiva: ${discursiva.topico}`;
    onSendToFlashcards({
      itemKey,
      pergunta,
      resposta,
      destination: discursiva.vinculoEdital,
    });
  };

  const handleSendLacuna = (lacuna: string, idx: number) => {
    const itemKey = `lacuna-${idx}-${lacuna.slice(0, 32)}`;
    const pergunta = `[Discursiva · ${
      discursiva.disciplina || "Conteúdo"
    }] No tema "${discursiva.topico}", como fundamentar o ponto exigido no espelho: "${lacuna}"?`;
    const resposta = `🎯 Ponto exigido pelo espelho da banca:\n${lacuna}\n\n${
      avaliacao.sugestao_reescrita
        ? `💡 Modelo de abordagem nota máxima:\n${avaliacao.sugestao_reescrita}`
        : `Revise este tópico no espelho oficial para garantir pontuação integral.`
    }`;
    onSendToFlashcards({
      itemKey,
      pergunta,
      resposta,
      destination: discursiva.vinculoEdital,
    });
  };

  const getStatusBadge = (status: string) => {
    const s = (status || "").toLowerCase();
    if (s.includes("não") || s.includes("nao") || s.includes("insuficiente")) {
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200">
          <XCircle className="w-3 h-3" /> {status || "Não Atendido"}
        </span>
      );
    }
    if (s.includes("parcial")) {
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200">
          <AlertTriangle className="w-3 h-3" /> {status}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
        <CheckCircle2 className="w-3 h-3" /> {status || "Atendido"}
      </span>
    );
  };

  return (
    <div className="space-y-6">
      {/* 1. Placar Geral da Banca */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm">
          <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400 block">
            Macroestrutura (Conteúdo)
          </span>
          <div className="text-2xl font-display font-bold text-slate-900 mt-1 font-mono">
            {avaliacao.nota_macro.toFixed(2)}
            <span className="text-xs text-slate-400 font-normal">
              {" "}
              / {notaMaxima}
            </span>
          </div>
          <span className="text-[11px] text-slate-500 mt-1 block">
            Soma dos {avaliacao.avaliacao_por_topico?.length || 1} quesitos
          </span>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm">
          <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400 block">
            Desconto Microestrutura
          </span>
          <div className="text-2xl font-display font-bold text-rose-600 mt-1 font-mono">
            - {avaliacao.desconto_micro.toFixed(2)}
          </div>
          <span className="text-[11px] text-slate-500 mt-1 block">
            {ne} erro(s) em {tl} linhas
            {discursiva.banca === "cebraspe" ? ` (2×${ne}/${tl})` : ""}
          </span>
        </div>

        <div className="bg-slate-900 text-white rounded-2xl p-4 shadow-lg relative overflow-hidden">
          <div className="absolute top-0 right-0 w-20 h-20 bg-blue-500 rounded-full blur-2xl opacity-25 -mr-6 -mt-6" />
          <span className="text-[10px] font-bold uppercase tracking-widest text-slate-300 block">
            Nota Final Líquida
          </span>
          <div className="text-2xl font-display font-bold text-emerald-400 mt-1 font-mono">
            {avaliacao.nota_final.toFixed(2)}
            <span className="text-xs text-slate-400 font-normal">
              {" "}
              / {notaMaxima}
            </span>
          </div>
          <span className="text-[11px] text-slate-400 mt-1 block">
            Banca{" "}
            {discursiva.banca === "cebraspe"
              ? "Cebraspe"
              : discursiva.banca === "fgv_fcc"
              ? "FGV / FCC"
              : "Personalizada"}
          </span>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm">
          <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400 block">
            Aproveitamento
          </span>
          <div className="text-2xl font-display font-bold text-blue-700 mt-1 font-mono">
            {avaliacao.percentual_aproveitamento.toFixed(1)}%
          </div>
          <div className="w-full bg-slate-100 h-2 rounded-full mt-2 overflow-hidden">
            <div
              className={`h-2 rounded-full transition-all ${
                avaliacao.percentual_aproveitamento >= 75
                  ? "bg-emerald-500"
                  : avaliacao.percentual_aproveitamento >= 50
                  ? "bg-amber-500"
                  : "bg-rose-500"
              }`}
              style={{
                width: `${Math.min(
                  100,
                  Math.max(0, avaliacao.percentual_aproveitamento)
                )}%`,
              }}
            />
          </div>
        </div>
      </div>

      {/* Barra de Destino dos Flashcards de Erros */}
      <div className="bg-amber-50/70 border border-amber-200/80 rounded-2xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs text-slate-700 min-w-0">
          <Layers className="w-4 h-4 text-amber-600 shrink-0" />
          <span className="truncate">
            Destino de <strong>Flashcards de Erros</strong>:{" "}
            <span className="font-semibold text-slate-900">
              {destinationLabel}
            </span>
          </span>
        </div>
        {editais.length > 0 && onChangeDestination && (
          <button
            type="button"
            onClick={() => setShowDestPicker((v) => !v)}
            className="text-xs font-bold text-blue-700 hover:text-blue-900 inline-flex items-center gap-1 shrink-0"
          >
            Alterar destino <ChevronDown className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {showDestPicker && editais.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3 shadow-sm">
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
            <select
              value={selEditalId}
              onChange={(e) => {
                setSelEditalId(e.target.value);
                setSelAreaId("");
                setSelMateriaId("");
                setSelTopicoId("");
              }}
              className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-700"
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
                className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-700"
              >
                <option value="">Área...</option>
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
                className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-700"
              >
                <option value="">Matéria...</option>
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
                className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-700"
              >
                <option value="">Tópico...</option>
                {selectedMateriaObj.topicos.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.titulo}
                  </option>
                ))}
              </select>
            )}
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowDestPicker(false)}
              className="px-3 py-1.5 text-xs font-bold text-slate-500 hover:bg-slate-100 rounded-lg"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={applyDestination}
              className="px-4 py-1.5 bg-blue-600 text-white text-xs font-bold rounded-lg hover:bg-blue-700"
            >
              Confirmar Destino
            </button>
          </div>
        </div>
      )}

      {/* 2. Avaliação Analítica por Tópico / Quesito */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-4">
        <h4 className="text-sm font-display font-bold text-slate-900 flex items-center gap-2">
          <Award className="w-4 h-4 text-blue-600" />
          Avaliação Analítica por Tópico / Quesito
        </h4>

        <div className="space-y-3">
          {(avaliacao.avaliacao_por_topico || []).map((item, idx) => {
            const pct =
              item.valor_maximo > 0
                ? Math.min(
                    100,
                    Math.round((item.nota_obtida / item.valor_maximo) * 100)
                  )
                : 0;
            return (
              <div
                key={idx}
                className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 space-y-2.5"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="font-semibold text-sm text-slate-900">
                    {item.topico}
                  </div>
                  <div className="flex items-center gap-2.5 shrink-0">
                    {getStatusBadge(item.status)}
                    <span className="font-mono text-xs font-bold px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-slate-800">
                      {item.nota_obtida.toFixed(2)} /{" "}
                      {item.valor_maximo.toFixed(2)} pts
                    </span>
                  </div>
                </div>

                <div className="w-full bg-slate-200/70 h-1.5 rounded-full overflow-hidden">
                  <div
                    className={`h-1.5 rounded-full ${
                      pct >= 80
                        ? "bg-emerald-500"
                        : pct >= 40
                        ? "bg-amber-500"
                        : "bg-rose-500"
                    }`}
                    style={{ width: `${pct}%` }}
                  />
                </div>

                {item.trecho_candidato && item.trecho_candidato !== "—" && (
                  <div className="text-xs text-slate-600 bg-white border-l-2 border-blue-500 px-3 py-2 rounded-r-lg italic">
                    <span className="font-bold not-italic text-slate-500">
                      Trecho avaliado:{" "}
                    </span>
                    "{item.trecho_candidato}"
                  </div>
                )}

                <p className="text-xs text-slate-700 leading-relaxed">
                  <strong className="text-slate-900">Parecer da Banca: </strong>
                  {item.justificativa}
                </p>
              </div>
            );
          })}
        </div>
      </div>

      {/* 3. Tabela de Erros de Microestrutura por Linha */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h4 className="text-sm font-display font-bold text-slate-900 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-500" />
            Microestrutura & Gramática por Linha ({ne})
          </h4>
        </div>

        {ne === 0 ? (
          <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-800 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            Excelente domínio formal! Nenhum desvio gramatical ou ortográfico foi apontado pela banca.
          </div>
        ) : (
          <div className="space-y-2.5">
            {avaliacao.erros_microestrutura.map((err, idx) => {
              const itemKey = `micro-${idx}-L${err.linha}-${err.trecho_errado}`;
              const alreadySent = sentFlashcardKeys.includes(itemKey);
              return (
                <div
                  key={idx}
                  className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
                >
                  <div className="space-y-1.5 flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded-md bg-slate-900 text-white">
                        Linha {err.linha}
                      </span>
                      <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-rose-50 text-rose-700 border border-rose-200">
                        {err.tipo}
                      </span>
                      <span className="text-xs font-mono line-through text-rose-600 bg-rose-50/70 px-1.5 py-0.5 rounded">
                        {err.trecho_errado}
                      </span>
                      <span className="text-xs text-slate-400">→</span>
                      <span className="text-xs font-mono font-bold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200">
                        {err.correcao_sugerida}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      {err.explicacao}
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={alreadySent}
                    onClick={() => handleSendMicroError(err, idx)}
                    className={`px-3 py-2 rounded-xl text-[11px] font-bold inline-flex items-center justify-center gap-1.5 shrink-0 transition-all border ${
                      alreadySent
                        ? "bg-emerald-50 text-emerald-700 border-emerald-200 cursor-default"
                        : "bg-white hover:bg-amber-50 text-slate-700 hover:text-amber-800 border-slate-200 hover:border-amber-300 shadow-xs"
                    }`}
                  >
                    {alreadySent ? (
                      <>
                        <Check className="w-3.5 h-3.5" /> Enviado aos Flashcards
                      </>
                    ) : (
                      <>
                        <Layers className="w-3.5 h-3.5 text-amber-500" /> Enviar
                        para Flashcards de Erros
                      </>
                    )}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 4. Comparativo com Espelho / Gabarito: Pontos Fortes e Lacunas */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Pontos Fortes */}
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-3">
          <h4 className="text-sm font-display font-bold text-slate-900 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-500" />
            Pontos Fortes da Resposta
          </h4>
          {avaliacao.pontos_fortes && avaliacao.pontos_fortes.length > 0 ? (
            <ul className="space-y-2">
              {avaliacao.pontos_fortes.map((pf, i) => (
                <li
                  key={i}
                  className="text-xs text-slate-700 bg-emerald-50/50 border border-emerald-100 rounded-xl p-3 flex items-start gap-2"
                >
                  <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                  <span>{pf}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-slate-400">
              Nenhum destaque adicional registrado.
            </p>
          )}
        </div>

        {/* Lacunas do Gabarito */}
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-3">
          <h4 className="text-sm font-display font-bold text-slate-900 flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-amber-500" />
            Lacunas em Relação ao Gabarito / Espelho
          </h4>
          {avaliacao.lacunas_gabarito &&
          avaliacao.lacunas_gabarito.length > 0 ? (
            <div className="space-y-2.5">
              {avaliacao.lacunas_gabarito.map((lacuna, idx) => {
                const itemKey = `lacuna-${idx}-${lacuna.slice(0, 32)}`;
                const alreadySent = sentFlashcardKeys.includes(itemKey);
                return (
                  <div
                    key={idx}
                    className="p-3 rounded-xl bg-amber-50/40 border border-amber-200/70 space-y-2"
                  >
                    <p className="text-xs text-slate-800 leading-relaxed">
                      {lacuna}
                    </p>
                    <button
                      type="button"
                      disabled={alreadySent}
                      onClick={() => handleSendLacuna(lacuna, idx)}
                      className={`px-3 py-1.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1.5 transition-all border ${
                        alreadySent
                          ? "bg-emerald-50 text-emerald-700 border-emerald-200 cursor-default"
                          : "bg-white hover:bg-amber-100/70 text-amber-800 border-amber-300"
                      }`}
                    >
                      {alreadySent ? (
                        <>
                          <Check className="w-3 h-3" /> Enviado aos Flashcards
                        </>
                      ) : (
                        <>
                          <Layers className="w-3 h-3" /> Enviar para Flashcards
                          de Erros
                        </>
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="text-xs text-emerald-700 bg-emerald-50 border border-emerald-100 p-3 rounded-xl">
              Todos os pontos centrais do espelho foram contemplados!
            </p>
          )}
        </div>
      </div>

      {/* 5. Sugestão de Reescrita Nota Máxima */}
      {avaliacao.sugestao_reescrita && (
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-sm font-display font-bold text-slate-900 flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-blue-600" />
              Sugestão de Reescrita (Padrão Nota Máxima)
            </h4>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(avaliacao.sugestao_reescrita);
                setCopiedRewrite(true);
                setTimeout(() => setCopiedRewrite(false), 2000);
              }}
              className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
            >
              {copiedRewrite ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600" /> Copiado
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" /> Copiar Modelo
                </>
              )}
            </button>
          </div>
          <div className="p-4 rounded-xl bg-blue-50/40 border border-blue-100 text-xs sm:text-sm text-slate-800 leading-relaxed whitespace-pre-line font-serif">
            {avaliacao.sugestao_reescrita}
          </div>
        </div>
      )}

      {/* Rodapé Discreto com provider_used */}
      <div className="pt-2 border-t border-slate-200/80 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
        <span className="inline-flex items-center gap-1.5 font-mono">
          <Cpu className="w-3.5 h-3.5" />
          Provedor utilizado: {avaliacao.provider_used || "cascata-ver-ai"}
        </span>
        {dataAvaliacao && (
          <span>
            Avaliado em {new Date(dataAvaliacao).toLocaleString("pt-BR")} ·{" "}
            {tl} linhas contabilizadas
          </span>
        )}
      </div>
    </div>
  );
}

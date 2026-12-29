import React, { useState, useMemo } from "react";
import { useEdital } from "../store";
import { AnimatePresence } from "framer-motion";
import {
  PenTool,
  Plus,
  FileText,
  CheckCircle2,
  Circle,
  TrendingUp,
  Calendar,
  Trash2,
  Edit2,
  BarChart,
  Sparkles,
  History,
  BookOpen,
} from "lucide-react";
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip as RechartsTooltip,
  ResponsiveContainer,
} from "recharts";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { Discursiva } from "../types";
import { PropostaModal } from "./discursivas/PropostaModal";
import { CorretorWorkspaceModal } from "./discursivas/CorretorWorkspaceModal";

export function DiscursivasView() {
  const {
    discursivas,
    editais,
    addDiscursiva,
    updateDiscursiva,
    deleteDiscursiva,
    toggleDiscursiva,
    sendDiscursivaErrorToFlashcards,
  } = useEdital();

  const [showPropostaModal, setShowPropostaModal] = useState(false);
  const [editingProposta, setEditingProposta] = useState<Discursiva | null>(
    null
  );
  const [activeWorkspaceId, setActiveWorkspaceId] = useState<string | null>(
    null
  );

  // Sempre lê a versão mais atualizada da discursiva selecionada a partir do store
  const activeDiscursiva = useMemo(
    () => discursivas.find((d) => d.id === activeWorkspaceId) || null,
    [discursivas, activeWorkspaceId]
  );

  const concluidas = discursivas.filter((d) => d.concluido).length;
  const total = discursivas.length;

  // Alimenta o gráfico "Evolução das Notas (%)" tanto com histórico de tentativas IA quanto com discursivas concluídas manualmente
  const chartData = useMemo(() => {
    const points: { timestamp: number; data: string; nota: number; topico: string }[] = [];

    discursivas.forEach((d) => {
      if (d.tentativas && d.tentativas.length > 0) {
        d.tentativas.forEach((t, idx) => {
          const ts = new Date(t.data).getTime();
          if (!Number.isNaN(ts)) {
            const attemptNum = d.tentativas!.length - idx;
            points.push({
              timestamp: ts,
              data: format(new Date(t.data), "dd/MM", { locale: ptBR }),
              nota: t.avaliacao.percentual_aproveitamento,
              topico:
                d.tentativas!.length > 1
                  ? `${d.topico} (Tentativa #${attemptNum})`
                  : d.topico,
            });
          }
        });
      } else if (d.concluido && d.dataConclusao) {
        const ts = new Date(d.dataConclusao).getTime();
        if (!Number.isNaN(ts)) {
          points.push({
            timestamp: ts,
            data: format(new Date(d.dataConclusao), "dd/MM", { locale: ptBR }),
            nota: (d.pontuacaoObtida / (d.pontuacaoMaxima || 1)) * 100,
            topico: d.topico,
          });
        }
      }
    });

    return points.sort((a, b) => a.timestamp - b.timestamp);
  }, [discursivas]);

  const CustomTooltip = ({ active, payload, label }: any) => {
    if (active && payload && payload.length) {
      return (
        <div className="bg-slate-900 text-white text-xs p-3 rounded-lg shadow-xl border border-slate-800 max-w-[220px]">
          <p className="font-bold mb-1">{label}</p>
          <p className="text-blue-400 mb-1 line-clamp-2">
            {payload[0].payload.topico}
          </p>
          <p className="text-emerald-400 font-mono">
            Nota: {Number(payload[0].value).toFixed(1)}%
          </p>
        </div>
      );
    }
    return null;
  };

  const handleOpenCreateModal = () => {
    setEditingProposta(null);
    setShowPropostaModal(true);
  };

  const handleOpenEditProposta = (d: Discursiva) => {
    setEditingProposta(d);
    setShowPropostaModal(true);
  };

  const handleSaveSingleProposta = (
    saved: Discursiva,
    openCorretorAfterSave?: boolean
  ) => {
    const exists = discursivas.some((item) => item.id === saved.id);
    if (exists) {
      updateDiscursiva(saved);
    } else {
      addDiscursiva(saved);
    }
    setShowPropostaModal(false);
    setEditingProposta(null);
    if (openCorretorAfterSave) {
      setActiveWorkspaceId(saved.id);
    }
  };

  const handleSaveBatchPropostas = (items: Discursiva[]) => {
    items.forEach((item) => addDiscursiva(item));
    setShowPropostaModal(false);
    setEditingProposta(null);
  };

  const formatBancaShort = (banca?: string) => {
    if (banca === "fgv_fcc") return "FGV / FCC";
    if (banca === "personalizado") return "Personalizado";
    if (banca === "cebraspe") return "Cebraspe";
    return null;
  };

  return (
    <div className="flex-1 flex flex-col h-full bg-slate-50 overflow-y-auto custom-scrollbar p-4 sm:p-8">
      <div className="max-w-7xl w-full mx-auto space-y-6">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          <div>
            <h2 className="text-2xl font-display font-bold text-slate-900 tracking-tight">
              Mapa da Discursiva
            </h2>
            <p className="text-sm text-slate-500">
              Cadastre propostas, transcreva folhas manuscritas e corrija com rigor de banca examinadora.
            </p>
          </div>
          <button
            onClick={handleOpenCreateModal}
            className="w-full sm:w-auto bg-blue-600 hover:bg-blue-700 text-white px-5 py-2.5 rounded-xl text-sm font-bold shadow-md shadow-blue-600/20 transition-all flex items-center justify-center gap-2"
          >
            <Plus className="w-4 h-4" />
            Adicionar Tópicos
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-4">
            {discursivas.length === 0 ? (
              <div className="bg-slate-50 border border-slate-200 border-dashed rounded-2xl p-12 text-center">
                <div className="w-16 h-16 bg-blue-100 text-blue-600 rounded-2xl flex items-center justify-center mx-auto mb-4">
                  <PenTool className="w-8 h-8" />
                </div>
                <h3 className="text-lg font-bold text-slate-900 mb-2">
                  Nenhuma Discursiva
                </h3>
                <p className="text-slate-500 mb-6 max-w-md mx-auto">
                  Adicione propostas discursivas com quesitos e espelho da banca para corrigir folhas manuscritas com IA e acompanhar sua evolução.
                </p>
                <button
                  onClick={handleOpenCreateModal}
                  className="bg-white border border-slate-200 hover:border-blue-600 hover:text-blue-600 text-slate-700 px-6 py-2.5 rounded-xl text-sm font-bold transition-all inline-flex items-center gap-2 shadow-sm"
                >
                  <Plus className="w-4 h-4" />
                  Adicionar Tópicos
                </button>
              </div>
            ) : (
              <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
                <div className="divide-y divide-slate-100">
                  {discursivas.map((d) => {
                    const numTentativas = d.tentativas?.length || 0;
                    const bancaTag = formatBancaShort(d.banca);
                    const pct =
                      d.pontuacaoMaxima > 0
                        ? Math.round(
                            (d.pontuacaoObtida / d.pontuacaoMaxima) * 100
                          )
                        : 0;

                    return (
                      <div
                        key={d.id}
                        className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-4 hover:bg-slate-50/80 transition-colors group"
                      >
                        <div className="flex items-start gap-3.5 flex-1 min-w-0">
                          <button
                            onClick={() => toggleDiscursiva(d.id)}
                            className="mt-0.5 text-slate-300 hover:text-emerald-500 flex-shrink-0"
                            title={
                              d.concluido
                                ? "Marcar como pendente"
                                : "Marcar como concluída"
                            }
                          >
                            {d.concluido ? (
                              <CheckCircle2 className="w-5 h-5 text-emerald-500" />
                            ) : (
                              <Circle className="w-5 h-5" />
                            )}
                          </button>

                          <div
                            className="flex-1 min-w-0 cursor-pointer"
                            onClick={() => setActiveWorkspaceId(d.id)}
                          >
                            <h4
                              className={`text-sm font-semibold transition-colors ${
                                d.concluido
                                  ? "text-slate-700"
                                  : "text-slate-900 group-hover:text-blue-700"
                              }`}
                            >
                              {d.topico}
                            </h4>

                            <div className="flex flex-wrap items-center gap-2 mt-2">
                              {d.disciplina && (
                                <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 border border-slate-200/80">
                                  <BookOpen className="w-3 h-3 text-slate-400" />
                                  {d.disciplina}
                                </span>
                              )}

                              {bancaTag && (
                                <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-blue-50 text-blue-800 border border-blue-100">
                                  {bancaTag}
                                </span>
                              )}

                              {d.concluido && (
                                <span className="text-xs font-bold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-md border border-emerald-200 font-mono">
                                  Nota: {Number(d.pontuacaoObtida).toFixed(2)} /{" "}
                                  {d.pontuacaoMaxima} ({pct}%)
                                </span>
                              )}

                              {numTentativas > 0 && (
                                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 bg-slate-100 px-2 py-0.5 rounded-md">
                                  <History className="w-3 h-3" />
                                  {numTentativas}{" "}
                                  {numTentativas === 1
                                    ? "correção"
                                    : "correções"}
                                </span>
                              )}

                              {d.dataConclusao && (
                                <span className="inline-flex items-center gap-1 text-xs text-slate-400">
                                  <Calendar className="w-3 h-3" />
                                  {format(
                                    new Date(d.dataConclusao),
                                    "dd MMM, yyyy",
                                    { locale: ptBR }
                                  )}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center justify-end gap-1.5 pl-8 sm:pl-0 shrink-0">
                          <button
                            onClick={() => setActiveWorkspaceId(d.id)}
                            className="px-3 py-1.5 bg-blue-50 hover:bg-blue-600 text-blue-700 hover:text-white rounded-xl text-xs font-bold transition-all inline-flex items-center gap-1.5 border border-blue-200/80 hover:border-blue-600"
                            title="Abrir Corretor de Manuscrito com IA e Boletins"
                          >
                            <Sparkles className="w-3.5 h-3.5" />
                            {numTentativas > 0 ? "Ver Boletim / Corrigir" : "Corrigir com IA"}
                          </button>

                          <button
                            onClick={() => handleOpenEditProposta(d)}
                            className="p-2 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                            title="Editar Proposta, Quesitos e Espelho"
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>

                          <button
                            onClick={() => {
                              if (
                                window.confirm("Deseja remover esta discursiva?")
                              ) {
                                deleteDiscursiva(d.id);
                              }
                            }}
                            className="p-2 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                            title="Excluir"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Coluna Direita Preservada Integralmente: Gráfico Evolução das Notas (%) + Card Resumo */}
          <div className="space-y-6">
            <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm">
              <h3 className="text-sm font-bold text-slate-900 mb-6 flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-emerald-500" />
                Evolução das Notas (%)
              </h3>
              <div className="h-48 w-full">
                {chartData.length >= 2 ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={chartData}>
                      <defs>
                        <linearGradient
                          id="colorNota"
                          x1="0"
                          y1="0"
                          x2="0"
                          y2="1"
                        >
                          <stop
                            offset="5%"
                            stopColor="#3b82f6"
                            stopOpacity={0.3}
                          />
                          <stop
                            offset="95%"
                            stopColor="#3b82f6"
                            stopOpacity={0}
                          />
                        </linearGradient>
                      </defs>
                      <CartesianGrid
                        strokeDasharray="3 3"
                        vertical={false}
                        stroke="#f1f5f9"
                      />
                      <XAxis
                        dataKey="data"
                        axisLine={false}
                        tickLine={false}
                        tick={{ fontSize: 10, fill: "#94a3b8" }}
                        dy={10}
                      />
                      <YAxis
                        axisLine={false}
                        tickLine={false}
                        tick={{ fontSize: 10, fill: "#94a3b8" }}
                        dx={-10}
                        domain={[0, 100]}
                      />
                      <RechartsTooltip content={<CustomTooltip />} />
                      <Area
                        type="monotone"
                        dataKey="nota"
                        stroke="#3b82f6"
                        strokeWidth={3}
                        fillOpacity={1}
                        fill="url(#colorNota)"
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="h-full flex flex-col items-center justify-center text-slate-400 text-sm text-center">
                    <BarChart className="w-8 h-8 mb-2 opacity-20" />
                    <p>
                      Conclua pelo menos 2 discursivas
                      <br />
                      para ver o gráfico.
                    </p>
                  </div>
                )}
              </div>
            </div>

            <div className="bg-slate-900 rounded-2xl p-6 text-white shadow-xl relative overflow-hidden">
              <div className="absolute top-0 right-0 w-32 h-32 bg-blue-500 rounded-full blur-[80px] opacity-20 -mr-10 -mt-10"></div>
              <h3 className="text-sm font-bold text-slate-300 mb-1">Resumo</h3>
              <div className="text-3xl font-bold mb-4">
                {concluidas}{" "}
                <span className="text-slate-500 text-lg">/ {total}</span>
              </div>
              <div className="w-full bg-slate-800 rounded-full h-2 mb-2 overflow-hidden">
                <div
                  className="bg-emerald-500 h-2 rounded-full transition-all duration-1000"
                  style={{
                    width: `${total > 0 ? (concluidas / total) * 100 : 0}%`,
                  }}
                ></div>
              </div>
              <div className="text-xs text-slate-400 text-right">
                {total > 0 ? Math.round((concluidas / total) * 100) : 0}% de
                progresso
              </div>
            </div>
          </div>
        </div>
      </div>

      <AnimatePresence>
        {showPropostaModal && (
          <PropostaModal
            initialDiscursiva={editingProposta}
            editais={editais}
            onClose={() => {
              setShowPropostaModal(false);
              setEditingProposta(null);
            }}
            onSaveSingle={handleSaveSingleProposta}
            onSaveBatch={handleSaveBatchPropostas}
          />
        )}

        {activeDiscursiva && !showPropostaModal && (
          <CorretorWorkspaceModal
            discursiva={activeDiscursiva}
            editais={editais}
            onClose={() => setActiveWorkspaceId(null)}
            onEditProposta={() => handleOpenEditProposta(activeDiscursiva)}
            onUpdateDiscursiva={updateDiscursiva}
            onSendErrorToFlashcards={sendDiscursivaErrorToFlashcards}
          />
        )}
      </AnimatePresence>
    </div>
  );
}

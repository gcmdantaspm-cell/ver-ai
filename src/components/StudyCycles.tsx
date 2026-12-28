import { useState, useEffect } from "react";
import { useEdital } from "../store";
import { StudyCycle, StudyCycleItem, Edital } from "../types";
import { v4 as uuidv4 } from "uuid";
import { motion, AnimatePresence } from "motion/react";
import { DragDropContext, Droppable, Draggable, DropResult } from "@hello-pangea/dnd";
import {  
  Plus, 
  Trash2, 
  CheckCircle2, 
  Circle, 
  Download, 
  Sparkles, 
  Clock, 
  Loader2,
  ChevronRight,
  BookOpen,
  History,
  Target,
  Edit2,
  Check,
  X,
  PlusCircle,
  FileSpreadsheet,
  Cloud,
  Layers
, Pin } from "lucide-react";
import * as XLSX from "xlsx";
import {
  generateStudyCycleLocal,
  estimateSubjectParamsFromEdital,
  StudyCycleSubjectInput,
} from "../services/studyCycleGenerator";

import { GoogleAuthProvider, signInWithPopup } from 'firebase/auth';
import { auth } from '../firebase';

export function StudyCycles({ 
  customEditais, 
  customCiclos, 
  isManagedMode = false 
}: { 
  customEditais?: Edital[], 
  customCiclos?: StudyCycle[], 
  isManagedMode?: boolean 
} = {}) {
  const { editais: storeEditais, managedEditais, ciclos: storeCiclos, managedCiclos, addCiclo, deleteCiclo, updateCiclo, toggleCicloItem, pinnedEditalId, setPinnedEditalId } = useEdital();
  const editais = customEditais || [...storeEditais, ...managedEditais];
  const ciclos = customCiclos || [...storeCiclos, ...managedCiclos];
  
  const [isGenerating, setIsGenerating] = useState(false);
  const [selectedEditalId, setSelectedEditalId] = useState<string>("");
  const [filterEditalId, setFilterEditalId] = useState<string>(pinnedEditalId || "all");

  useEffect(() => {
    if (pinnedEditalId) {
      setFilterEditalId(pinnedEditalId);
    }
  }, [pinnedEditalId]);
  
  // Auto-select edital if customEditais is exactly 1
  useEffect(() => {
    if (customEditais && customEditais.length === 1 && selectedEditalId !== customEditais[0].id) {
      setSelectedEditalId(customEditais[0].id);
      setSubjectsParams(estimateSubjectParamsFromEdital(customEditais[0]));
    }
  }, [customEditais, selectedEditalId]);

  const [showNewCycleModal, setShowNewCycleModal] = useState(false);
  
  // Mathematical Cycle Params
  const [weeklyHours, setWeeklyHours] = useState<number>(30);
  const [cycleHours, setCycleHours] = useState<number>(10);
  const [numCycles, setNumCycles] = useState<number>(3);
  const [subjectsParams, setSubjectsParams] = useState<StudyCycleSubjectInput[]>([]);

  // Editing states
  const [editingCycleId, setEditingCycleId] = useState<string | null>(null);
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState("");
  const [editDuration, setEditDuration] = useState<number>(0);
  const [editCycleTarget, setEditCycleTarget] = useState<number>(0);
  
  const [isUploadingDrive, setIsUploadingDrive] = useState(false);

  const safeConfirm = (msg: string) => {
    try {
      if (window.self !== window.top) {
         return true; 
      }
      return window.confirm(msg);
    } catch (e) {
      return true;
    }
  };

  const handleEditalSelect = (editalId: string) => {
    setSelectedEditalId(editalId);
    if (!editalId) {
      setSubjectsParams([]);
      return;
    }
    const edital = editais.find(e => e.id === editalId);
    if (edital) {
      setSubjectsParams(estimateSubjectParamsFromEdital(edital));
    }
  };

  const handleApplyEqualWeights = () => {
    setSubjectsParams(prev => prev.map(s => ({ ...s, questoes: 10, peso: 1, tempoManual: 0 })));
  };

  const handleApplyEditalWeights = () => {
    const edital = editais.find(e => e.id === selectedEditalId);
    if (edital) {
      setSubjectsParams(estimateSubjectParamsFromEdital(edital));
    }
  };

  const handleUpdateSubjectParam = (index: number, field: 'questoes' | 'peso' | 'tempoManual', value: number) => {
    setSubjectsParams(prev => {
      const newParams = [...prev];
      newParams[index] = { ...newParams[index], [field]: value };
      return newParams;
    });
  };

  const handleUpdateSubjectParamsMultiple = (index: number, updates: Partial<{questoes: number, peso: number, tempoManual: number}>) => {
    setSubjectsParams(prev => {
      const newParams = [...prev];
      newParams[index] = { ...newParams[index], ...updates };
      return newParams;
    });
  };

  const handleUpdateSubjectNameParam = (index: number, name: string) => {
    const newParams = [...subjectsParams];
    newParams[index] = { ...newParams[index], nome: name };
    setSubjectsParams(newParams);
  };

  const handleRemoveSubjectParam = (index: number) => {
    setSubjectsParams(prev => prev.filter((_, i) => i !== index));
  };

  const handleAddSubjectParam = () => {
    setSubjectsParams(prev => [...prev, { nome: "Nova Matéria", questoes: 10, peso: 1, tempoManual: 0 }]);
  };

  const handleGenerateAutomatic = () => {
    if (!selectedEditalId) return;
    const edital = editais.find(e => e.id === selectedEditalId);
    if (!edital) return;

    setIsGenerating(true);
    try {
      const safeNumCycles = Math.max(1, numCycles || 1);
      const safeCycleHours = Math.max(1, cycleHours || 10);
      const result = generateStudyCycleLocal(edital.titulo, subjectsParams.map(s => s.nome), {
        weeklyHours: weeklyHours,
        cycleHours: safeCycleHours,
        numCycles: safeNumCycles,
        subjectsInfo: subjectsParams
      });
      
      const generatedCycles: StudyCycle[] = result.map((cycleData, idx: number) => {
        const newItems: StudyCycleItem[] = cycleData.items.map((item) => ({
          id: uuidv4(),
          materiaId: uuidv4(),
          materiaNome: item.materiaNome,
          duracao: item.duracao,
          concluido: false
        }));

        return {
          id: uuidv4(),
          editalId: edital.id,
          userId: isManagedMode ? edital.userId : undefined,
          managedBy: isManagedMode ? auth.currentUser?.uid : undefined,
          nome: cycleData.nome || `Ciclo ${idx + 1} - ${edital.titulo}`,
          items: newItems,
          created_at: new Date().toISOString(),
          targetMinutes: safeCycleHours * 60,
          ordem: idx
        };
      });

      generatedCycles.forEach(c => addCiclo(c));
      setShowNewCycleModal(false);
    } catch (error: any) {
      console.error(error);
      alert(`Erro ao gerar ciclo: ${error.message || String(error)}`);
    } finally {
      setIsGenerating(false);
    }
  };

  const handleAddManualCycle = () => {
    let edital = undefined;
    if (isManagedMode && selectedEditalId) {
      edital = editais.find(e => e.id === selectedEditalId);
    }
    
    const totalMinutesAllCycles = numCycles * cycleHours * 60;
    const totalPoints = subjectsParams.reduce((acc, s) => acc + (s.questoes * s.peso), 0);

    const newCycle: StudyCycle = {
      id: uuidv4(),
      editalId: selectedEditalId || "",
      userId: isManagedMode && edital ? edital.userId : undefined,
      managedBy: isManagedMode ? auth.currentUser?.uid : undefined,
      nome: `Novo Ciclo ${ciclos.length + 1}`,
      items: subjectsParams.map(s => {
        const proportion = totalPoints > 0 ? (s.questoes * s.peso) / totalPoints : 0;
        let calcTotalMins = Math.max(30, Math.round(proportion * totalMinutesAllCycles));
        calcTotalMins = Math.max(30, Math.round(calcTotalMins / 5) * 5);
        const calcPerCycle = Math.round(calcTotalMins / (numCycles || 1));
        
        return {
          id: uuidv4(),
          materiaId: uuidv4(),
          materiaNome: s.nome,
          duracao: s.tempoManual || calcPerCycle || 60,
          concluido: false
        };
      }),
      created_at: new Date().toISOString(),
      targetMinutes: cycleHours * 60
    };
    addCiclo(newCycle);
    setEditingCycleId(newCycle.id);
    setEditValue(newCycle.nome);
    setShowNewCycleModal(false);
  };

  const handleAddSubject = (cicloId: string) => {
    const ciclo = ciclos.find(c => c.id === cicloId);
    if (!ciclo) return;

    const newItem: StudyCycleItem = {
      id: uuidv4(),
      materiaId: uuidv4(),
      materiaNome: "Nova Matéria",
      duracao: 60,
      concluido: false
    };

    const updatedCiclo = {
      ...ciclo,
      items: [...ciclo.items, newItem]
    };
    updateCiclo(updatedCiclo);
    setEditingItemId(newItem.id);
    setEditValue(newItem.materiaNome);
    setEditDuration(newItem.duracao);
  };

  const handleRemoveSubject = (cicloId: string, itemId: string) => {
    const ciclo = ciclos.find(c => c.id === cicloId);
    if (!ciclo) return;

    const updatedCiclo = {
      ...ciclo,
      items: ciclo.items.filter(i => i.id !== itemId)
    };
    updateCiclo(updatedCiclo);
  };

  const saveCycleTitle = (cicloId: string) => {
    const ciclo = ciclos.find(c => c.id === cicloId);
    if (ciclo && editValue.trim()) {
      updateCiclo({ ...ciclo, nome: editValue.trim(), targetMinutes: editCycleTarget > 0 ? editCycleTarget : undefined });
    }
    setEditingCycleId(null);
  };

  const saveSubjectEdit = (cicloId: string, itemId: string) => {
    const ciclo = ciclos.find(c => c.id === cicloId);
    if (ciclo) {
      const newItems = ciclo.items.map(item => {
        if (item.id === itemId) {
          return { ...item, materiaNome: editValue.trim() || item.materiaNome, duracao: editDuration };
        }
        return item;
      });
      updateCiclo({ ...ciclo, items: newItems });
    }
    setEditingItemId(null);
  };

  const downloadExcel = (ciclo: StudyCycle) => {
    const data = ciclo.items.map((item, index) => ({
      "Ordem": index + 1,
      "Matéria": item.materiaNome,
      "Duração (min)": item.duracao,
      "Concluido": item.concluido ? "SIM" : "NÃO"
    }));

    const ws = XLSX.utils.json_to_sheet(data);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Ciclo");
    XLSX.writeFile(wb, `${ciclo.nome.replace(/\//g, '-')}.xlsx`);
  };

  const downloadAllCycles = () => {
    if (ciclos.length === 0) return;
    const wb = XLSX.utils.book_new();
    
    ciclos.forEach(ciclo => {
      const data = ciclo.items.map((item, index) => ({
        "Ordem": index + 1,
        "Matéria": item.materiaNome,
        "Duração (min)": item.duracao,
        "Concluido": item.concluido ? "SIM" : "NÃO"
      }));
      const ws = XLSX.utils.json_to_sheet(data);
      XLSX.utils.book_append_sheet(wb, ws, (ciclo.nome.substring(0, 31)).replace(/[\\\/\?\*\[\]]/g, '')); // excel sheet limit 31 chars
    });

    XLSX.writeFile(wb, `Todos_os_Ciclos_${new Date().toLocaleDateString()}.xlsx`);
  };

  const saveToGoogleDrive = async () => {
    if (ciclos.length === 0) return;
    
    setIsUploadingDrive(true);
    try {
      const provider = new GoogleAuthProvider();
      provider.addScope('https://www.googleapis.com/auth/drive.file');
      provider.setCustomParameters({
        prompt: 'consent'
      });
      
      const result = await signInWithPopup(auth, provider);
      const credential = GoogleAuthProvider.credentialFromResult(result);
      
      if (!credential || !credential.accessToken) {
        throw new Error("Não foi possível obter a permissão do Google Drive.");
      }
      
      const token = credential.accessToken;
      
      const wb = XLSX.utils.book_new();
      
      ciclos.forEach(ciclo => {
        const data = ciclo.items.map((item, index) => ({
          "Ordem": index + 1,
          "Matéria": item.materiaNome,
          "Duração (min)": item.duracao,
          "Concluido": item.concluido ? "SIM" : "NÃO"
        }));
        const ws = XLSX.utils.json_to_sheet(data);
        XLSX.utils.book_append_sheet(wb, ws, (ciclo.nome.substring(0, 31)).replace(/[\\\/\?\*\[\]]/g, ''));
      });
      
      const excelBuffer = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
      const blob = new Blob([excelBuffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      
      const metadata = {
        name: `Sincronizacao_Ciclos_${new Date().toLocaleDateString('pt-BR').replace(/\//g, '-')}.xlsx`,
        mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      };
      
      // 1. Create file metadata
      const metaResponse = await fetch('https://www.googleapis.com/drive/v3/files', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(metadata)
      });
      
      if (!metaResponse.ok) {
        let errMessage = 'Erro desconhecido';
        try {
          const errData = await metaResponse.json();
          errMessage = errData.error?.message || JSON.stringify(errData);
        } catch(e) { /* ignore */ }
        throw new Error(`Falha ao criar arquivo no Drive: ${errMessage}`);
      }
      
      const fileData = await metaResponse.json();
      
      // 2. Upload file content
      const uploadResponse = await fetch(`https://www.googleapis.com/upload/drive/v3/files/${fileData.id}?uploadType=media`, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        },
        body: blob
      });
      
      if (!uploadResponse.ok) {
        let errMessage = 'Erro desconhecido';
        try {
          const errData = await uploadResponse.json();
          errMessage = errData.error?.message || JSON.stringify(errData);
        } catch(e) { /* ignore */ }
        throw new Error(`Falha ao fazer upload do conteúdo: ${errMessage}`);
      }
      
      alert("Planilha salva com sucesso no seu Google Drive!");
    } catch (err: any) {
      console.error(err);
      const msg = err.message || "";
      if (msg.includes("Google Drive API has not been used in project") || msg.includes("is disabled")) {
        alert('ATENÇÃO: Você precisa ativar a API do Google Drive no console da Google Cloud.\n\nAcesse o link que apareceu no erro original (https://console.cloud.google.com/apis/api/drive.googleapis.com) e clique em "Ativar" (Enable API). Depois, feche e tente salvar novamente.');
      } else {
        alert(`Erro ao salvar no Drive: ${msg}`);
      }
    } finally {
      setIsUploadingDrive(false);
    }
  };

  const [draggedCycleId, setDraggedCycleId] = useState<string | null>(null);

  const sortedCiclos = [...ciclos].sort((a, b) => {
    const aOrdem = a.ordem ?? Number.MAX_SAFE_INTEGER;
    const bOrdem = b.ordem ?? Number.MAX_SAFE_INTEGER;
    if (aOrdem !== bOrdem) {
      return aOrdem - bOrdem;
    }
    return new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
  });

  const onDragEnd = (result: DropResult) => {
    if (!result.destination) return;
    const sourceIndex = result.source.index;
    const targetIndex = result.destination.index;
    
    if (result.source.droppableId !== result.destination.droppableId) return;
    if (sourceIndex === targetIndex) return;

    let targetGroupCiclos: StudyCycle[] = [];
    if (result.source.droppableId === 'ciclos-standalone') {
      targetGroupCiclos = sortedCiclos.filter(c => !c.editalId || !editais.find(e => e.id === c.editalId));
    } else {
      const editalId = result.source.droppableId.replace('ciclos-', '');
      targetGroupCiclos = sortedCiclos.filter(c => c.editalId === editalId);
    }

    if (!targetGroupCiclos.length) return;

    const newGroup = Array.from(targetGroupCiclos);
    const [removed] = newGroup.splice(sourceIndex, 1);
    newGroup.splice(targetIndex, 0, removed);

    // Update 'ordem' based on their new exact mapped order
    newGroup.forEach((ciclo, idx) => {
      if (ciclo.ordem !== idx) {
        updateCiclo({ ...ciclo, ordem: idx });
      }
    });
  };

  const getSubjectSummary = (cycles: StudyCycle[]) => {
    const summary = cycles.reduce((acc, ciclo) => {
      ciclo.items.forEach(item => {
        const name = item.materiaNome.trim();
        acc[name] = (acc[name] || 0) + item.duracao;
      });
      return acc;
    }, {} as Record<string, number>);
    return Object.entries(summary).sort((a, b) => b[1] - a[1]);
  };

  const editalGroups = editais
    .filter(e => filterEditalId === 'all' || e.id === filterEditalId)
    .map(edital => ({
    edital,
    ciclosFromEdital: sortedCiclos.filter(c => c.editalId === edital.id)
  })).filter(g => g.ciclosFromEdital.length > 0);

  const standaloneCiclos = sortedCiclos.filter(c => !c.editalId || !editais.find(e => e.id === c.editalId));

  const CycleCard = ({ ciclo, index }: { ciclo: StudyCycle, index: number, key?: string | number }) => {
    const completed = ciclo.items.filter(i => i.concluido).length;
    const progress = ciclo.items.length > 0 ? (completed / ciclo.items.length) * 100 : 0;
    const totalMinutes = ciclo.items.reduce((acc, i) => acc + i.duracao, 0);
    const targetMinutes = ciclo.targetMinutes;

    return (
      <Draggable draggableId={ciclo.id} index={index}>
        {(provided, snapshot) => (
          <div
            ref={provided.innerRef}
            {...provided.draggableProps}
            className={`bg-white rounded-2xl border ${snapshot.isDragging ? 'shadow-2xl border-indigo-500 scale-105 z-50' : 'border-slate-200 shadow-sm'} overflow-hidden flex flex-col group/card transition-all`}
            style={provided.draggableProps.style}
          >
            <div 
              {...provided.dragHandleProps}
              className="p-5 border-b border-slate-100 bg-slate-50/50 cursor-grab active:cursor-grabbing rounded-t-2xl"
            >
              <div className="flex justify-between items-start mb-2">
                {editingCycleId === ciclo.id ? (
                  <div className="flex flex-col gap-2 w-full">
                    <input 
                      autoFocus
                      value={editValue}
                      onChange={(e) => setEditValue(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && saveCycleTitle(ciclo.id)}
                      className="font-bold text-slate-900 bg-white border border-indigo-200 focus:border-indigo-500 rounded px-2 py-1 w-full outline-none text-sm"
                      placeholder="Nome do ciclo"
                    />
                    <div className="flex items-center gap-2">
                      <Target className="w-3.5 h-3.5 text-slate-400" />
                      <input 
                        type="number"
                        value={editCycleTarget || ''}
                        onChange={(e) => setEditCycleTarget(parseInt(e.target.value) || 0)}
                        className="w-16 text-xs border border-indigo-100 rounded px-1.5 py-1 outline-none font-medium"
                        placeholder="Minutos"
                      />
                      <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">Carga Horária</span>
                      <div className="ml-auto flex gap-1">
                        <button onClick={() => saveCycleTitle(ciclo.id)} className="p-1.5 text-emerald-600 hover:bg-emerald-50 rounded bg-emerald-50/50" title="Salvar">
                          <Check className="w-4 h-4" />
                        </button>
                        <button onClick={() => setEditingCycleId(null)} className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded" title="Cancelar">
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="flex justify-between items-start w-full">
                    <h2 
                      onDoubleClick={() => { setEditingCycleId(ciclo.id); setEditValue(ciclo.nome); setEditCycleTarget(ciclo.targetMinutes || 0); }}
                      className="text-sm font-bold text-slate-900 line-clamp-2 leading-tight cursor-text flex-1"
                    >
                      {ciclo.nome}
                    </h2>
                    <div className="flex items-center ml-2">
                      <button 
                        onClick={() => { setEditingCycleId(ciclo.id); setEditValue(ciclo.nome); setEditCycleTarget(ciclo.targetMinutes || 0); }}
                        className="text-slate-400 hover:text-indigo-600 p-1.5 hover:bg-indigo-50 rounded transition-all mr-0.5"
                        title="Editar nome do ciclo"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      <button 
                        onClick={() => safeConfirm("Remover este ciclo completamente?") && deleteCiclo(ciclo.id)}
                        className="text-slate-400 hover:text-rose-500 p-1.5 hover:bg-rose-50 rounded transition-colors"
                        title="Excluir ciclo"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2 text-[10px] text-slate-500 mb-2">
                <div className="flex items-center gap-1">
                  <History className="w-3 h-3" />
                  {new Date(ciclo.created_at).toLocaleDateString()}
                </div>
                {targetMinutes ? (
                  <div className="flex items-center gap-1 pl-2 border-l border-slate-200" title={`Objetivo: ${Math.floor(targetMinutes/60)}h${targetMinutes%60 ? ` ${targetMinutes%60}m` : ''}`}>
                    <Target className="w-3 h-3 text-indigo-500" />
                    <span className="font-bold text-slate-700">{Math.floor(totalMinutes/60)}h {totalMinutes%60}m acumulado</span>
                  </div>
                ) : (
                  <div className="flex items-center gap-1 pl-2 border-l border-slate-200">
                    <Clock className="w-3 h-3" />
                    <span>{Math.floor(totalMinutes/60)}h {totalMinutes%60}m</span>
                  </div>
                )}
              </div>
              <div className="space-y-1">
                <div className="flex justify-between text-[10px] font-bold text-indigo-600 uppercase tracking-tighter">
                  <span>Progresso do Ciclo</span>
                  <span>{Math.round(progress)}%</span>
                </div>
                <div className="h-1.5 bg-slate-200 rounded-full overflow-hidden">
                  <motion.div 
                    initial={{ width: 0 }}
                    animate={{ width: `${progress}%` }}
                    className="h-full bg-indigo-600"
                  />
                </div>
              </div>
            </div>
            <div className="flex-1 p-4 space-y-2 overflow-y-auto max-h-[350px] scrollbar-thin">
              {ciclo.items.map((item) => (
                <div 
                  key={item.id}
                  className={`flex items-center gap-3 p-3 rounded-xl border transition-all group/item ${
                    item.concluido 
                      ? 'bg-emerald-50 border-emerald-100 text-emerald-900' 
                      : 'bg-white border-slate-100 hover:border-indigo-100'
                  }`}
                >
                  <button 
                    onClick={() => toggleCicloItem(ciclo.id, item.id)}
                    className={`shrink-0 transition-transform active:scale-90 ${
                      item.concluido ? 'text-emerald-500' : 'text-slate-300'
                    }`}
                  >
                    {item.concluido ? <CheckCircle2 className="w-5 h-5 fill-emerald-50" /> : <Circle className="w-5 h-5" />}
                  </button>
                  <div className="flex-1 min-w-0">
                    {editingItemId === item.id ? (
                      <div className="flex flex-col gap-2">
                        <input 
                          autoFocus
                          value={editValue}
                          onChange={(e) => setEditValue(e.target.value)}
                          className="text-sm font-bold bg-white border border-indigo-200 rounded px-2 py-1 outline-none"
                          placeholder="Nome da matéria"
                        />
                        <div className="flex items-center gap-2">
                          <Clock className="w-3 h-3 text-slate-400" title="Tempo/Peso" />
                          <input title="Tempo/Peso (minutos)" 
                            type="number"
                            value={editDuration}
                            onChange={(e) => setEditDuration(parseInt(e.target.value) || 0)}
                            className="w-16 text-xs border border-indigo-100 rounded px-1 py-0.5 outline-none"
                          />
                          <span className="text-[10px] text-slate-400 uppercase font-bold">min</span>
                          <div className="ml-auto flex gap-1">
                            <button onClick={() => saveSubjectEdit(ciclo.id, item.id)} className="p-1 text-emerald-600 hover:bg-emerald-50 rounded"><Check className="w-3.5 h-3.5"/></button>
                            <button onClick={() => setEditingItemId(null)} className="p-1 text-slate-400 hover:bg-slate-50 rounded"><X className="w-3.5 h-3.5"/></button>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div 
                        onDoubleClick={() => {
                          setEditingItemId(item.id);
                          setEditValue(item.materiaNome);
                          setEditDuration(item.duracao);
                        }}
                        className="cursor-text"
                      >
                        <p className={`text-[11px] font-bold leading-tight line-clamp-3 ${item.concluido ? 'line-through opacity-60' : ''}`}>{item.materiaNome}</p>
                        <div className="flex items-center gap-1.5 text-[10px] text-slate-500 mt-0.5"><Clock className="w-3 h-3" /> {item.duracao} min</div>
                      </div>
                    )}
                  </div>
                  {!editingItemId && (
                    <div className="flex flex-col gap-1 opacity-50 group-hover/item:opacity-100 transition-opacity">
                      <button 
                        onClick={() => {
                          setEditingItemId(item.id);
                          setEditValue(item.materiaNome);
                          setEditDuration(item.duracao);
                        }}
                        className="p-1 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded transition-all" title="Editar matéria/peso"
                      >
                        <Edit2 className="w-3 h-3" />
                      </button>
                      <button 
                        onClick={() => handleRemoveSubject(ciclo.id, item.id)}
                        className="p-1 text-slate-400 hover:text-rose-500 hover:bg-rose-50 rounded transition-all"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  )}
                </div>
              ))}

              <button 
                onClick={() => handleAddSubject(ciclo.id)}
                className="w-full py-3 flex items-center justify-center gap-2 border-2 border-dashed border-slate-200 rounded-xl text-slate-400 hover:text-indigo-600 hover:border-indigo-300 hover:bg-indigo-50/30 transition-all font-bold text-xs"
              >
                <Plus className="w-4 h-4" />
                Adicionar Matéria
              </button>
            </div>
          </div>
        )}
      </Draggable>
    );
  };

  return (
    <div className="flex-1 p-4 sm:p-8 overflow-y-auto bg-slate-50">
      <header className="max-w-5xl mx-auto mb-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <Target className="w-8 h-8 text-indigo-600" />
            Ciclos de Estudos
          </h1>
          <p className="text-slate-500 text-sm">Organize sua rotina de estudos de forma dinâmica e eficiente.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={filterEditalId}
            onChange={e => setFilterEditalId(e.target.value)}
            className="px-3 py-2 bg-white border border-slate-300 rounded-xl text-sm font-bold text-slate-700 outline-none hover:border-slate-400 focus:border-indigo-500 transition-colors shadow-sm max-w-[200px] truncate"
          >
            <option value="all">Todos os Editais</option>
            {editais.map(e => (
              <option key={e.id} value={e.id}>{e.titulo || 'Edital sem título'}</option>
            ))}
          </select>
          <button 
 
            onClick={() => {
              const code = window.prompt("Cole o código de exportação (Ex: EDT-xxxx...):");
              if (code) {
                let id = code;
                let ciclosStr = "";
                if (code.startsWith('EDT-')) {
                   const withoutPrefix = code.substring(4);
                   const parts = withoutPrefix.split(';;');
                   id = parts[0];
                   if (parts.length > 1) ciclosStr = parts[1];
                } else if (code.includes(';;')) {
                   const parts = code.split(';;');
                   id = parts[0];
                   ciclosStr = parts[1];
                }
                let url = `/?import=${id}`;
                if (ciclosStr) url += `&ciclos=${ciclosStr}`;
                window.location.href = url;
              }
            }}
            className="flex items-center justify-center gap-2 px-4 py-2 bg-slate-100 border border-slate-300 text-slate-700 hover:bg-slate-200 hover:text-slate-900 rounded-xl transition-all font-bold text-sm shadow-sm"
          >
            <Download className="w-4 h-4" />
            Importar
          </button>
          {ciclos.length > 0 && (
            <>
              <button 
                onClick={downloadAllCycles}
                className="flex items-center justify-center gap-2 px-4 py-2 bg-white border border-emerald-200 text-emerald-700 hover:bg-emerald-50 rounded-xl transition-all font-bold text-sm shadow-sm"
              >
                <FileSpreadsheet className="w-4 h-4" />
                Baixar Todos
              </button>
              <button 
                onClick={saveToGoogleDrive}
                disabled={isUploadingDrive}
                className="flex items-center justify-center gap-2 px-4 py-2 bg-indigo-50 border border-indigo-200 text-indigo-700 hover:bg-indigo-100 rounded-xl transition-all font-bold text-sm shadow-sm disabled:opacity-50"
              >
                {isUploadingDrive ? <Loader2 className="w-4 h-4 animate-spin" /> : <Cloud className="w-4 h-4" />}
                {isUploadingDrive ? "Salvando..." : "Google Drive"}
              </button>
            </>
          )}
          <button 
            onClick={() => {
              if (!selectedEditalId) {
                const autoId =
                  filterEditalId !== "all"
                    ? filterEditalId
                    : pinnedEditalId || (editais.length === 1 ? editais[0].id : "");
                if (autoId) handleEditalSelect(autoId);
              }
              setShowNewCycleModal(true);
            }}
            className="flex items-center justify-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl shadow-lg shadow-indigo-600/20 transition-all font-bold text-sm"
          >
            <Plus className="w-4 h-4" />
            Novo Ciclo
          </button>
        </div>
      </header>

      <div className="max-w-5xl mx-auto">
        {ciclos.length === 0 && !showNewCycleModal && (
          <div className="py-20 flex flex-col items-center justify-center text-slate-400">
            <div className="w-20 h-20 bg-slate-100 rounded-full flex items-center justify-center mb-4">
              <BookOpen className="w-10 h-10" />
            </div>
            <p className="font-medium text-slate-500">Nenhum ciclo criado ainda.</p>
            <p className="text-sm">Clique em "Novo Ciclo" para começar.</p>
          </div>
        )}

        <DragDropContext onDragEnd={onDragEnd}>
          <div className="space-y-16">
            {/* Edital Groups */}
            {editalGroups.map((group) => {
              const groupResumo = getSubjectSummary(group.ciclosFromEdital);
              const totalMins = groupResumo.reduce((acc, [_, m]) => acc + m, 0);

              return (
                <div key={group.edital.id} className="space-y-6">
                  <div className="flex items-center gap-3 pb-2 border-b-2 border-slate-200">
                    <BookOpen className="w-5 h-5 text-indigo-600" />
                    <h2 className="text-xl font-black text-slate-900 uppercase tracking-tight">{group.edital.titulo}</h2>
                    <div className="ml-auto flex items-center gap-2">
                       <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest bg-slate-100 px-2 py-1 rounded">Total do Edital: {Math.floor(totalMins/60)}h {totalMins%60}m</span>
                       <button
                         onClick={() => {
                           if (safeConfirm(`Tem certeza que deseja apagar TODOS os ciclos do edital ${group.edital.titulo}?`)) {
                             group.ciclosFromEdital.forEach(c => deleteCiclo(c.id));
                           }
                         }}
                         className="text-slate-400 hover:text-rose-500 hover:bg-rose-50 p-1.5 rounded transition-colors ml-2"
                         title="Excluir todos os ciclos deste edital"
                       >
                         <Trash2 className="w-4 h-4" />
                       </button>
                    </div>
                  </div>

                  <Droppable droppableId={`ciclos-${group.edital.id}`} direction="horizontal" type="CICLO">
                    {(provided) => (
                      <div 
                        {...provided.droppableProps}
                        ref={provided.innerRef}
                        className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-2 xl:grid-cols-3 gap-6"
                      >
                        <AnimatePresence>
                          {group.ciclosFromEdital.map((ciclo, index) => (
                            <CycleCard key={ciclo.id} ciclo={ciclo} index={index} />
                          ))}
                        </AnimatePresence>
                        {provided.placeholder}
                      </div>
                    )}
                  </Droppable>

                  <div className="bg-white rounded-2xl border border-slate-200 p-6">
                    <h3 className="text-sm font-bold text-slate-900 mb-4 flex items-center gap-2">
                       <Layers className="w-4 h-4 text-indigo-600" />
                       Resumo: {group.edital.titulo}
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                      {groupResumo.map(([name, mins]) => (
                        <div key={name} className="flex justify-between items-center bg-slate-50 px-3 py-2 rounded-xl border border-slate-100">
                          <span className="text-xs font-medium text-slate-600 truncate mr-2">{name}</span>
                          <span className="text-xs font-bold text-indigo-600 shrink-0">{Math.floor(Number(mins) / 60)}h {(Number(mins) % 60).toString().padStart(2, '0')}m</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              );
            })}

            {/* Standalone Cycles */}
            {standaloneCiclos.length > 0 && filterEditalId === "all" && (
              <div className="space-y-6">
                <div className="flex items-center gap-3 pb-2 border-b-2 border-slate-200">
                  <Layers className="w-5 h-5 text-slate-400" />
                  <h2 className="text-xl font-black text-slate-900 uppercase tracking-tight">Outros Ciclos</h2>
                  <div className="ml-auto flex items-center gap-2">
                    <button
                      onClick={() => {
                        if (safeConfirm(`Tem certeza que deseja apagar TODOS os outros ciclos avulsos?`)) {
                          standaloneCiclos.forEach(c => deleteCiclo(c.id));
                        }
                      }}
                      className="text-slate-400 hover:text-rose-500 hover:bg-rose-50 p-1.5 rounded transition-colors"
                      title="Excluir todos os ciclos avulsos"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
                <Droppable droppableId="ciclos-standalone" direction="horizontal" type="CICLO">
                  {(provided) => (
                    <div 
                      {...provided.droppableProps}
                      ref={provided.innerRef}
                      className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-2 xl:grid-cols-3 gap-6"
                    >
                      <AnimatePresence>
                        {standaloneCiclos.map((ciclo, index) => (
                          <CycleCard key={ciclo.id} ciclo={ciclo} index={index} />
                        ))}
                      </AnimatePresence>
                      {provided.placeholder}
                    </div>
                  )}
                </Droppable>
              </div>
            )}
          </div>
        </DragDropContext>
      </div>

      {/* New Cycle Modal */}
      <AnimatePresence>
        {showNewCycleModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowNewCycleModal(false)}
              className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm"
            />
            <motion.div 
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 20 }}
              className="relative bg-white w-full max-w-lg rounded-2xl shadow-2xl flex flex-col max-h-[85dvh] mx-4 overflow-hidden"
            >
              <div className="p-6 border-b border-slate-100 flex items-center justify-between shrink-0">
                <div>
                  <h3 className="text-xl font-bold text-slate-900">Gerar Novo Ciclo</h3>
                  <p className="text-sm text-slate-500">Escolha como deseja criar seu ciclo de estudos.</p>
                </div>
                <button 
                   onClick={() => setShowNewCycleModal(false)}
                   className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg transition-all"
                >
                  <Plus className="w-6 h-6 rotate-45" />
                </button>
              </div>

              <div className="p-6 space-y-6 overflow-y-auto">
                <button 
                  onClick={handleAddManualCycle}
                  className="w-full flex items-center gap-4 p-4 border border-slate-200 rounded-xl hover:border-indigo-600 hover:bg-indigo-50/30 transition-all text-left group"
                >
                  <div className="w-12 h-12 bg-slate-100 rounded-xl flex items-center justify-center text-slate-600 group-hover:bg-indigo-600 group-hover:text-white transition-colors">
                    <Plus className="w-6 h-6" />
                  </div>
                  <div>
                    <h4 className="font-bold text-slate-900">Criar Manualmente</h4>
                    <p className="text-xs text-slate-500">Adicione as matérias e tempos você mesmo.</p>
                  </div>
                </button>

                <div className="relative">
                  <div className="absolute inset-0 flex items-center"><div className="w-full border-t border-slate-100"></div></div>
                  <div className="relative flex justify-center text-[10px] uppercase font-bold text-slate-400"><span className="bg-white px-2">OU</span></div>
                </div>

                <div>
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <label className="block text-sm font-bold text-slate-700">
                      Cálculo Automático pelo Edital
                    </label>
                    <span className="text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                      Sem Chave de API
                    </span>
                  </div>
                  <select 
                    value={selectedEditalId}
                    onChange={(e) => handleEditalSelect(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600/20 focus:border-indigo-600 transition-all mb-4"
                  >
                    <option value="">Selecione um edital...</option>
                    {editais.map(e => (
                      <option key={e.id} value={e.id}>{e.titulo}</option>
                    ))}
                  </select>

                  {selectedEditalId && (
                    <motion.div 
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      className="space-y-4 mb-6"
                    >
                      <div className="bg-slate-50 p-4 rounded-xl border border-slate-200">
                        <div className="flex flex-col gap-4 mb-4">
                          <div className="flex items-center justify-between">
                            <label className="text-sm font-bold text-slate-700 flex items-center gap-2">
                              <Clock className="w-4 h-4" />
                              Tempo de estudo na semana (h)
                            </label>
                            <input 
                              type="number"
                              value={weeklyHours}
                              onChange={(e) => setWeeklyHours(parseInt(e.target.value) || 0)}
                              className="w-16 bg-white border border-slate-200 rounded-lg px-2 py-1 text-sm font-bold text-center outline-none focus:ring-2 focus:ring-indigo-500/20"
                            />
                          </div>
                          <div className="flex items-center justify-between">
                            <label className="text-sm font-bold text-slate-700 flex items-center gap-2">
                              <Target className="w-4 h-4" />
                              Duração de cada ciclo (média em h)
                            </label>
                            <input 
                              type="number"
                              value={cycleHours}
                              onChange={(e) => setCycleHours(parseInt(e.target.value) || 0)}
                              className="w-16 bg-white border border-slate-200 rounded-lg px-2 py-1 text-sm font-bold text-center outline-none focus:ring-2 focus:ring-indigo-500/20"
                            />
                          </div>
                          <div className="flex items-center justify-between">
                            <label className="text-sm font-bold text-slate-700 flex items-center gap-2">
                              <Layers className="w-4 h-4" />
                              Quantidade de ciclos
                            </label>
                            <input 
                              type="number"
                              value={numCycles}
                              onChange={(e) => setNumCycles(parseInt(e.target.value) || 0)}
                              className="w-16 bg-white border border-slate-200 rounded-lg px-2 py-1 text-sm font-bold text-center outline-none focus:ring-2 focus:ring-indigo-500/20"
                              min="1"
                            />
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                          <div className="text-xs font-bold text-slate-500 uppercase tracking-wider">
                            Tempo por Matéria (por Ciclo)
                          </div>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={handleApplyEditalWeights}
                              className="text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-indigo-100 text-indigo-700 hover:bg-indigo-200 transition-colors"
                              title="Calcula QTD e PESO automaticamente pelo volume de tópicos e área do edital"
                            >
                              Pelo Edital
                            </button>
                            <button
                              type="button"
                              onClick={handleApplyEqualWeights}
                              className="text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-slate-200 text-slate-700 hover:bg-slate-300 transition-colors"
                              title="Iguala todas as matérias com QTD 10 e PESO 1"
                            >
                              Pesos Iguais
                            </button>
                          </div>
                        </div>
                        <p className="text-[10px] text-slate-400 mb-3 leading-tight">
                          Pesos estimados automaticamente pelo volume de tópicos do edital (ajuste QTD, PESO ou digite os MINUTOS exatos).
                        </p>

                        <div className="space-y-2 max-h-48 overflow-y-auto pr-2 scrollbar-thin">
                          {(() => {
                            const safeNum = Math.max(1, numCycles || 1);
                            const safeHours = Math.max(1, cycleHours || 10);
                            const totalMinutesAllCycles = safeNum * safeHours * 60;
                            const totalPoints = subjectsParams.reduce((acc, s) => acc + (s.questoes * s.peso), 0);
                            return subjectsParams.map((param, idx) => {
                              const proportion = totalPoints > 0 ? (param.questoes * param.peso) / totalPoints : (subjectsParams.length > 0 ? 1 / subjectsParams.length : 0);
                              let calcTotalMins = Math.max(30, Math.round(proportion * totalMinutesAllCycles));
                              calcTotalMins = Math.max(30, Math.round(calcTotalMins / 5) * 5);
                              const calcPerCycle = Math.round(calcTotalMins / safeNum);
                              const displayTime = param.tempoManual || calcPerCycle;
                              return (
                                <div key={idx} className="flex items-center gap-2 p-2 bg-white rounded-lg border border-slate-100">
                                  <div className="flex-1 min-w-0">
                                    <input 
                                      type="text"
                                      value={param.nome}
                                      onChange={(e) => handleUpdateSubjectNameParam(idx, e.target.value)}
                                      className="w-full text-[11px] font-medium text-slate-700 bg-transparent outline-none truncate border-b border-transparent focus:border-slate-300 transition-colors"
                                      placeholder="Nome da matéria"
                                    />
                                    {param.topicosCount ? (
                                      <span className="block text-[9px] text-slate-400 font-medium">
                                        {param.topicosCount} itens no edital
                                      </span>
                                    ) : null}
                                  </div>
                                  <div className="flex gap-1 items-center">
                                    <div className="flex flex-col items-center">
                                      <span className="text-[8px] text-slate-400 font-bold" title="Peso indireto via questões/volume">QTD</span>
                                      <input 
                                        type="number"
                                        value={param.questoes}
                                        onChange={(e) => {
                                          handleUpdateSubjectParamsMultiple(idx, { 
                                            questoes: parseInt(e.target.value) || 0,
                                            tempoManual: 0 
                                          });
                                        }}
                                        className="w-10 text-[10px] border border-slate-100 rounded p-1 text-center font-bold"
                                        title="Peso via Questões / Volume"
                                      />
                                    </div>
                                    <div className="flex flex-col items-center">
                                      <span className="text-[8px] text-slate-400 font-bold" title="Peso / Multiplicador">PESO</span>
                                      <input 
                                        type="number"
                                        value={param.peso}
                                        onChange={(e) => {
                                          handleUpdateSubjectParamsMultiple(idx, { 
                                            peso: parseInt(e.target.value) || 0,
                                            tempoManual: 0 
                                          });
                                        }}
                                        className="w-10 text-[10px] border border-slate-100 rounded p-1 text-center font-bold"
                                        title="Multiplicador"
                                      />
                                    </div>
                                    <div className="flex flex-col items-center ml-1">
                                      <span className="text-[8px] text-indigo-500 font-bold" title="Tempo médio por ciclo">MINUTOS</span>
                                      <input 
                                        type="number"
                                        value={displayTime}
                                        onChange={(e) => handleUpdateSubjectParam(idx, 'tempoManual', parseInt(e.target.value) || 0)}
                                        className="w-12 text-[10px] border border-indigo-200 bg-indigo-50 text-indigo-700 rounded p-1 text-center font-bold"
                                        title="Tempo em minutos (Sobrescreve o cálculo)"
                                      />
                                    </div>
                                    <button 
                                      onClick={() => handleRemoveSubjectParam(idx)}
                                      className="ml-1 p-1 text-slate-300 hover:text-rose-500 hover:bg-rose-50 rounded transition-colors self-end"
                                      title="Remover matéria do ciclo"
                                    >
                                      <X className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </div>
                              );
                            });
                          })()}
                        </div>
                        <button 
                          onClick={handleAddSubjectParam}
                          className="mt-2 w-full py-2 flex items-center justify-center gap-1.5 border border-dashed border-slate-200 rounded-lg text-slate-400 hover:text-indigo-600 hover:border-indigo-300 hover:bg-indigo-50/30 transition-all font-bold text-[10px] uppercase tracking-wider"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          Adicionar Matéria Extra
                        </button>
                      </div>
                    </motion.div>
                  )}

                  <div className="bg-indigo-50 border border-indigo-100 rounded-xl p-4 flex gap-4">
                    <div className="w-10 h-10 bg-indigo-600 rounded-lg flex items-center justify-center shrink-0">
                      <Sparkles className="w-5 h-5 text-white" />
                    </div>
                    <div>
                      <h4 className="text-sm font-bold text-indigo-900 mb-1">Cálculo Matemático Inteligente</h4>
                      <p className="text-xs text-indigo-700 leading-relaxed">
                        Calcula automaticamente a importância de cada matéria do edital, divide em blocos de 30 a 90 min, equilibra os ciclos e alterna matérias teóricas e exatas sem precisar de chave de API.
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              <div className="p-6 bg-slate-50 border-t border-slate-100 shrink-0">
                <button 
                  disabled={!selectedEditalId || isGenerating || subjectsParams.length === 0}
                  onClick={handleGenerateAutomatic}
                  className="w-full flex items-center justify-center gap-2 px-6 py-4 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-xl font-bold transition-all shadow-lg shadow-indigo-600/20"
                >
                  {isGenerating ? (
                    <>
                      <Loader2 className="w-5 h-5 animate-spin" />
                      Calculando ciclos...
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-5 h-5" />
                      Gerar Ciclo Automaticamente
                    </>
                  )}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}

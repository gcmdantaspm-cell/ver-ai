import * as pdfjsLib from "pdfjs-dist";

// Configura o worker do PDF.js compatível com Vite 6 ESM
pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  "pdfjs-dist/build/pdf.worker.min.mjs",
  import.meta.url
).toString();

export interface CompressedSheetPage {
  id: string;
  name: string;
  dataUrl: string;
  width: number;
  height: number;
  sizeBytes: number;
  rotation: number;
}

const MAX_SHEET_WIDTH = 1600;
const JPEG_QUALITY = 0.82;

function estimateBase64Bytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(",");
  const b64 = commaIdx !== -1 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  return Math.round((b64.length * 3) / 4);
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Não foi possível carregar a imagem selecionada."));
    img.src = src;
  });
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error(`Falha ao ler o arquivo ${file.name}.`));
    reader.readAsDataURL(file);
  });
}

/**
 * Comprime uma imagem via Canvas no navegador (largura máxima 1600px, JPEG 0.82).
 */
export async function compressImageFileToPage(
  file: File,
  pageIndexLabel?: string
): Promise<CompressedSheetPage> {
  const rawDataUrl = await readFileAsDataUrl(file);
  const img = await loadImageElement(rawDataUrl);

  let targetWidth = img.naturalWidth || img.width;
  let targetHeight = img.naturalHeight || img.height;

  if (targetWidth > MAX_SHEET_WIDTH) {
    targetHeight = Math.round((targetHeight * MAX_SHEET_WIDTH) / targetWidth);
    targetWidth = MAX_SHEET_WIDTH;
  }

  const canvas = document.createElement("canvas");
  canvas.width = targetWidth;
  canvas.height = targetHeight;

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Contexto 2D do Canvas indisponível neste navegador.");
  }

  // Fundo branco para PNGs/WEBPs com transparência antes de exportar JPEG
  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, targetWidth, targetHeight);
  ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

  const dataUrl = canvas.toDataURL("image/jpeg", JPEG_QUALITY);

  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    name: pageIndexLabel || file.name,
    dataUrl,
    width: targetWidth,
    height: targetHeight,
    sizeBytes: estimateBase64Bytes(dataUrl),
    rotation: 0,
  };
}

/**
 * Rasteriza todas as páginas de um PDF no navegador via PDF.js + Canvas,
 * aplicando a mesma compressão obrigatória (largura máxima 1600px, JPEG 0.82).
 */
export async function convertPdfFileToCompressedPages(
  file: File,
  maxPages = 8
): Promise<CompressedSheetPage[]> {
  const arrayBuffer = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
  const totalPages = Math.min(pdf.numPages, maxPages);
  const pages: CompressedSheetPage[] = [];

  for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
    const page = await pdf.getPage(pageNum);
    const baseViewport = page.getViewport({ scale: 1 });
    // Renderiza em escala nítida para manuscritos e limita a largura máxima em 1600px
    const desiredScale = Math.min(
      2.2,
      MAX_SHEET_WIDTH / Math.max(1, baseViewport.width)
    );
    const scale = desiredScale > 0 ? desiredScale : 1.5;
    const viewport = page.getViewport({ scale });

    const canvas = document.createElement("canvas");
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Contexto Canvas indisponível ao processar PDF.");
    }

    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    await page.render({
      canvasContext: ctx,
      viewport,
      canvas,
    } as any).promise;

    // Garante limite estrito de largura <= 1600px caso viewport tenha excedido
    let finalCanvas = canvas;
    if (canvas.width > MAX_SHEET_WIDTH) {
      const scaledHeight = Math.round(
        (canvas.height * MAX_SHEET_WIDTH) / canvas.width
      );
      const resized = document.createElement("canvas");
      resized.width = MAX_SHEET_WIDTH;
      resized.height = scaledHeight;
      const rCtx = resized.getContext("2d");
      if (rCtx) {
        rCtx.fillStyle = "#FFFFFF";
        rCtx.fillRect(0, 0, resized.width, resized.height);
        rCtx.drawImage(canvas, 0, 0, resized.width, resized.height);
        finalCanvas = resized;
      }
    }

    const dataUrl = finalCanvas.toDataURL("image/jpeg", JPEG_QUALITY);
    pages.push({
      id: `${Date.now()}-p${pageNum}-${Math.random().toString(36).slice(2, 7)}`,
      name: `${file.name} (Pág. ${pageNum})`,
      dataUrl,
      width: finalCanvas.width,
      height: finalCanvas.height,
      sizeBytes: estimateBase64Bytes(dataUrl),
      rotation: 0,
    });
  }

  return pages;
}

/**
 * Processa qualquer lista de arquivos enviados (JPG/PNG/WEBP ou PDF) gerando páginas JPEG comprimidas.
 */
export async function processUploadedFilesToPages(
  files: FileList | File[]
): Promise<CompressedSheetPage[]> {
  const arr = Array.from(files);
  const result: CompressedSheetPage[] = [];

  for (const file of arr) {
    const isPdf =
      file.type === "application/pdf" ||
      file.name.toLowerCase().endsWith(".pdf");
    if (isPdf) {
      const pdfPages = await convertPdfFileToCompressedPages(file);
      result.push(...pdfPages);
    } else if (file.type.startsWith("image/") || /\.(jpe?g|png|webp)$/i.test(file.name)) {
      const page = await compressImageFileToPage(file);
      result.push(page);
    } else {
      throw new Error(
        `Formato não suportado (${file.name}). Envie fotos (JPG, PNG, WEBP) ou PDF.`
      );
    }
  }

  return result;
}

/**
 * Rotaciona uma página em +90° no Canvas mantendo compressão JPEG 0.82 e largura máx. 1600px,
 * para que tanto o preview quanto a imagem enviada ao OCR fiquem na orientação correta.
 */
export async function rotateCompressedPage90(
  page: CompressedSheetPage
): Promise<CompressedSheetPage> {
  const img = await loadImageElement(page.dataUrl);
  const rawRotW = img.naturalHeight || img.height;
  const rawRotH = img.naturalWidth || img.width;

  let finalW = rawRotW;
  let finalH = rawRotH;
  if (finalW > MAX_SHEET_WIDTH) {
    finalH = Math.round((finalH * MAX_SHEET_WIDTH) / finalW);
    finalW = MAX_SHEET_WIDTH;
  }

  const canvas = document.createElement("canvas");
  canvas.width = finalW;
  canvas.height = finalH;
  const ctx = canvas.getContext("2d");
  if (!ctx) return page;

  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, finalW, finalH);
  ctx.save();
  ctx.translate(finalW / 2, finalH / 2);
  ctx.rotate(Math.PI / 2);
  ctx.drawImage(img, -finalH / 2, -finalW / 2, finalH, finalW);
  ctx.restore();

  const dataUrl = canvas.toDataURL("image/jpeg", JPEG_QUALITY);
  return {
    ...page,
    dataUrl,
    width: finalW,
    height: finalH,
    sizeBytes: estimateBase64Bytes(dataUrl),
    rotation: (page.rotation + 90) % 360,
  };
}

/**
 * Extrai texto selecionável nativo de um PDF (útil para espelhos/gabaritos digitais sem gastar OCR).
 * Se o PDF for escaneado (sem camada de texto), retorna string vazia para acionar OCR.
 */
export async function extractSelectableTextFromPdf(
  file: File,
  maxPages = 10
): Promise<string> {
  const arrayBuffer = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
  const totalPages = Math.min(pdf.numPages, maxPages);
  const chunks: string[] = [];

  for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
    const page = await pdf.getPage(pageNum);
    const content = await page.getTextContent();
    const pageText = (content.items || [])
      .map((item: any) => (typeof item?.str === "string" ? item.str : ""))
      .join(" ")
      .replace(/\s+/g, " ")
      .trim();
    if (pageText) chunks.push(pageText);
  }

  return chunks.join("\n\n").trim();
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

// ============================================================================
// Cache Local IndexedDB para imagens das tentativas (evita limite de 1MB do Firestore)
// ============================================================================
const IDB_NAME = "ver_ai_discursiva_sheets_v1";
const IDB_STORE = "attempt_sheets";

function openSheetsDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB indisponível"));
      return;
    }
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveAttemptSheetsLocally(
  attemptId: string,
  pages: CompressedSheetPage[]
): Promise<void> {
  try {
    const db = await openSheetsDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, "readwrite");
      tx.objectStore(IDB_STORE).put(pages, attemptId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Cache local é opcional e nunca deve interromper o fluxo
  }
}

export async function loadAttemptSheetsLocally(
  attemptId: string
): Promise<CompressedSheetPage[]> {
  try {
    const db = await openSheetsDb();
    const res = await new Promise<CompressedSheetPage[]>((resolve) => {
      const tx = db.transaction(IDB_STORE, "readonly");
      const req = tx.objectStore(IDB_STORE).get(attemptId);
      req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
      req.onerror = () => resolve([]);
    });
    db.close();
    return res;
  } catch {
    return [];
  }
}

/* Sin tabulaciones al inicio. */
const $ = (sel) => document.querySelector(sel);

const viewLibrary = $("#viewLibrary");
const viewReader = $("#viewReader");

const filePicker = $("#filePicker");
const bookGrid = $("#bookGrid");
const emptyState = $("#emptyState");

const btnBack = $("#btnBack");
const btnPrev = $("#btnPrev");
const btnNext = $("#btnNext");
const btnDelete = $("#btnDelete");

const readerTitle = $("#readerTitle");
const readerProgress = $("#readerProgress");

const epubStage = $("#epubStage");
const epubViewer = $("#epubViewer");
const pdfStage = $("#pdfStage");

const btnTTS = $("#btnTTS");
const btnStopTTS = $("#btnStopTTS");

const pdfCanvas = $("#pdfCanvas");
const pdfPrev = $("#pdfPrev");
const pdfNext = $("#pdfNext");
const pdfPage = $("#pdfPage");
const pdfPages = $("#pdfPages");
const pdfZoomOut = $("#pdfZoomOut");
const pdfZoomIn = $("#pdfZoomIn");
const pdfZoom = $("#pdfZoom");

const btnInstall = $("#btnInstall");

/* ---------------- PWA install prompt ---------------- */
let deferredPrompt = null;
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  deferredPrompt = e;
  btnInstall.hidden = false;
});

btnInstall?.addEventListener("click", async () => {
  if (!deferredPrompt) return;
  deferredPrompt.prompt();
  await deferredPrompt.userChoice;
  deferredPrompt = null;
  btnInstall.hidden = true;
});

/* ---------------- Service Worker ---------------- */
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("./sw.js").catch(() => {});
}

/* ---------------- IndexedDB (libros) ---------------- */
const DB_NAME = "lectura_pwa_db";
const DB_VERSION = 1;
const STORE = "books";

function openDB(){
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        const store = db.createObjectStore(STORE, { keyPath: "id" });
        store.createIndex("by_addedAt", "addedAt");
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function dbPut(book){
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put(book);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function dbGetAll(){
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readonly");
    const req = tx.objectStore(STORE).getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

async function dbDelete(id){
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function dbGet(id){
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readonly");
    const req = tx.objectStore(STORE).get(id);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error);
  });
}

/* ---------------- Utilidades ---------------- */
function uid(){
  return (crypto?.randomUUID?.() || (Date.now().toString(36) + Math.random().toString(36).slice(2)));
}

function bytesToNice(n){
  const units = ["B","KB","MB","GB"];
  let i=0; let v=n;
  while(v>1024 && i<units.length-1){ v/=1024; i++; }
  return `${v.toFixed(v>10||i===0?0:1)} ${units[i]}`;
}

function guessType(file){
  const name = (file?.name || "").toLowerCase();
  if (name.endsWith(".epub")) return "epub";
  if (name.endsWith(".pdf")) return "pdf";
  if (file?.type === "application/pdf") return "pdf";
  if (file?.type === "application/epub+zip") return "epub";
  return "unknown";
}

/* ---------------- Estado ---------------- */
let currentBook = null;

/* EPUB */
let epubBook = null;
let rendition = null;
let epubLocationCfi = null;

/* PDF */
let pdfDoc = null;
let pdfPageNum = 1;
let pdfScale = 1.0;

/* TTS */
let ttsSpeaking = false;
let ttsUtterance = null;

function showLibrary(){
  viewLibrary.hidden = false;
  viewReader.hidden = true;
  stopTTS();
  cleanupReader();
}

function showReader(){
  viewLibrary.hidden = true;
  viewReader.hidden = false;
}

function cleanupReader(){
  // EPUB
  if (rendition) {
    try { rendition.destroy(); } catch {}
  }
  rendition = null;
  epubBook = null;
  epubLocationCfi = null;
  epubViewer.innerHTML = "";

  // PDF
  pdfDoc = null;
  pdfPageNum = 1;
  pdfScale = 1.0;
  pdfPage.textContent = "1";
  pdfPages.textContent = "1";
  pdfZoom.textContent = "100%";
  const ctx = pdfCanvas.getContext("2d");
  ctx.clearRect(0,0,pdfCanvas.width,pdfCanvas.height);
}

async function refreshLibrary(){
  const books = (await dbGetAll()).sort((a,b)=> (b.addedAt||0)-(a.addedAt||0));
  bookGrid.innerHTML = "";
  emptyState.hidden = books.length !== 0;

  for (const b of books){
    const el = document.createElement("div");
    el.className = "card";
    el.innerHTML = `
      <div class="card__title">${escapeHtml(b.title || "Sin título")}</div>
      <div class="card__meta">
        <span class="pill">${b.kind?.toUpperCase?.() || "?"}</span>
        <span class="pill">${bytesToNice(b.size || 0)}</span>
        <span class="pill">${new Date(b.addedAt).toLocaleString()}</span>
      </div>
      <div class="card__actions">
        <button class="btn btn--primary" data-open="${b.id}">Abrir</button>
        <button class="btn btn--danger" data-del="${b.id}">Eliminar</button>
      </div>
    `;
    bookGrid.appendChild(el);
  }

  bookGrid.querySelectorAll("[data-open]").forEach(btn => {
    btn.addEventListener("click", () => openBook(btn.getAttribute("data-open")));
  });
  bookGrid.querySelectorAll("[data-del]").forEach(btn => {
    btn.addEventListener("click", async () => {
      const id = btn.getAttribute("data-del");
      await dbDelete(id);
      await refreshLibrary();
    });
  });
}

function escapeHtml(s){
  return String(s).replace(/[&<>"]/g, (c) => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;" }[c]));
}

/* ---------------- Importar libro ---------------- */
filePicker.addEventListener("change", async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;

  const kind = guessType(file);
  if (kind === "unknown") {
    alert("Formato no soportado. Usa EPUB o PDF.");
    filePicker.value = "";
    return;
  }

  const buf = await file.arrayBuffer();
  const id = uid();

  const title = file.name.replace(/\.(epub|pdf)$/i, "");
  const book = {
    id,
    kind,
    title,
    filename: file.name,
    size: file.size,
    mime: file.type || (kind === "pdf" ? "application/pdf" : "application/epub+zip"),
    addedAt: Date.now(),
    progress: null, // epub: cfi string, pdf: page number
    blob: new Blob([buf], { type: file.type || "" })
  };

  await dbPut(book);
  filePicker.value = "";
  await refreshLibrary();
});

/* ---------------- Abrir libro ---------------- */
async function openBook(id){
  const book = await dbGet(id);
  if (!book) return;

  currentBook = book;
  readerTitle.textContent = book.title || "—";
  readerProgress.textContent = "Cargando…";
  showReader();

  if (book.kind === "epub") {
    pdfStage.hidden = true;
    epubStage.hidden = false;
    await openEpub(book);
    return;
  }

  if (book.kind === "pdf") {
    epubStage.hidden = true;
    pdfStage.hidden = false;
    await openPdf(book);
    return;
  }
}

btnBack.addEventListener("click", showLibrary);

btnDelete.addEventListener("click", async () => {
  if (!currentBook) return;
  const ok = confirm("¿Eliminar este libro de tu biblioteca local?");
  if (!ok) return;
  await dbDelete(currentBook.id);
  currentBook = null;
  await refreshLibrary();
  showLibrary();
});

/* ---------------- EPUB ---------------- */
async function openEpub(book){
  cleanupReader();
  readerProgress.textContent = "EPUB listo";
  const url = URL.createObjectURL(book.blob);

  epubBook = window.ePub(url);
  rendition = epubBook.renderTo("epubViewer", {
    width: "100%",
    height: "100%",
    flow: "paginated"
  });

  const start = book.progress || undefined;
  await rendition.display(start);

  rendition.on("relocated", async (location) => {
    epubLocationCfi = location?.start?.cfi || null;
    const pct = location?.start?.percentage;
    if (typeof pct === "number") {
      const p = Math.round(pct * 100);
      readerProgress.textContent = `Progreso: ${p}%`;
    } else {
      readerProgress.textContent = "Progreso actualizado";
    }
    // Persistir progreso
    if (currentBook && epubLocationCfi) {
      currentBook.progress = epubLocationCfi;
      await dbPut(currentBook);
    }
  });

  // Teclas
  window.onkeydown = (e) => {
    if (viewReader.hidden) return;
    if (e.key === "ArrowRight") rendition?.next();
    if (e.key === "ArrowLeft") rendition?.prev();
  };
}

btnPrev.addEventListener("click", () => {
  if (!currentBook) return;
  if (currentBook.kind === "epub") rendition?.prev();
  if (currentBook.kind === "pdf") pdfPrevPage();
});
btnNext.addEventListener("click", () => {
  if (!currentBook) return;
  if (currentBook.kind === "epub") rendition?.next();
  if (currentBook.kind === "pdf") pdfNextPage();
});

/* ---------------- PDF (pdf.js) ---------------- */
// pdf.js worker
if (window.pdfjsLib) {
  window.pdfjsLib.GlobalWorkerOptions.workerSrc = "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.worker.min.js";
}

async function openPdf(book){
  cleanupReader();
  readerProgress.textContent = "PDF cargando…";
  const data = await book.blob.arrayBuffer();

  pdfDoc = await window.pdfjsLib.getDocument({ data }).promise;
  pdfPages.textContent = String(pdfDoc.numPages);
  pdfPageNum = Math.min(Math.max(Number(book.progress || 1), 1), pdfDoc.numPages);
  pdfScale = 1.0;
  pdfZoom.textContent = "100%";
  await renderPdfPage();
  readerProgress.textContent = "PDF listo";
}

async function renderPdfPage(){
  if (!pdfDoc) return;
  const page = await pdfDoc.getPage(pdfPageNum);
  const viewport = page.getViewport({ scale: pdfScale });
  const ctx = pdfCanvas.getContext("2d");
  pdfCanvas.width = Math.floor(viewport.width);
  pdfCanvas.height = Math.floor(viewport.height);

  await page.render({ canvasContext: ctx, viewport }).promise;

  pdfPage.textContent = String(pdfPageNum);
  pdfZoom.textContent = `${Math.round(pdfScale * 100)}%`;

  // Persistir progreso
  if (currentBook) {
    currentBook.progress = pdfPageNum;
    await dbPut(currentBook);
    readerProgress.textContent = `Progreso: pág ${pdfPageNum} / ${pdfDoc.numPages}`;
  }
}

function pdfPrevPage(){
  if (!pdfDoc) return;
  pdfPageNum = Math.max(1, pdfPageNum - 1);
  renderPdfPage();
}
function pdfNextPage(){
  if (!pdfDoc) return;
  pdfPageNum = Math.min(pdfDoc.numPages, pdfPageNum + 1);
  renderPdfPage();
}
pdfPrev.addEventListener("click", pdfPrevPage);
pdfNext.addEventListener("click", pdfNextPage);

pdfZoomOut.addEventListener("click", () => {
  if (!pdfDoc) return;
  pdfScale = Math.max(0.5, pdfScale - 0.1);
  renderPdfPage();
});
pdfZoomIn.addEventListener("click", () => {
  if (!pdfDoc) return;
  pdfScale = Math.min(2.5, pdfScale + 0.1);
  renderPdfPage();
});

/* ---------------- TTS (SpeechSynthesis) ---------------- */
function stopTTS(){
  if (!("speechSynthesis" in window)) return;
  window.speechSynthesis.cancel();
  ttsSpeaking = false;
  ttsUtterance = null;
  btnStopTTS.disabled = true;
  btnTTS.disabled = false;
}

async function getTextForTTS(){
  if (!currentBook) return "";
  if (currentBook.kind === "pdf") {
    return `Estás en la página ${pdfPageNum}. Nota: en PDF, para lectura completa por voz se requiere extracción de texto avanzada. Aquí solo informo la página.`;
  }
  // EPUB: intentar extraer texto del contenido actual
  try {
    const contents = rendition?.getContents?.();
    const doc = contents?.[0]?.document;
    if (!doc) return "";
    const text = doc.body?.innerText || "";
    return text.replace(/\s+/g, " ").trim();
  } catch {
    return "";
  }
}

btnTTS.addEventListener("click", async () => {
  if (!("speechSynthesis" in window)) {
    alert("Tu navegador no soporta lectura en voz (SpeechSynthesis).");
    return;
  }
  const text = await getTextForTTS();
  if (!text) {
    alert("No pude obtener texto para leer. En EPUB suele funcionar; en PDF es limitado en este MVP.");
    return;
  }
  stopTTS();
  btnTTS.disabled = true;
  btnStopTTS.disabled = false;

  ttsUtterance = new SpeechSynthesisUtterance(text.slice(0, 12000)); // límite prudente
  ttsUtterance.lang = "es-ES";
  ttsUtterance.rate = 1.0;
  ttsUtterance.onend = () => stopTTS();
  ttsUtterance.onerror = () => stopTTS();

  ttsSpeaking = true;
  window.speechSynthesis.speak(ttsUtterance);
});

btnStopTTS.addEventListener("click", stopTTS);

/* ---------------- Init ---------------- */
refreshLibrary();

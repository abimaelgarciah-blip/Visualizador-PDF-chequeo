/* =========================================================
   Visualizador PDF tipo Flipbook
   - PDF.js  -> renderiza cada página a imagen
   - StPageFlip -> animación realista de paso de página
   - Web Audio -> sonido de hoja sintetizado (sin archivos)
   ========================================================= */

"use strict";

// Worker de PDF.js
if (window.pdfjsLib) {
  pdfjsLib.GlobalWorkerOptions.workerSrc =
    "https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js";
}

// ---- Estado ----
const state = {
  pageFlip: null,
  totalPages: 0,
  muted: false,
  zoom: 1,
};
const ZOOM = { min: 0.5, max: 2.5, step: 0.15 };

// ---- Elementos del DOM ----
const el = {
  stage: document.getElementById("stage"),
  dropzone: document.getElementById("dropzone"),
  flipWrap: document.getElementById("flipWrap"),
  flipbook: document.getElementById("flipbook"),
  loader: document.getElementById("loader"),
  loaderText: document.getElementById("loaderText"),

  fileInput: document.getElementById("fileInput"),
  btnOpen: document.getElementById("btnOpen"),
  btnOpenBig: document.getElementById("btnOpenBig"),

  btnPrev: document.getElementById("btnPrev"),
  btnNext: document.getElementById("btnNext"),
  navLeft: document.getElementById("navLeft"),
  navRight: document.getElementById("navRight"),
  pageInput: document.getElementById("pageInput"),
  pageCount: document.getElementById("pageCount"),

  btnZoomIn: document.getElementById("btnZoomIn"),
  btnZoomOut: document.getElementById("btnZoomOut"),
  zoomLabel: document.getElementById("zoomLabel"),

  btnSound: document.getElementById("btnSound"),
  btnFullscreen: document.getElementById("btnFullscreen"),
};

// =========================================================
//  SONIDO — rustido de papel sintetizado con Web Audio API
// =========================================================
let audioCtx = null;

function playFlipSound() {
  if (state.muted) return;
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === "suspended") audioCtx.resume();

    const ctx = audioCtx;
    const now = ctx.currentTime;
    const dur = 0.32;
    const size = Math.floor(ctx.sampleRate * dur);

    // Buffer de ruido con envolvente (ataque rápido + caída) -> "fff" de hoja
    const buffer = ctx.createBuffer(1, size, ctx.sampleRate);
    const ch = buffer.getChannelData(0);
    for (let i = 0; i < size; i++) {
      const t = i / size;
      const env = Math.pow(1 - t, 2.2) * Math.min(1, t * 12);
      ch[i] = (Math.random() * 2 - 1) * env;
    }

    const src = ctx.createBufferSource();
    src.buffer = buffer;

    // Filtro pasa-banda con barrido de frecuencia -> sensación de "swoosh"
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.Q.value = 0.7;
    filter.frequency.setValueAtTime(900, now);
    filter.frequency.exponentialRampToValueAtTime(2600, now + dur);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.4, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
    src.stop(now + dur);
  } catch (err) {
    /* el audio es opcional; ignorar fallos */
  }
}

// =========================================================
//  CARGA Y RENDER DEL PDF
// =========================================================
async function openFile(file) {
  if (!file || (file.type !== "application/pdf" && !/\.pdf$/i.test(file.name))) {
    alert("Por favor selecciona un archivo PDF válido.");
    return;
  }

  // Verifica que las librerías externas se hayan cargado
  if (typeof window.pdfjsLib === "undefined") {
    alert("No se cargó la librería PDF.js (revisa tu conexión a Internet).");
    return;
  }
  if (typeof window.St === "undefined" || typeof St.PageFlip === "undefined") {
    alert("No se cargó la librería del flipbook (revisa tu conexión a Internet).");
    return;
  }

  showLoader("Leyendo archivo…");
  const arrayBuffer = await file.arrayBuffer();

  let pdf;
  try {
    pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
    state.totalPages = pdf.numPages;

    const images = [];
    let ratio = 1.414; // alto/ancho por defecto (A4)

    for (let n = 1; n <= pdf.numPages; n++) {
      showLoader(`Procesando página ${n} de ${pdf.numPages}…`);
      const page = await pdf.getPage(n);

      const base = page.getViewport({ scale: 1 });
      if (n === 1) ratio = base.height / base.width;

      // Render a una resolución cómoda y nítida
      const targetWidth = 1100;
      const scale = targetWidth / base.width;
      const viewport = page.getViewport({ scale });

      const canvas = document.createElement("canvas");
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      await page.render({ canvasContext: ctx, viewport }).promise;
      images.push(canvas.toDataURL("image/jpeg", 0.85));
    }

    buildFlipbook(images, ratio);
  } catch (err) {
    console.error(err);
    hideLoader();
    const msg = (err && err.message) ? `\n\nDetalle: ${err.message}` : "";
    alert("No se pudo procesar el PDF. Puede estar dañado o protegido." + msg);
  }
}

// =========================================================
//  CONSTRUCCIÓN DEL FLIPBOOK
// =========================================================
function buildFlipbook(images, ratio) {
  // Limpia una instancia previa
  if (state.pageFlip) {
    try { state.pageFlip.destroy(); } catch (e) {}
    el.flipbook.innerHTML = "";
  }
  state.zoom = 1;
  el.flipbook.style.transform = "scale(1)";

  // Calcula dimensiones para una sola página dentro del escenario
  const availH = el.stage.clientHeight - 60;
  const availW = el.stage.clientWidth - 160;
  let h = availH;
  let w = h / ratio;
  if (w * 2 > availW) { w = availW / 2; h = w * ratio; }

  el.dropzone.hidden = true;
  el.flipWrap.hidden = false;

  state.pageFlip = new St.PageFlip(el.flipbook, {
    width: Math.round(w),
    height: Math.round(h),
    size: "stretch",
    minWidth: 280,
    maxWidth: 1400,
    minHeight: 350,
    maxHeight: 1800,
    drawShadow: true,
    flippingTime: 700,
    maxShadowOpacity: 0.5,
    showCover: true,
    usePortrait: true,
    autoSize: true,
    mobileScrollSupport: true,
  });

  state.pageFlip.loadFromImages(images);

  // Eventos
  state.pageFlip.on("flip", (e) => {
    updatePageUI(e.data + 1);
  });
  state.pageFlip.on("changeState", (e) => {
    if (e.data === "flipping" || e.data === "user_fold") playFlipSound();
  });

  enableControls(true);
  updatePageUI(1);
  hideLoader();
}

// =========================================================
//  CONTROLES E INTERFAZ
// =========================================================
function updatePageUI(current) {
  el.pageInput.value = current;
  el.pageInput.max = state.totalPages;
  el.pageCount.textContent = state.totalPages;

  const atStart = current <= 1;
  const atEnd = current >= state.totalPages;
  el.btnPrev.disabled = atStart;
  el.navLeft.disabled = atStart;
  el.btnNext.disabled = atEnd;
  el.navRight.disabled = atEnd;
}

function goPrev() { state.pageFlip && state.pageFlip.flipPrev(); }
function goNext() { state.pageFlip && state.pageFlip.flipNext(); }

function goToPage() {
  if (!state.pageFlip) return;
  let n = parseInt(el.pageInput.value, 10);
  if (isNaN(n)) return;
  n = Math.max(1, Math.min(state.totalPages, n));
  state.pageFlip.flip(n - 1);
}

function applyZoom(delta) {
  state.zoom = Math.max(ZOOM.min, Math.min(ZOOM.max, state.zoom + delta));
  el.flipbook.style.transform = `scale(${state.zoom})`;
  el.zoomLabel.textContent = `${Math.round(state.zoom * 100)}%`;
}

function toggleSound() {
  state.muted = !state.muted;
  el.btnSound.classList.toggle("is-muted", state.muted);
  el.btnSound.title = state.muted ? "Activar sonido" : "Desactivar sonido";
  if (!state.muted) playFlipSound(); // realimentación al activar
}

function toggleFullscreen() {
  if (!document.fullscreenElement) {
    el.stage.requestFullscreen?.();
  } else {
    document.exitFullscreen?.();
  }
}

function enableControls(on) {
  [
    el.btnPrev, el.btnNext, el.pageInput, el.btnZoomIn, el.btnZoomOut,
    el.btnSound, el.btnFullscreen,
  ].forEach((node) => { node.disabled = !on; });
}

// ---- Loader ----
function showLoader(text) {
  el.loaderText.textContent = text || "Procesando…";
  el.loader.hidden = false;
}
function hideLoader() { el.loader.hidden = true; }

// =========================================================
//  EVENTOS DE LA UI
// =========================================================
el.btnOpen.addEventListener("click", () => el.fileInput.click());
el.btnOpenBig.addEventListener("click", () => el.fileInput.click());
el.fileInput.addEventListener("change", (e) => {
  if (e.target.files[0]) openFile(e.target.files[0]);
  e.target.value = ""; // permite reabrir el mismo archivo
});

el.btnPrev.addEventListener("click", goPrev);
el.btnNext.addEventListener("click", goNext);
el.navLeft.addEventListener("click", goPrev);
el.navRight.addEventListener("click", goNext);
el.pageInput.addEventListener("change", goToPage);

el.btnZoomIn.addEventListener("click", () => applyZoom(ZOOM.step));
el.btnZoomOut.addEventListener("click", () => applyZoom(-ZOOM.step));
el.btnSound.addEventListener("click", toggleSound);
el.btnFullscreen.addEventListener("click", toggleFullscreen);

// Teclado
document.addEventListener("keydown", (e) => {
  if (!state.pageFlip) return;
  if (e.key === "ArrowLeft") goPrev();
  else if (e.key === "ArrowRight") goNext();
  else if (e.key === "+" || e.key === "=") applyZoom(ZOOM.step);
  else if (e.key === "-") applyZoom(-ZOOM.step);
});

// Arrastrar y soltar
["dragenter", "dragover"].forEach((evt) =>
  el.dropzone.addEventListener(evt, (e) => {
    e.preventDefault();
    el.dropzone.classList.add("is-dragover");
  })
);
["dragleave", "drop"].forEach((evt) =>
  el.dropzone.addEventListener(evt, (e) => {
    e.preventDefault();
    el.dropzone.classList.remove("is-dragover");
  })
);
el.dropzone.addEventListener("drop", (e) => {
  const file = e.dataTransfer.files[0];
  if (file) openFile(file);
});

import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { XRHandModelFactory } from "three/addons/webxr/XRHandModelFactory.js";
import { XRControllerModelFactory } from "three/addons/webxr/XRControllerModelFactory.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { createKoala } from "./koala.js?v=15";
import { createGaze } from "./gaze.js?v=1";
import { createSkylightAndSnow } from "./skylight.js?v=8";
import { createLenticularFrame } from "./lenticular.js?v=4";
import { createNightAndTreeLights } from "./night_tree.js?v=13";

// ============================================================================
// 1. Catalogo Fotolibri (puoi personalizzarlo aggiungendo foto reali in books.json)
// ============================================================================
const DEFAULT_BOOKS = [
  {
    id: "montagna",
    title: "Alpi & Tramonti",
    subtitle: "Fotolibro Viaggi • 2026",
    coverColor: "#1e3a5f",
    accentColor: "#38bdf8",
    pages: [
      { title: "Alba sul Ghiacciaio", caption: "Quota 3.100m — luce fredda del mattino", bg: ["#0f172a", "#38bdf8"], motif: "mountains" },
      { title: "Sentiero nel Bosco", caption: "Abeti e nebbia tra i tornanti", bg: ["#064e3b", "#34d399"], motif: "forest" },
      { title: "Lago Alpino", caption: "Riflessi immobili prima del tramonto", bg: ["#1e1b4b", "#818cf8"], motif: "lake" },
      { title: "Rifugio di Notte", caption: "Via Lattea sopra le vette", bg: ["#090d16", "#f472b6"], motif: "stars" },
      { title: "Vetta Finale", caption: "Panorama a 360° sulla valle", bg: ["#31102f", "#fb923c"], motif: "sun" },
      { title: "Fine Capitolo", caption: "Stampato su carta cotone opaca", bg: ["#1f2937", "#94a3b8"], motif: "minimal" },
    ],
  },
  {
    id: "bachata",
    title: "Serata Bachata",
    subtitle: "Ricordi in Movimento",
    coverColor: "#4c1d45",
    accentColor: "#f472b6",
    pages: [
      { title: "Luci in Pista", caption: "Atmosfera calda e riflessi neon", bg: ["#2e1065", "#ec4899"], motif: "neon" },
      { title: "Primo Giro", caption: "Movimento fluido e connessione", bg: ["#4c0519", "#fb7185"], motif: "rings" },
      { title: "Dettagli & Ritmo", caption: "Scatto rubato a 60 fps", bg: ["#1e1b4b", "#22d3ee"], motif: "waves" },
      { title: "Applauso Finale", caption: "Chiusura sul tempo forte", bg: ["#27272a", "#facc15"], motif: "stars" },
    ],
  },
  {
    id: "architettura",
    title: "Geometrie & Luce",
    subtitle: "Studio Minimal",
    coverColor: "#1f2937",
    accentColor: "#f59e0b",
    pages: [
      { title: "Ombrenette", caption: "Tagli di luce su cemento a vista", bg: ["#18181b", "#f59e0b"], motif: "arch" },
      { title: "Scala Elicoidale", caption: "Prospettiva zenitale in bianco e nero", bg: ["#09090b", "#e4e4e7"], motif: "rings" },
      { title: "Vetro e Acciaio", caption: "Riflessi dorati al crepuscolo", bg: ["#1e293b", "#fbbf24"], motif: "grid" },
      { title: "Note di Stampa", caption: "Edizione limitata rilegata a mano", bg: ["#111827", "#60a5fa"], motif: "minimal" },
    ],
  },
];

let BOOKS = []; // Fotolibri disattivati

// ============================================================================
// 2. Generatore Texture Stampate ad Alta Nitidezza
// ============================================================================
const texLoader = new THREE.TextureLoader();

function makeProceduralPageTexture(pageData, pageNum, isCover = false, bookTitle = "") {
  const w = 1024;
  const h = 1280;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");

  if (isCover) {
    // Copertina rigida telata/satinata
    ctx.fillStyle = pageData.coverColor || "#1e293b";
    ctx.fillRect(0, 0, w, h);

    // Sottile grana tessile
    ctx.fillStyle = "rgba(255,255,255,0.03)";
    for (let y = 0; y < h; y += 6) ctx.fillRect(0, y, w, 2);

    // Finestra foto centrale
    const pad = 110;
    const grad = ctx.createLinearGradient(pad, 240, w - pad, 860);
    grad.addColorStop(0, pageData.pages[0].bg[0]);
    grad.addColorStop(1, pageData.pages[0].bg[1]);
    ctx.fillStyle = grad;
    ctx.fillRect(pad, 260, w - pad * 2, 560);

    drawMotif(ctx, pageData.pages[0].motif, pad, 260, w - pad * 2, 560);

    // Bordo oro/accento
    ctx.strokeStyle = pageData.accentColor || "#38bdf8";
    ctx.lineWidth = 6;
    ctx.strokeRect(pad - 12, 248, w - (pad - 12) * 2, 584);

    // Titolo copertina
    ctx.fillStyle = "#f8fafc";
    ctx.textAlign = "center";
    ctx.font = "bold 62px Georgia, serif";
    ctx.fillText(pageData.title, w / 2, 955);

    ctx.fillStyle = "#cbd5e1";
    ctx.font = "30px sans-serif";
    ctx.fillText(pageData.subtitle || "Fotolibro Stampato", w / 2, 1020);
  } else {
    // Pagina interna: carta fotografica bianco caldo con margine bianco
    ctx.fillStyle = "#f6f4ef";
    ctx.fillRect(0, 0, w, h);

    // Leggera ombra verso la rilegatura centrale
    const gutterGrad = ctx.createLinearGradient(0, 0, 70, 0);
    gutterGrad.addColorStop(0, "rgba(0,0,0,0.16)");
    gutterGrad.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = gutterGrad;
    ctx.fillRect(0, 0, 70, h);

    // Area fotografica con bordo bianco stile fotolibro stampato
    const m = 78;
    const photoW = w - m * 2;
    const photoH = 820;
    const grad = ctx.createLinearGradient(m, 110, m + photoW, 110 + photoH);
    grad.addColorStop(0, pageData.bg[0]);
    grad.addColorStop(1, pageData.bg[1]);
    ctx.fillStyle = grad;
    ctx.fillRect(m, 110, photoW, photoH);

    drawMotif(ctx, pageData.motif, m, 110, photoW, photoH);

    // Cornice sottile attorno alla foto
    ctx.strokeStyle = "rgba(0,0,0,0.12)";
    ctx.lineWidth = 3;
    ctx.strokeRect(m, 110, photoW, photoH);

    // Didascalia tipografica sotto la foto
    ctx.fillStyle = "#1e293b";
    ctx.textAlign = "left";
    ctx.font = "bold 46px Georgia, serif";
    ctx.fillText(pageData.title, m, 1015);

    ctx.fillStyle = "#475569";
    ctx.font = "30px sans-serif";
    ctx.fillText(pageData.caption, m, 1075);

    // Numero pagina & nome libro
    ctx.fillStyle = "#94a3b8";
    ctx.font = "24px sans-serif";
    ctx.fillText(bookTitle.toUpperCase(), m, 1195);
    ctx.textAlign = "right";
    ctx.fillText(`Pag. ${pageNum}`, w - m, 1195);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function drawMotif(ctx, motif, x, y, w, h) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();

  if (motif === "mountains") {
    ctx.fillStyle = "rgba(255,255,255,0.16)";
    ctx.beginPath();
    ctx.moveTo(x, y + h);
    ctx.lineTo(x + w * 0.28, y + h * 0.35);
    ctx.lineTo(x + w * 0.55, y + h * 0.72);
    ctx.lineTo(x + w * 0.78, y + h * 0.28);
    ctx.lineTo(x + w, y + h);
    ctx.closePath();
    ctx.fill();
  } else if (motif === "forest") {
    for (let i = 0; i < 12; i++) {
      const tx = x + (i / 11) * w;
      const th = h * (0.35 + ((i * 37) % 30) / 100);
      ctx.fillStyle = "rgba(0,0,0,0.22)";
      ctx.beginPath();
      ctx.moveTo(tx, y + h - th);
      ctx.lineTo(tx - 55, y + h);
      ctx.lineTo(tx + 55, y + h);
      ctx.closePath();
      ctx.fill();
    }
  } else if (motif === "sun" || motif === "neon") {
    ctx.fillStyle = "rgba(255,255,255,0.25)";
    ctx.beginPath();
    ctx.arc(x + w * 0.5, y + h * 0.42, w * 0.22, 0, Math.PI * 2);
    ctx.fill();
  } else if (motif === "rings") {
    ctx.strokeStyle = "rgba(255,255,255,0.28)";
    ctx.lineWidth = 8;
    for (let r = 60; r <= 280; r += 55) {
      ctx.beginPath();
      ctx.arc(x + w * 0.5, y + h * 0.5, r, 0, Math.PI * 2);
      ctx.stroke();
    }
  } else if (motif === "stars") {
    ctx.fillStyle = "rgba(255,255,255,0.75)";
    for (let i = 0; i < 65; i++) {
      const sx = x + ((i * 197) % w);
      const sy = y + ((i * 313) % (h * 0.75));
      ctx.beginPath();
      ctx.arc(sx, sy, (i % 3) + 1.5, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (motif === "arch" || motif === "grid") {
    ctx.strokeStyle = "rgba(255,255,255,0.22)";
    ctx.lineWidth = 5;
    for (let gx = x + 60; gx < x + w; gx += 90) {
      ctx.beginPath(); ctx.moveTo(gx, y); ctx.lineTo(gx, y + h); ctx.stroke();
    }
    for (let gy = y + 60; gy < y + h; gy += 90) {
      ctx.beginPath(); ctx.moveTo(x, gy); ctx.lineTo(x + w, gy); ctx.stroke();
    }
  } else if (motif === "waves" || motif === "lake") {
    ctx.strokeStyle = "rgba(255,255,255,0.26)";
    ctx.lineWidth = 6;
    for (let wy = y + h * 0.45; wy < y + h; wy += 42) {
      ctx.beginPath();
      for (let wx = x; wx <= x + w; wx += 20) {
        const dy = Math.sin((wx - x) * 0.025 + wy) * 14;
        if (wx === x) ctx.moveTo(wx, wy + dy);
        else ctx.lineTo(wx, wy + dy);
      }
      ctx.stroke();
    }
  }
  ctx.restore();
}

function getPageTexture(book, pageIndex) {
  if (pageIndex < 0 || pageIndex >= book.pages.length) {
    return makeProceduralPageTexture({ title: "", caption: "", bg: ["#e2e8f0", "#cbd5e1"], motif: "minimal" }, pageIndex + 1, false, book.title);
  }
  const p = book.pages[pageIndex];
  if (p.image) {
    const tex = texLoader.load(p.image);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }
  return makeProceduralPageTexture(p, pageIndex + 1, false, book.title);
}

// ============================================================================
// 3. Setup Scena Three.js + WebXR Passthrough
// ============================================================================
const container = document.getElementById("canvas-container");
const statusText = document.getElementById("status-text");
const arBtn = document.getElementById("ar-btn");

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(55, window.innerWidth / window.innerHeight, 0.05, 30);
camera.position.set(0, 1.38, 0.35);

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setClearColor(0x000000, 0); // Trasparente per Passthrough Quest 3!
renderer.xr.enabled = true;
renderer.shadowMap.enabled = true;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.96;
container.appendChild(renderer.domElement);

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 1.15, -0.75);
controls.update();

// Luci morbide uniformi da galleria 360° con luminosità naturale (non sovraesposte in Passthrough!)
const hemi = new THREE.HemisphereLight(0xffffff, 0xcbd5e1, 1.08);
scene.add(hemi);
const dirLight = new THREE.DirectionalLight(0xfffbeb, 0.82);
dirLight.position.set(0.8, 2.4, 1.2);
dirLight.castShadow = true;
scene.add(dirLight);
const fillLight = new THREE.DirectionalLight(0xf8fafc, 0.52);
fillLight.position.set(-1.2, 1.8, -1.0);
scene.add(fillLight);
const rimLight = new THREE.DirectionalLight(0xdbeafe, 0.65);
rimLight.position.set(-1.2, 1.8, -1.4);
scene.add(rimLight);
const nightTree = createNightAndTreeLights(scene, { hemi, dirLight, fillLight, rimLight });

// ============================================================================
// 4. Libreria Fluttuante + Persistenza Posizione (localStorage + WebXR Anchors)
// ============================================================================
const STORAGE_KEY = "photobooks_layout_v1";
const DEFAULT_READER_POSE = { pos: [0, 1.12, -0.56], rotY: 0 };

const interactables = [];
const physicalBooks = new Map(); // book.id -> { book, idx, group, mesh, defaultPos, defaultRotY }
let openBookId = null;
let selectedBookId = null;

function getDefaultBookPose(idx, count) {
  const spread = 0.30;
  return {
    pos: [(idx - (count - 1) / 2) * spread, 0.92, -0.78],
    rotY: 0,
  };
}

function buildPhysicalBooks() {
  const count = BOOKS.length;
  BOOKS.forEach((book, idx) => {
    const pose = getDefaultBookPose(idx, count);
    const group = new THREE.Group();
    group.position.set(...pose.pos);
    group.rotation.y = pose.rotY;

    const bw = 0.22;
    const bh = 0.29;
    const bd = 0.028;

    const coverTex = book.coverImage
      ? texLoader.load(book.coverImage)
      : makeProceduralPageTexture(book, 0, true, book.title);
    coverTex.colorSpace = THREE.SRGBColorSpace;

    const spineMat = new THREE.MeshStandardMaterial({ color: book.coverColor || 0x1e293b, roughness: 0.48 });
    const paperEdgeMat = new THREE.MeshStandardMaterial({ color: 0xf1ede4, roughness: 0.85 });
    const frontMat = new THREE.MeshStandardMaterial({ map: coverTex, roughness: 0.35 });

    // Ordine facce BoxGeometry: +X (taglio), -X (dorso), +Y, -Y, +Z (fronte), -Z (retro)
    // Ruotiamo -90° su X così il fotolibro giace piatto sul tavolo con la copertina rivolta verso l'alto
    const bookMesh = new THREE.Mesh(
      new THREE.BoxGeometry(bw, bh, bd),
      [paperEdgeMat, spineMat, paperEdgeMat, paperEdgeMat, frontMat, spineMat]
    );
    bookMesh.rotation.x = -Math.PI / 2;
    bookMesh.position.y = bd / 2;
    bookMesh.userData = { action: "physicalBook", bookIndex: idx, bookId: book.id };
    group.add(bookMesh);

    scene.add(group);
    interactables.push(bookMesh);
    physicalBooks.set(book.id, {
      book,
      idx,
      group,
      mesh: bookMesh,
      defaultPos: pose.pos,
      defaultRotY: pose.rotY,
    });
  });
}

// ============================================================================
// 5. Lettore Fotolibro 3D Aperto con Pagine Sfoglia-Curva Realistiche
// ============================================================================
const readerGroup = new THREE.Group();
readerGroup.position.set(0, 1.12, -0.56);
readerGroup.rotation.x = -0.45; // Inclinazione ergonomica da lettura
readerGroup.visible = false;
scene.add(readerGroup);

const PAGE_W = 0.24;
const PAGE_H = 0.30;
const PAGE_SEG_X = 24; // Suddivisione per curvare la carta in 3D durante lo sfoglio

let currentBook = null;
let currentSpread = 0; // 0 => pagine 0-1, 1 => pagine 2-3, ecc.
let flipAnim = null;   // { dir: +1|-1, progress: 0..1 }

// Elementi statici del libro aperto
const openLeftCover = new THREE.Mesh(
  new THREE.BoxGeometry(PAGE_W + 0.015, PAGE_H + 0.018, 0.008),
  new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5 })
);
openLeftCover.position.set(-PAGE_W / 2 - 0.006, 0, -0.01);
readerGroup.add(openLeftCover);

const openRightCover = new THREE.Mesh(
  new THREE.BoxGeometry(PAGE_W + 0.015, PAGE_H + 0.018, 0.008),
  new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5 })
);
openRightCover.position.set(PAGE_W / 2 + 0.006, 0, -0.01);
readerGroup.add(openRightCover);

// Blocchi spessore pagine sotto sinistra/destra
const leftStack = new THREE.Mesh(
  new THREE.BoxGeometry(PAGE_W, PAGE_H, 0.008),
  new THREE.MeshStandardMaterial({ color: 0xefeae0, roughness: 0.85 })
);
leftStack.position.set(-PAGE_W / 2 - 0.002, 0, -0.003);
readerGroup.add(leftStack);

const rightStack = new THREE.Mesh(
  new THREE.BoxGeometry(PAGE_W, PAGE_H, 0.008),
  new THREE.MeshStandardMaterial({ color: 0xefeae0, roughness: 0.85 })
);
rightStack.position.set(PAGE_W / 2 + 0.002, 0, -0.003);
readerGroup.add(rightStack);

// Pagine visibili sinistra e destra
const leftPageMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.45 });
const leftPageMesh = new THREE.Mesh(new THREE.PlaneGeometry(PAGE_W, PAGE_H), leftPageMat);
leftPageMesh.position.set(-PAGE_W / 2 - 0.002, 0, 0.002);
leftPageMesh.userData = { action: "prevPage" };
readerGroup.add(leftPageMesh);
interactables.push(leftPageMesh);

const rightPageMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.45 });
const rightPageMesh = new THREE.Mesh(new THREE.PlaneGeometry(PAGE_W, PAGE_H), rightPageMat);
rightPageMesh.position.set(PAGE_W / 2 + 0.002, 0, 0.002);
rightPageMesh.userData = { action: "nextPage" };
readerGroup.add(rightPageMesh);
interactables.push(rightPageMesh);

// Pagina animata con curvatura reale (fronte + retro)
const flipPivot = new THREE.Group();
flipPivot.position.set(0, 0, 0.003);
flipPivot.visible = false;
readerGroup.add(flipPivot);

function createCurvablePageGeo() {
  const geo = new THREE.PlaneGeometry(PAGE_W, PAGE_H, PAGE_SEG_X, 1);
  // Sposta il perno dal centro al bordo sinistro (la rilegatura x=0)
  geo.translate(PAGE_W / 2, 0, 0);
  return geo;
}

const flipFrontGeo = createCurvablePageGeo();
const flipBackGeo = createCurvablePageGeo();
const flipFrontOrig = flipFrontGeo.attributes.position.array.slice();

const flipFrontMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.42, side: THREE.FrontSide });
const flipBackMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.42, side: THREE.BackSide });

const flipFrontMesh = new THREE.Mesh(flipFrontGeo, flipFrontMat);
const flipBackMesh = new THREE.Mesh(flipBackGeo, flipBackMat);
flipPivot.add(flipFrontMesh);
flipPivot.add(flipBackMesh);

function applyPageCurl(progress) {
  // progress: 0 (a destra) -> 1 (a sinistra)
  const angle = -progress * Math.PI;
  const bendStrength = Math.sin(progress * Math.PI) * 0.055; // Arco morbido della carta

  for (const geo of [flipFrontGeo, flipBackGeo]) {
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const ox = flipFrontOrig[i * 3];
      const oy = flipFrontOrig[i * 3 + 1];
      const u = ox / PAGE_W; // 0 vicino al dorso, 1 sul bordo esterno

      // Curvatura naturale della carta durante la rotazione
      const localAngle = angle * (0.85 + 0.15 * u);
      const nx = Math.cos(localAngle) * ox;
      const nz = -Math.sin(localAngle) * ox + Math.sin(u * Math.PI) * bendStrength;
      pos.setXYZ(i, nx, oy, nz);
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
  }
}

// Bottoni 3D con stile dinamico (es. flash VERDE su Salva Stanza!)
function makeActionButton(label, x, y, z, action, width = 0.14, color = 0x1e293b) {
  const c = document.createElement("canvas");
  c.width = Math.round(256 * (width / 0.14));
  c.height = 80;
  const ctx = c.getContext("2d");
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;

  const defaultBg = action === "saveRoom" ? "#14532d" : "#0f172a";
  const defaultBorder = action === "saveRoom" ? "#4ade80" : action.startsWith("grab") ? "#f59e0b" : "#38bdf8";

  function drawBtn(text, bg = defaultBg, border = defaultBorder, textColor = "#f8fafc") {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.strokeStyle = border;
    ctx.lineWidth = 5;
    ctx.strokeRect(4, 4, c.width - 8, c.height - 8);
    ctx.fillStyle = textColor;
    ctx.font = "bold 28px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, c.width / 2, c.height / 2);
    tex.needsUpdate = true;
  }
  drawBtn(label);

  const mat = new THREE.MeshBasicMaterial({ map: tex });
  const sideMat = new THREE.MeshBasicMaterial({ color });
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, 0.044, 0.012), [
    sideMat, sideMat, sideMat, sideMat, mat, sideMat,
  ]);
  mesh.position.set(x, y, z);
  mesh.userData = {
    action,
    defaultLabel: label,
    setStyle: (t, bg, border) => drawBtn(t, bg, border),
    resetStyle: () => drawBtn(label),
  };
  interactables.push(mesh);
  return mesh;
}

readerGroup.add(makeActionButton("‹ Prec", -0.24, -PAGE_H / 2 - 0.055, 0.005, "prevPage", 0.11));
readerGroup.add(makeActionButton("Chiudi", -0.10, -PAGE_H / 2 - 0.055, 0.005, "closeBook", 0.12));
readerGroup.add(makeActionButton("✋ Sposta", 0.06, -PAGE_H / 2 - 0.055, 0.005, "grabReader", 0.14));
readerGroup.add(makeActionButton("Succ ›", 0.22, -PAGE_H / 2 - 0.055, 0.005, "nextPage", 0.11));
readerGroup.add(makeActionButton("∠ Inclina −", -0.09, -PAGE_H / 2 - 0.112, 0.005, "tiltReaderDown", 0.15));
readerGroup.add(makeActionButton("∠ Inclina +", 0.09, -PAGE_H / 2 - 0.112, 0.005, "tiltReaderUp", 0.15));

function refreshSpreadTextures() {
  if (!currentBook) return;
  const leftIdx = currentSpread * 2 - 1;
  const rightIdx = currentSpread * 2;
  leftPageMat.map = leftIdx >= 0
    ? getPageTexture(currentBook, leftIdx)
    : makeProceduralPageTexture(currentBook, 0, true, currentBook.title);
  leftPageMat.needsUpdate = true;

  rightPageMat.map = rightIdx < currentBook.pages.length
    ? getPageTexture(currentBook, rightIdx)
    : makeProceduralPageTexture({ title: "Fine Fotolibro", caption: "Torna alla libreria per sceglierne un altro", bg: ["#0f172a", "#334155"], motif: "minimal" }, rightIdx + 1, false, currentBook.title);
  rightPageMat.needsUpdate = true;

  const col = new THREE.Color(currentBook.coverColor || "#1e293b");
  openLeftCover.material.color.copy(col);
  openRightCover.material.color.copy(col);
}

function getCurrentReaderKey() {
  return openBookId ? `reader:${openBookId}` : "reader";
}

function tiltOpenBook(deltaX) {
  if (!readerGroup.visible || !openBookId) return;
  readerGroup.rotation.x = THREE.MathUtils.clamp(readerGroup.rotation.x + deltaX, -1.48, 0.35);
  saveLayout(getCurrentReaderKey());
  setStatus(`∠ Inclinazione fotolibro: ${Math.round(THREE.MathUtils.radToDeg(readerGroup.rotation.x))}°`, "#7dd3fc");
}

function openBook(idx) {
  if (openBookId && readerGroup.visible) {
    saveLayout(getCurrentReaderKey());
  }
  if (openBookId && physicalBooks.has(openBookId)) {
    physicalBooks.get(openBookId).group.visible = true;
  }
  currentBook = BOOKS[idx];
  openBookId = currentBook.id;
  selectedBookId = currentBook.id;
  const rKey = getCurrentReaderKey();
  const entry = physicalBooks.get(openBookId);
  if (entry) {
    entry.group.visible = false;
    const allSaved = readSavedLayout();
    const saved = allSaved[rKey];
    let placed = false;

    // 1. Priorità massima: posizione ancorata alla roomAnchor (stabile tra sessioni e recenter!)
    if (saved && saved.anchorRel && lastAnchorFrame) {
      const world = fromAnchorRel(saved.anchorRel, lastAnchorFrame);
      if (world) {
        readerGroup.position.set(world.pos[0], world.pos[1], world.pos[2]);
        readerGroup.rotation.y = world.rotY;
        readerGroup.rotation.x = typeof saved.rotX === "number" ? saved.rotX : -0.45;
        placed = true;
      }
    }
    // 2. Fallback roccioso: offset salvato rispetto al libro chiuso sul tavolo!
    if (!placed && saved && saved.bookRel) {
      const bq = new THREE.Quaternion().setFromAxisAngle(UP_AXIS, entry.group.rotation.y);
      _tmpVecA.set(saved.bookRel.pos[0], saved.bookRel.pos[1], saved.bookRel.pos[2]).applyQuaternion(bq).add(entry.group.position);
      readerGroup.position.copy(_tmpVecA);
      readerGroup.rotation.y = entry.group.rotation.y + (saved.bookRel.rotY || 0);
      readerGroup.rotation.x = typeof saved.rotX === "number" ? saved.rotX : -0.45;
      placed = true;
    }
    // 3. Solo in anteprima 2D (non AR!) usa saved.pos; in AR mai usare un vecchio local-floor scaduto!
    if (!placed && !renderer.xr.isPresenting && saved && Array.isArray(saved.pos)) {
      readerGroup.position.fromArray(saved.pos);
      readerGroup.rotation.y = saved.rotY || 0;
      readerGroup.rotation.x = typeof saved.rotX === "number" ? saved.rotX : -0.45;
      placed = true;
    }
    // 4. Prima apertura: sopra il libro chiuso sul tavolo
    if (!placed) {
      readerGroup.position.set(
        entry.group.position.x,
        Math.max(entry.group.position.y + 0.24, 1.05),
        entry.group.position.z + 0.06
      );
      readerGroup.rotation.y = entry.group.rotation.y;
      readerGroup.rotation.x = -0.45;
    }
  }
  currentSpread = 0;
  flipAnim = null;
  flipPivot.visible = false;
  refreshSpreadTextures();
  readerGroup.visible = true;
  setStatus(`📖 "${currentBook.title}" aperto (Grip o ∠ per posizionare)`, "#7dd3fc");
}

function closeBook() {
  if (openBookId && readerGroup.visible) {
    saveLayout(getCurrentReaderKey());
  }
  readerGroup.visible = false;
  if (openBookId && physicalBooks.has(openBookId)) {
    physicalBooks.get(openBookId).group.visible = true;
  }
  openBookId = null;
  currentBook = null;
  statusText.textContent = "Fotolibro rimesso sul tavolo. Prendine uno per sfogliarlo o spostalo col Grip/trascinamento.";
}

function triggerFlip(dir) {
  if (!currentBook || flipAnim) return;
  const maxSpread = Math.ceil(currentBook.pages.length / 2);
  if (dir > 0 && currentSpread >= maxSpread) return;
  if (dir < 0 && currentSpread <= 0) return;

  if (dir > 0) {
    // Sfoglia avanti: pagina attuale destra -> pagina successiva sinistra
    const frontIdx = currentSpread * 2;
    const backIdx = currentSpread * 2 + 1;
    flipFrontMat.map = getPageTexture(currentBook, frontIdx);
    flipBackMat.map = getPageTexture(currentBook, backIdx);
    flipFrontMat.needsUpdate = true;
    flipBackMat.needsUpdate = true;

    // La pagina destra sottostante mostra gia' lo spread successivo
    const nextRightIdx = (currentSpread + 1) * 2;
    rightPageMat.map = nextRightIdx < currentBook.pages.length
      ? getPageTexture(currentBook, nextRightIdx)
      : makeProceduralPageTexture({ title: "Fine Fotolibro", caption: "Torna alla libreria", bg: ["#0f172a", "#334155"], motif: "minimal" }, nextRightIdx + 1, false, currentBook.title);
    rightPageMat.needsUpdate = true;

    flipAnim = { dir: 1, progress: 0 };
  } else {
    // Sfoglia indietro
    const prevRightIdx = (currentSpread - 1) * 2;
    const prevLeftIdx = (currentSpread - 1) * 2 - 1;
    flipFrontMat.map = getPageTexture(currentBook, prevRightIdx);
    flipBackMat.map = getPageTexture(currentBook, prevRightIdx + 1);
    flipFrontMat.needsUpdate = true;
    flipBackMat.needsUpdate = true;

    leftPageMat.map = prevLeftIdx >= 0
      ? getPageTexture(currentBook, prevLeftIdx)
      : makeProceduralPageTexture(currentBook, 0, true, currentBook.title);
    leftPageMat.needsUpdate = true;

    flipAnim = { dir: -1, progress: 1 };
  }
  flipPivot.visible = true;
  applyPageCurl(flipAnim.progress);
}

// ============================================================================
// 6. Controller + Hand Tracking + Grab & Persistenza Spaziale
// ============================================================================
const raycaster = new THREE.Raycaster();
const tempMatrix = new THREE.Matrix4();
const tempVec = new THREE.Vector3();
const tempQuat = new THREE.Quaternion();
const tempEuler = new THREE.Euler(0, 0, 0, "YXZ");
const handModelFactory = new XRHandModelFactory();
const controllerModelFactory = new XRControllerModelFactory();

const controllers = [];
const hands = [];
const pointerDots = [];

// Stato presa e spostamento + Single Persistent Room Anchor (__room_root__)
let grabState = null; // { group, key, controller, offsetPos, startCtrlYaw, startGroupYaw }
let roomAnchor = null;           // Unica XRAnchor persistente per tutta la stanza Quest 3!
let lastAnchorFrame = null;      // { pos: Vector3, yaw: number, quat: Quaternion } dell'ancora nel frame corrente
let appliedAnchorFrame = null;   // Ultima posa ancora effettivamente applicata (con deadzone anti-vibrazione!)
let pendingAnchorRestore = false;
let pendingSaveRoomInXR = false;
let anchorBusy = false;
let roomRelApplied = false;
const restoredKeys = new Set();  // Chiavi già riposizionate rispetto all'ancora stanza

let saveRoomBtnMesh = null;
let snapBtnMesh = null;
let skylightBtnMesh = null;
let snapEnabled = false; // OFF di default: posizionamento 100% libero senza ribaltamenti al rilascio!
let saveBtnTimer = null;
let updatePanelStatus = () => {};

// Lucchetti per bloccare singoli oggetti ("asset:<id>" o "koala")
const lockedKeys = new Set();
const lockBtnMeshes = new Map(); // key -> THREE.Mesh

function isLocked(key) {
  return Boolean(key && lockedKeys.has(key));
}

function refreshLockButtonVisual(key) {
  const btn = lockBtnMeshes.get(key);
  if (!btn?.userData?.setStyle) return;
  if (lockedKeys.has(key)) {
    btn.userData.setStyle("🔒", "#991b1b", "#fca5a5");
  } else {
    btn.userData.setStyle("🔓", "#0f172a", "#38bdf8");
  }
}

function toggleLock(key) {
  if (!key) return;
  if (lockedKeys.has(key)) lockedKeys.delete(key);
  else lockedKeys.add(key);
  refreshLockButtonVisual(key);
  const data = readSavedLayout();
  data.locked = Array.from(lockedKeys);
  persistLayoutData(data);
  pulseHaptics(0.45, 70);
  setStatus(lockedKeys.has(key) ? "🔒 Oggetto bloccato!" : "🔓 Oggetto sbloccato!", lockedKeys.has(key) ? "#fca5a5" : "#86efac");
}

function setStatus(msg, color = "#cbd5e1") {
  statusText.textContent = msg;
  updatePanelStatus(msg, color);
}

function pulseHaptics(intensity = 0.65, durationMs = 110) {
  const session = renderer.xr.getSession();
  if (!session) return;
  for (const src of session.inputSources) {
    const act = src.gamepad?.hapticActuators?.[0];
    if (act && typeof act.pulse === "function") {
      try { act.pulse(intensity, durationMs); } catch (_) {}
    }
  }
}

function flashSaveButton(label, bg = "#16a34a", border = "#86efac", durationMs = 2800) {
  if (!saveRoomBtnMesh?.userData?.setStyle) return;
  saveRoomBtnMesh.userData.setStyle(label, bg, border);
  clearTimeout(saveBtnTimer);
  saveBtnTimer = setTimeout(() => {
    saveRoomBtnMesh?.userData?.resetStyle?.();
  }, durationMs);
}

const UP_AXIS = new THREE.Vector3(0, 1, 0);
const _tmpVecA = new THREE.Vector3();
const _tmpQuatA = new THREE.Quaternion();
const _tmpQuatInv = new THREE.Quaternion();
const _tmpFwd = new THREE.Vector3();

let cachedLayoutData = null;

function readSavedLayout() {
  if (cachedLayoutData) return cachedLayoutData;
  try {
    cachedLayoutData = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
  } catch (_) {
    cachedLayoutData = {};
  }
  return cachedLayoutData;
}

function toAnchorRel(posArr, rotY, aFrame = lastAnchorFrame) {
  if (!aFrame) return null;
  _tmpQuatInv.copy(aFrame.quat).invert();
  _tmpVecA.set(posArr[0] - aFrame.pos.x, posArr[1] - aFrame.pos.y, posArr[2] - aFrame.pos.z);
  _tmpVecA.applyQuaternion(_tmpQuatInv);
  return {
    pos: [_tmpVecA.x, _tmpVecA.y, _tmpVecA.z],
    rotY: rotY - aFrame.yaw,
  };
}

function fromAnchorRel(rel, aFrame = lastAnchorFrame) {
  if (!aFrame || !rel || !Array.isArray(rel.pos)) return null;
  _tmpVecA.set(rel.pos[0], rel.pos[1], rel.pos[2]).applyQuaternion(aFrame.quat).add(aFrame.pos);
  return {
    pos: [_tmpVecA.x, _tmpVecA.y, _tmpVecA.z],
    rotY: (rel.rotY || 0) + aFrame.yaw,
  };
}

let serverSyncTimer = null;
function persistLayoutData(data) {
  cachedLayoutData = data;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch (_) {}
  clearTimeout(serverSyncTimer);
  serverSyncTimer = setTimeout(() => {
    fetch("./api/layout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    }).catch(() => {});
  }, 250);
}

function getRoomFrame() {
  if (!roomPlanes.length) return null;
  let floor = roomPlanes.find((p) => p.semanticLabel === "floor");
  if (!floor) {
    const horiz = roomPlanes.filter((p) => p.orientation === "horizontal");
    if (horiz.length) {
      horiz.sort((a, b) => a.pos.y - b.pos.y);
      floor = horiz[0];
    }
  }
  if (!floor) return null;
  const yaw = floor.yaw;
  return { origin: floor.pos, yaw };
}

function toRoomRel(posArr, rotY) {
  const rf = getRoomFrame();
  if (!rf) return null;
  const dx = posArr[0] - rf.origin.x;
  const dy = posArr[1] - rf.origin.y;
  const dz = posArr[2] - rf.origin.z;
  const c = Math.cos(-rf.yaw);
  const s = Math.sin(-rf.yaw);
  return {
    pos: [dx * c + dz * s, dy, -dx * s + dz * c],
    rotY: rotY - rf.yaw,
  };
}

function fromRoomRel(rel) {
  const rf = getRoomFrame();
  if (!rf || !rel || !Array.isArray(rel.pos)) return null;
  const [rx, ry, rz] = rel.pos;
  const c = Math.cos(rf.yaw);
  const s = Math.sin(rf.yaw);
  return {
    pos: [rf.origin.x + rx * c + rz * s, rf.origin.y + ry, rf.origin.z - rx * s + rz * c],
    rotY: (rel.rotY || 0) + rf.yaw,
  };
}

function applyRoomRelativeLayout(force = false) {
  // Usa il fallback roomRel SOLO se non abbiamo una Persistent Anchor attiva (o se forzato)!
  if (!force && (roomRelApplied || roomAnchor || lastAnchorFrame)) return false;
  const rf = getRoomFrame();
  if (!rf) return false;
  const data = readSavedLayout();
  if (!force && data.roomAnchorUuid) return false; // aspetta il ripristino dell'ancora persistente!
  roomRelApplied = true;
  let restored = 0;

  const applyOne = (key, entryData) => {
    if (!entryData || !entryData.roomRel || (!force && restoredKeys.has(key))) return;
    const grp = getGroupByKey(key);
    if (!grp) return;
    const world = fromRoomRel(entryData.roomRel);
    if (world) {
      grp.position.fromArray(world.pos);
      grp.rotation.y = world.rotY;
      restoredKeys.add(key);
      restored++;
    }
  };

  applyOne("reader", data.reader);
  applyOne("koala", data.koala);
  applyOne("catalog", data.catalog);
  applyOne("skylight", data.skylight);
  for (const id of physicalBooks.keys()) applyOne(`book:${id}`, data[`book:${id}`]);
  if (data.assets) {
    for (const [id, pose] of Object.entries(data.assets)) applyOne(`asset:${id}`, pose);
  }
  if (restored > 0) {
    setStatus(`🧱 Stanza allineata ai muri (${restored} ogg.)`, "#7dd3fc");
  }
  return restored > 0;
}

function realignSavedRoom(preferWalls = false) {
  restoredKeys.clear();
  appliedAnchorFrame = null;
  roomRelApplied = false;
  pulseHaptics(0.65, 90);
  if (!preferWalls && activeCalibFrame) {
    const restored = applyCalibFrameToRoom(activeCalibFrame);
    if (restored > 0) {
      setStatus(`📍 Riallineato ai 2 punti (${restored} ogg.)!`, "#4ade80");
      return;
    }
  }
  if (!preferWalls && roomAnchor && lastAnchorFrame) {
    appliedAnchorFrame = { pos: lastAnchorFrame.pos.clone(), yaw: lastAnchorFrame.yaw, quat: lastAnchorFrame.quat.clone() };
    applyAllAnchorRelObjects(appliedAnchorFrame, false);
    setStatus("📍 Oggetti riallineati all'ancora stanza!", "#4ade80");
    return;
  }
  if (!applyRoomRelativeLayout(true)) {
    setStatus("⏳ Attendo ancora o muri stanza (o usa X+X)", "#fde047");
  }
}

function computeBookRel(bookId, posArr, rotY) {
  const entry = physicalBooks.get(bookId);
  if (!entry) return null;
  const bqInv = new THREE.Quaternion().setFromAxisAngle(UP_AXIS, -entry.group.rotation.y);
  _tmpVecA.set(
    posArr[0] - entry.group.position.x,
    posArr[1] - entry.group.position.y,
    posArr[2] - entry.group.position.z
  ).applyQuaternion(bqInv);
  return {
    pos: [_tmpVecA.x, _tmpVecA.y, _tmpVecA.z],
    rotY: rotY - entry.group.rotation.y,
  };
}

function saveLayout(key) {
  const data = readSavedLayout();
  const grp = getGroupByKey(key);
  if (!grp) return;
  const posArr = grp.position.toArray();
  const anchorRel = toAnchorRel(posArr, grp.rotation.y);
  const roomRel = toRoomRel(posArr, grp.rotation.y);
  const isReaderKey = key === "reader" || key.startsWith("reader:");
  const bookRel = key.startsWith("reader:") ? computeBookRel(key.slice(7), posArr, grp.rotation.y) : null;
  data[key] = {
    pos: posArr,
    rotY: grp.rotation.y,
    ...(isReaderKey ? { rotX: grp.rotation.x } : {}),
    ...(key === "skylight" ? { scale: skylight.getScale(), enabled: skylight.isEnabled() } : {}),
    ...(anchorRel ? { anchorRel } : {}),
    ...(bookRel ? { bookRel } : {}),
    ...(roomRel ? { roomRel } : {}),
  };
  if (key === "skylight") skylight.markManualPose();
  if (key === "koala" && koalaHugMode === "none") {
    koalaHomePos.copy(grp.position);
    koalaHomeRotY = grp.rotation.y;
  }
  setStatus("● Modifica non salvata — premi 💾 Salva Stanza", "#fde047");
}

function writeAllObjectsToLayout(aFrame = lastAnchorFrame) {
  const data = readSavedLayout();
  data.assets = {};
  let count = 0;
  const saveKey = (k) => {
    const grp = getGroupByKey(k);
    if (!grp) return;
    const posArr = (k === "koala" && koalaHugMode !== "none") ? koalaHomePos.toArray() : grp.position.toArray();
    const rotY = (k === "koala" && koalaHugMode !== "none") ? koalaHomeRotY : grp.rotation.y;
    const anchorRel = toAnchorRel(posArr, rotY, aFrame);
    const calibRel = activeCalibFrame ? toAnchorRel(posArr, rotY, activeCalibFrame) : (data[k]?.calibRel || null);
    const roomRel = toRoomRel(posArr, rotY);
    const isReaderKey = k === "reader" || k.startsWith("reader:");
    const bookRel = k.startsWith("reader:") ? computeBookRel(k.slice(7), posArr, rotY) : null;
    data[k] = {
      pos: posArr,
      rotY,
      ...(isReaderKey ? { rotX: grp.rotation.x } : {}),
      ...(k === "skylight" ? { scale: skylight.getScale(), enabled: skylight.isEnabled() } : {}),
      ...(anchorRel ? { anchorRel } : {}),
      ...(calibRel ? { calibRel } : {}),
      ...(bookRel ? { bookRel } : {}),
      ...(roomRel ? { roomRel } : {}),
    };
    count++;
  };
  if (readerGroup.visible && openBookId) saveKey(getCurrentReaderKey());
  saveKey("koala");
  saveKey("catalog");
  saveKey("skylight");
  for (const id of physicalBooks.keys()) saveKey(`book:${id}`);
  // Ricalcola sempre anchorRel per gli altri fotolibri aperti a partire dal loro bookRel sul libro chiuso!
  if (aFrame) {
    for (const id of physicalBooks.keys()) {
      const rk = `reader:${id}`;
      const entry = physicalBooks.get(id);
      if (rk !== getCurrentReaderKey() && data[rk] && entry) {
        if (data[rk].bookRel) {
          const bq = new THREE.Quaternion().setFromAxisAngle(UP_AXIS, entry.group.rotation.y);
          _tmpVecA.set(data[rk].bookRel.pos[0], data[rk].bookRel.pos[1], data[rk].bookRel.pos[2]).applyQuaternion(bq).add(entry.group.position);
          const worldRotY = entry.group.rotation.y + (data[rk].bookRel.rotY || 0);
          data[rk].anchorRel = toAnchorRel([_tmpVecA.x, _tmpVecA.y, _tmpVecA.z], worldRotY, aFrame);
        } else if (Array.isArray(data[rk].pos) && !data[rk].anchorRel) {
          data[rk].anchorRel = toAnchorRel(data[rk].pos, data[rk].rotY || 0, aFrame);
        }
      }
    }
  }
  const oldAssets = readSavedLayout().assets || {};
  for (const [id, entry] of placedAssets.entries()) {
    const mOrig = entry._musicSwapOrigin;
    const posArr = (entry.wornOnWrist && entry.homePos) ? entry.homePos.toArray() : (mOrig ? mOrig.pos.toArray() : entry.group.position.toArray());
    const rotY = (entry.wornOnWrist && entry.homePos) ? entry.homeRotY : (mOrig ? mOrig.rotY : entry.group.rotation.y);
    const scaleVal = mOrig ? mOrig.scaleFactor : entry.scaleFactor;
    const anchorRel = toAnchorRel(posArr, rotY, aFrame);
    const calibRel = activeCalibFrame ? toAnchorRel(posArr, rotY, activeCalibFrame) : (oldAssets[id]?.calibRel || null);
    const roomRel = toRoomRel(posArr, rotY);
    data.assets[id] = {
      pos: posArr,
      rotY,
      scale: scaleVal,
      ...(entry.dims ? { dims: [...entry.dims], isOccluder: !!entry.def.isOccluder, isSnowZone: !!entry.def.isSnowZone, isSnowEmitter: !!entry.def.isSnowEmitter, isGiftTarget: !!entry.def.isGiftTarget } : {}),
      ...(anchorRel ? { anchorRel } : {}),
      ...(calibRel ? { calibRel } : {}),
      ...(roomRel ? { roomRel } : {}),
    };
    if (!mOrig) {
      delete entry._shuffleHome;
      delete entry._shuffleSlotOwnerId;
    }
    count++;
  }
  persistLayoutData(data);
  return { data, count };
}

function saveEntireRoom() {
  pulseHaptics(0.7, 100);
  const { count } = writeAllObjectsToLayout(lastAnchorFrame);
  if (renderer.xr.isPresenting) {
    if (activeCalibFrame) {
      flashSaveButton("✅ SALVATO!", "#16a34a", "#86efac", 3200);
      pulseHaptics(0.85, 160);
      setStatus(`✅ SALVATO (2 Punti)! (${count} ogg)`, "#4ade80");
      return;
    }
    // In WebXR AR creiamo/aggiorniamo anche la Persistent Anchor dentro handleAnchors(frame)
    flashSaveButton("⏳ Salvo...", "#b45309", "#fcd34d", 4000);
    setStatus(`⏳ Salvati ${count} ogg • Aggancio Ancora...`, "#fde047");
    pendingSaveRoomInXR = true;
    return;
  }
  flashSaveButton("✅ SALVATO!", "#16a34a", "#86efac", 2800);
  setStatus(`✅ Salvati ${count} oggetti in locale!`, "#86efac");
}

function loadLayout() {
  const data = readSavedLayout();
  lockedKeys.clear();
  if (Array.isArray(data.locked)) {
    for (const k of data.locked) lockedKeys.add(k);
  }
  for (const k of lockBtnMeshes.keys()) refreshLockButtonVisual(k);
  if (data.reader && Array.isArray(data.reader.pos)) {
    readerGroup.position.fromArray(data.reader.pos);
    readerGroup.rotation.y = data.reader.rotY || 0;
  }
  if (data.koala && Array.isArray(data.koala.pos)) {
    koala.group.position.fromArray(data.koala.pos);
    koala.group.rotation.y = data.koala.rotY || 0;
  }
  if (data.catalog && Array.isArray(data.catalog.pos)) {
    catalogGroup.position.fromArray(data.catalog.pos);
    catalogGroup.rotation.y = data.catalog.rotY || 0;
  }
  if (data.skylight) {
    if (Array.isArray(data.skylight.pos)) {
      skylight.group.position.fromArray(data.skylight.pos);
      skylight.group.rotation.y = data.skylight.rotY || 0;
      skylight.markManualPose();
    }
    if (typeof data.skylight.scale === "number") skylight.setScale(data.skylight.scale);
    if (data.skylight.enabled) {
      skylight.setEnabled(true, roomPlanes);
      refreshSkylightButtonVisual();
    }
  }
  for (const [id, entry] of physicalBooks.entries()) {
    const saved = data[`book:${id}`];
    if (saved && Array.isArray(saved.pos)) {
      entry.group.position.fromArray(saved.pos);
      entry.group.rotation.y = saved.rotY || 0;
    }
  }
}

async function resetLayout() {
  closeBook();
  readerGroup.position.set(...DEFAULT_READER_POSE.pos);
  readerGroup.rotation.set(-0.45, DEFAULT_READER_POSE.rotY, 0);
  for (const entry of physicalBooks.values()) {
    entry.group.position.set(...entry.defaultPos);
    entry.group.rotation.set(0, entry.defaultRotY, 0);
    entry.group.visible = true;
  }

  const session = renderer.xr.getSession();
  const data = readSavedLayout();
  koalaHugMode = "none";
  koala.group.position.set(...DEFAULT_KOALA_POSE.pos);
  koala.group.rotation.set(0, DEFAULT_KOALA_POSE.rotY, 0);
  skylight.setEnabled(false, roomPlanes);
  skylight.resetPose();
  refreshSkylightButtonVisual();
  if (session && typeof session.deletePersistentAnchor === "function") {
    if (data.roomAnchorUuid) {
      try { await session.deletePersistentAnchor(data.roomAnchorUuid); } catch (_) {}
    }
    if (data.anchors) {
      for (const uuid of Object.values(data.anchors)) {
        if (uuid) { try { await session.deletePersistentAnchor(uuid); } catch (_) {} }
      }
    }
  }
  if (roomAnchor) {
    try { roomAnchor.delete(); } catch (_) {}
    roomAnchor = null;
  }
  lastAnchorFrame = null;
  appliedAnchorFrame = null;
  restoredKeys.clear();
  cachedLayoutData = {};
  try { localStorage.removeItem(STORAGE_KEY); } catch (_) {}
  fetch("./api/layout", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{}",
  }).catch(() => {});
  setStatus("↺ Stanza e ancore ripristinate!", "#fde047");
  setCatalogVisible(true);
}

function getYaw(obj) {
  obj.getWorldQuaternion(tempQuat);
  tempEuler.setFromQuaternion(tempQuat, "YXZ");
  return tempEuler.y;
}

function getPitch(obj) {
  obj.getWorldQuaternion(tempQuat);
  tempEuler.setFromQuaternion(tempQuat, "YXZ");
  return tempEuler.x;
}

// ============================================================================
// 6B. Gestione Oggetti 3D (.glb da MyDrive/Asset/) nella Stanza
// ============================================================================
const gltfLoader = new GLTFLoader();
let ASSET_CATALOG = [];
const placedAssets = new Map(); // id -> { def, group, scaleFactor }
let selectedAssetId = null;
let occluderGuidesVisible = false;
let occluderBtnGuidesMesh = null;

const selectionBox = new THREE.BoxHelper(new THREE.Object3D(), 0x38bdf8);
selectionBox.visible = false;
scene.add(selectionBox);

function updateSelectionBox() {
  if (selectedAssetId === "__skylight__") {
    grp = skylight.group;
    key = "skylight";
  } else if (selectedAssetId && placedAssets.has(selectedAssetId)) {
    selectionBox.setFromObject(placedAssets.get(selectedAssetId).group);
    selectionBox.visible = true;
  } else {
    selectionBox.visible = false;
  }
}

const catalogGroup = new THREE.Group();
catalogGroup.position.set(-0.78, 1.25, -0.78);
catalogGroup.rotation.y = 0.42;
scene.add(catalogGroup);

function setCatalogVisible(visible) {
  catalogGroup.visible = visible;
}

function placeCatalogInFront() {
  const xrCam = renderer.xr.isPresenting ? renderer.xr.getCamera(camera) : camera;
  xrCam.getWorldPosition(_tmpVecA);
  xrCam.getWorldQuaternion(_tmpQuatA);
  _tmpFwd.set(0, 0, -1).applyQuaternion(_tmpQuatA);
  _tmpFwd.y = 0;
  if (_tmpFwd.lengthSq() < 1e-6) _tmpFwd.set(0, 0, -1);
  _tmpFwd.normalize();
  catalogGroup.position.set(
    _tmpVecA.x + _tmpFwd.x * 0.85,
    Math.max(0.9, _tmpVecA.y - 0.12),
    _tmpVecA.z + _tmpFwd.z * 0.85
  );
  catalogGroup.rotation.y = Math.atan2(-_tmpFwd.x, -_tmpFwd.z);
}

function buildCatalogPanel() {
  const numRows = Math.ceil(ASSET_CATALOG.length / 2);
  const extraY = Math.max(0, numRows - 5) * 0.064;
  // Pannello scuro traslucido con oggetti 3D + controlli spostamento/rotazione + Lucernario/Neve + barra stato 3D
  const panelBg = new THREE.Mesh(
    new THREE.BoxGeometry(0.46, 1.34 + extraY, 0.012),
    new THREE.MeshPhysicalMaterial({ color: 0x0f172a, roughness: 0.35, transparent: true, opacity: 0.88 })
  );
  panelBg.position.set(0, -0.29 - extraY * 0.5, 0);
  catalogGroup.add(panelBg);

  // Titolo
  const titleC = document.createElement("canvas");
  titleC.width = 512; titleC.height = 72;
  const tctx = titleC.getContext("2d");
  tctx.fillStyle = "#0f172a"; tctx.fillRect(0, 0, 512, 72);
  tctx.fillStyle = "#7dd3fc"; tctx.font = "bold 32px sans-serif"; tctx.textAlign = "center"; tctx.textBaseline = "middle";
  tctx.fillText(`I Tuoi Oggetti 3D (${ASSET_CATALOG.length})`, 256, 36);
  const titleTex = new THREE.CanvasTexture(titleC);
  titleTex.colorSpace = THREE.SRGBColorSpace;
  const titleMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.058), new THREE.MeshBasicMaterial({ map: titleTex }));
  titleMesh.position.set(0, 0.32, 0.008);
  catalogGroup.add(titleMesh);

  // Pulsante ✕ per chiudere il pannello (oltre al click sull'orologio)
  catalogGroup.add(makeActionButton("✕", 0.19, 0.36, 0.012, "hideCatalog", 0.06));

  // Bottoni oggetti in griglia 2 colonne con lucchetto 🔒/🔓 accanto al nome di ogni oggetto!
  ASSET_CATALOG.forEach((asset, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const by = 0.235 - row * 0.064;
    const nameX = col === 0 ? -0.128 : 0.082;
    const lockX = col === 0 ? -0.028 : 0.182;
    const btn = makeActionButton(asset.label, nameX, by, 0.010, "toggleAsset", 0.148);
    btn.userData.assetId = asset.id;
    catalogGroup.add(btn);

    const lKey = `asset:${asset.id}`;
    const lockBtn = makeActionButton("🔓", lockX, by, 0.010, "toggleLock", 0.044);
    lockBtn.userData.lockKey = lKey;
    lockBtnMeshes.set(lKey, lockBtn);
    refreshLockButtonVisual(lKey);
    catalogGroup.add(lockBtn);
  });

  // Riga gestione oggetti (si adatta automaticamente al numero di oggetti!)
  catalogGroup.add(makeActionButton("✦ Carica Tutti", -0.105, -0.105 - extraY, 0.010, "spawnAllAssets", 0.195));
  catalogGroup.add(makeActionButton("🗑 Rimuovi", 0.105, -0.105 - extraY, 0.010, "removeSelected", 0.195));
  catalogGroup.add(makeActionButton("Scala −", -0.105, -0.172 - extraY, 0.010, "scaleDown", 0.195));
  catalogGroup.add(makeActionButton("Scala +", 0.105, -0.172 - extraY, 0.010, "scaleUp", 0.195));

  // Controlli spostamento 3D in Passthrough (Sinistra, Avanti, Indietro, Destra)
  catalogGroup.add(makeActionButton("← Sin", -0.156, -0.252 - extraY, 0.010, "moveLeft", 0.096));
  catalogGroup.add(makeActionButton("Avanti", -0.052, -0.252 - extraY, 0.010, "moveFwd", 0.096));
  catalogGroup.add(makeActionButton("Indietro", 0.052, -0.252 - extraY, 0.010, "moveBack", 0.096));
  catalogGroup.add(makeActionButton("Des →", 0.156, -0.252 - extraY, 0.010, "moveRight", 0.096));

  // Controlli altezza e rotazione (Su, Giù, Ruota Sx, Ruota Dx)
  catalogGroup.add(makeActionButton("↑ Su", -0.156, -0.320 - extraY, 0.010, "moveUp", 0.096));
  catalogGroup.add(makeActionButton("↓ Giù", -0.052, -0.320 - extraY, 0.010, "moveDown", 0.096));
  catalogGroup.add(makeActionButton("⟲ Ruota", 0.052, -0.320 - extraY, 0.010, "rotLeft", 0.096));
  catalogGroup.add(makeActionButton("⟳ Ruota", 0.156, -0.320 - extraY, 0.010, "rotRight", 0.096));

  // Riga Snap magnetico OFF/ON + Gira 180° rapido
  snapBtnMesh = makeActionButton("🧲 Snap: OFF", -0.105, -0.390 - extraY, 0.010, "toggleSnap", 0.195);
  catalogGroup.add(snapBtnMesh);
  catalogGroup.add(makeActionButton("🔄 Gira 180°", 0.105, -0.390 - extraY, 0.010, "flip180", 0.195));

  // Azioni rapide Koala (+ lucchetto Koala) + Menu + Salva Stanza (VERDE) + Reset
  catalogGroup.add(makeActionButton("🐨 Abbraccio", -0.128, -0.462 - extraY, 0.010, "toggleKoalaHug", 0.148));
  const koalaLockBtn = makeActionButton("🔓", -0.028, -0.462 - extraY, 0.010, "toggleLock", 0.044);
  koalaLockBtn.userData.lockKey = "koala";
  lockBtnMeshes.set("koala", koalaLockBtn);
  refreshLockButtonVisual("koala");
  catalogGroup.add(koalaLockBtn);
  catalogGroup.add(makeActionButton("✋ Sposta Menu", 0.105, -0.462 - extraY, 0.010, "grabCatalog", 0.195));
  // Riga Neve + Plafoniera + Segnaposto Regalo (per la freccia 3D magica!)
  skylightBtnMesh = makeActionButton("❄️ Neve", -0.135, -0.534 - extraY, 0.010, "toggleSkylight", 0.132);
  catalogGroup.add(skylightBtnMesh);
  catalogGroup.add(makeActionButton("💡 + Plafoniera", 0.000, -0.534 - extraY, 0.010, "addSnowEmitter", 0.128, 0x0369a1));
  catalogGroup.add(makeActionButton("🎁 Segnaposto", 0.135, -0.534 - extraY, 0.010, "addGiftTarget", 0.132, 0xb45309));

  // Riga Maschere Invisibili (Verdi = nascondi oggetti, Viola = posa neve)
  catalogGroup.add(makeActionButton("🧱 + Maschera", -0.135, -0.606 - extraY, 0.010, "addOccluder", 0.132));
  catalogGroup.add(makeActionButton("❄️ + Neve",     0.000, -0.606 - extraY, 0.010, "addSnowZone", 0.125, 0x6b21a8));
  occluderBtnGuidesMesh = makeActionButton("👁️ Guide: OFF", 0.135, -0.606 - extraY, 0.010, "toggleOccluderGuides", 0.132);
  catalogGroup.add(occluderBtnGuidesMesh);

  // Dimensioni Maschera selezionata: Larghezza (L), Altezza (A), Profondità (P)
  catalogGroup.add(makeActionButton("L−", -0.175, -0.672 - extraY, 0.010, "occW-", 0.064));
  catalogGroup.add(makeActionButton("L+", -0.105, -0.672 - extraY, 0.010, "occW+", 0.064));
  catalogGroup.add(makeActionButton("A−", -0.035, -0.672 - extraY, 0.010, "occH-", 0.064));
  catalogGroup.add(makeActionButton("A+",  0.035, -0.672 - extraY, 0.010, "occH+", 0.064));
  catalogGroup.add(makeActionButton("P−",  0.105, -0.672 - extraY, 0.010, "occD-", 0.064));
  catalogGroup.add(makeActionButton("P+",  0.175, -0.672 - extraY, 0.010, "occD+", 0.064));

  saveRoomBtnMesh = makeActionButton("💾 Salva Stanza", -0.105, -0.744 - extraY, 0.010, "saveRoom", 0.195, 0x15803d);
  catalogGroup.add(saveRoomBtnMesh);
  catalogGroup.add(makeActionButton("↺ Reset", 0.105, -0.744 - extraY, 0.010, "resetPose", 0.195));

  // Barra di stato 3D leggibile direttamente dentro il Quest 3!
  const stC = document.createElement("canvas");
  stC.width = 640; stC.height = 84;
  const stCtx = stC.getContext("2d");
  const stTex = new THREE.CanvasTexture(stC);
  stTex.colorSpace = THREE.SRGBColorSpace;
  const stMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.43, 0.056), new THREE.MeshBasicMaterial({ map: stTex }));
  stMesh.position.set(0, -0.820 - extraY, 0.009);
  catalogGroup.add(stMesh);

  updatePanelStatus = (msg, color = "#cbd5e1") => {
    stCtx.fillStyle = "#020617";
    stCtx.fillRect(0, 0, stC.width, stC.height);
    stCtx.strokeStyle = color;
    stCtx.lineWidth = 4;
    stCtx.strokeRect(3, 3, stC.width - 6, stC.height - 6);
    stCtx.fillStyle = color;
    stCtx.font = "bold 24px sans-serif";
    stCtx.textAlign = "center";
    stCtx.textBaseline = "middle";
    const text = String(msg || "").slice(0, 44);
    stCtx.fillText(text, stC.width / 2, stC.height / 2);
    stTex.needsUpdate = true;
  };
  updatePanelStatus("Pronto! Posiziona e premi 💾 Salva Stanza", "#7dd3fc");
  setCatalogVisible(false);
}

function getGroupByKey(key) {
  if (key === "reader") return readerGroup;
  if (key.startsWith("reader:")) return (openBookId && key === `reader:${openBookId}`) ? readerGroup : null;
  if (key === "catalog") return catalogGroup;
  if (key === "koala") return koala.group;
  if (key === "skylight") return skylight.group;
  if (key.startsWith("book:")) return physicalBooks.get(key.slice(5))?.group || null;
  if (key.startsWith("asset:")) {
    const entry = placedAssets.get(key.slice(6));
    return entry ? entry.group : null;
  }
  return null;
}

function saveAssetPose(id) {
  const entry = placedAssets.get(id);
  if (!entry) return;
  setStatus(`● ${entry.def.label} spostato — premi 💾 Salva Stanza`, "#fde047");
}

function removeAsset(id) {
  if (isLocked(`asset:${id}`)) {
    setStatus("🔒 Oggetto bloccato! Sblocca prima col lucchetto.", "#fca5a5");
    return;
  }
  const entry = placedAssets.get(id);
  if (!entry) return;
  scene.remove(entry.group);
  for (let i = interactables.length - 1; i >= 0; i--) {
    if (interactables[i].userData && interactables[i].userData.assetId === id) {
      interactables.splice(i, 1);
    }
  }
  placedAssets.delete(id);
  if (selectedAssetId === id) selectedAssetId = null;
  setStatus(`● Rimosso ${entry.def.label} — premi 💾 Salva Stanza`, "#fde047");
}

function refreshSkylightButtonVisual() {
  if (!skylightBtnMesh?.userData?.setStyle) return;
  if (skylight.isEnabled()) {
    skylightBtnMesh.userData.setStyle("❄️ Neve: ON", "#1e3a8a", "#93c5fd");
  } else {
    skylightBtnMesh.userData.setStyle("❄️ Neve", "#0f172a", "#38bdf8");
  }
}

function getCurrentSnowEmitters() {
  const list = [];
  for (const e of placedAssets.values()) {
    if (e.def?.isSnowEmitter) list.push({ pos: e.group.position, rotY: e.group.rotation.y, dims: e.dims });
  }
  return list;
}

function toggleSkylight() {
  const next = !skylight.isEnabled();
  if (next) {
    // Se non hai ancora piazzato le 2 plafoniere, le crea subito pronte in alto con Guide: ON!
    const existing = getCurrentSnowEmitters();
    if (existing.length === 0) {
      let ceilY = 2.45;
      const ceil = roomPlanes.find((p) => p.semanticLabel === "ceiling")
        || roomPlanes.filter((p) => p.orientation === "horizontal" && p.pos.y > 2.05).sort((a, b) => b.pos.y - a.pos.y)[0];
      if (ceil) ceilY = ceil.pos.y - 0.05;
      const e1 = spawnOccluder("emitter_1", null, "emitter");
      e1.group.position.set(-0.85, ceilY, -1.0);
      saveAssetPose("emitter_1");
      const e2 = spawnOccluder("emitter_2", null, "emitter");
      e2.group.position.set(0.85, ceilY, -1.0);
      saveAssetPose("emitter_2");
      occluderGuidesVisible = true;
      refreshOccluderGuides();
    }
  }
  skylight.setEnabled(next, roomPlanes, getCurrentSnowEmitters());
  refreshSkylightButtonVisual();
  saveLayout("skylight");
  pulseHaptics(0.55, 90);
  setStatus(
    next ? "❄️ Neve accesa! Posiziona i 2 rettangoli azzurri sulle plafoniere poi Guide: OFF" : "❄️ Neve spenta",
    next ? "#93c5fd" : "#cbd5e1"
  );
}

function scaleSelectedAsset(factor) {
  if (selectedAssetId === "__skylight__") {
    if (isLocked("skylight")) {
      setStatus("🔒 Lucernario bloccato! Sblocca prima col lucchetto.", "#fca5a5");
      return;
    }
    skylight.setScale(skylight.getScale() * factor);
    saveLayout("skylight");
    const meters = (2.2 * skylight.getScale()).toFixed(1);
    setStatus(`🌌 Dimensione Lucernario: ${meters}m × ${meters}m`, "#93c5fd");
    return;
  }
  if (!selectedAssetId || !placedAssets.has(selectedAssetId)) {
    statusText.textContent = "Tocca o sposta prima un oggetto 3D per ridimensionarlo.";
    return;
  }
  if (isLocked(`asset:${selectedAssetId}`)) {
    setStatus("🔒 Oggetto bloccato! Sblocca prima col lucchetto.", "#fca5a5");
    return;
  }
  const entry = placedAssets.get(selectedAssetId);
  if (entry.dims) {
    entry.dims = entry.dims.map((v) => Math.max(0.01, Math.min(6.0, v * factor)));
    updateOccluderBox(entry);
    saveAssetPose(selectedAssetId);
    setStatus(`🧱 Maschera: ${entry.dims.map((v) => v.toFixed(2)).join("×")}m`, "#86efac");
    return;
  }
  entry.scaleFactor = Math.max(0.25, Math.min(4.0, entry.scaleFactor * factor));
  entry.group.scale.setScalar(entry.baseScale * entry.scaleFactor);
  saveAssetPose(selectedAssetId);
  statusText.textContent = `Scala ${entry.def.label}: ${Math.round(entry.scaleFactor * 100)}%`;
}

// --- Maschere Invisibili (Verdi = Depth Occluder, Viola = Posa Neve) ---
const occluderDepthMat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: true });
const occluderGuideMat = new THREE.MeshBasicMaterial({ color: 0x22c55e, transparent: true, opacity: 0.28, depthWrite: false });
const occluderEdgeMat = new THREE.LineBasicMaterial({ color: 0x4ade80 });
const snowZoneGuideMat = new THREE.MeshBasicMaterial({ color: 0xa855f7, transparent: true, opacity: 0.30, depthWrite: false });
const snowZoneEdgeMat = new THREE.LineBasicMaterial({ color: 0xc084fc });
const snowZoneSnapEdgeMat = new THREE.LineBasicMaterial({ color: 0x38bdf8 });
const emitterGuideMat = new THREE.MeshBasicMaterial({ color: 0x0ea5e9, transparent: true, opacity: 0.32, depthWrite: false });
const emitterEdgeMat = new THREE.LineBasicMaterial({ color: 0x7dd3fc });
const giftGuideMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.42, depthWrite: false });
const giftEdgeMat = new THREE.LineBasicMaterial({ color: 0xfde047 });
const _snowZones = [];
const _snowEmitters = [];
const _szZoneBox = new THREE.Box3();
const _szAssetBox = new THREE.Box3();
const _szA = new THREE.Vector3();
const _szB = new THREE.Vector3();
const _szC = new THREE.Vector3();
const _szAB = new THREE.Vector3();
const _szAC = new THREE.Vector3();
const _szN = new THREE.Vector3();

function bakeSnowZoneHeightmap(entry, overlappingAssets) {
  const GRID = 36;
  const heights = new Float32Array(GRID * GRID);
  heights.fill(-1e6);

  const pos = entry.group.position;
  const rotY = entry.group.rotation.y;
  const [w, hBox, d] = entry.dims;
  const minY = pos.y - hBox * 0.5 - 0.04;
  const maxY = pos.y + hBox * 0.5 + 0.04;
  const cosR = Math.cos(rotY);
  const sinR = Math.sin(rotY);
  const invW = GRID / Math.max(w, 0.01);
  const invD = GRID / Math.max(d, 0.01);
  const halfW = w * 0.5;
  const halfD = d * 0.5;

  let validCells = 0;

  const setCell = (gx, gz, yVal) => {
    if (gx < 0 || gx >= GRID || gz < 0 || gz >= GRID) return;
    const idx = gx + gz * GRID;
    if (yVal > heights[idx]) {
      if (heights[idx] <= -1e5) validCells++;
      heights[idx] = yVal;
    }
  };

  for (let a = 0; a < overlappingAssets.length; a++) {
    const root = overlappingAssets[a];
    root.updateWorldMatrix(true, true);
    root.traverse((obj) => {
      if (!obj.isMesh || !obj.visible) return;
      if (obj.material && obj.material.colorWrite === false) return;
      const geo = obj.geometry;
      const posAttr = geo?.attributes?.position;
      if (!posAttr) return;
      const idxAttr = geo.index;
      const triCount = idxAttr ? Math.floor(idxAttr.count / 3) : Math.floor(posAttr.count / 3);
      const mw = obj.matrixWorld;

      for (let t = 0; t < triCount; t++) {
        const i0 = idxAttr ? idxAttr.getX(t * 3) : t * 3;
        const i1 = idxAttr ? idxAttr.getX(t * 3 + 1) : t * 3 + 1;
        const i2 = idxAttr ? idxAttr.getX(t * 3 + 2) : t * 3 + 2;

        _szA.fromBufferAttribute(posAttr, i0).applyMatrix4(mw);
        _szB.fromBufferAttribute(posAttr, i1).applyMatrix4(mw);
        _szC.fromBufferAttribute(posAttr, i2).applyMatrix4(mw);

        const triMaxY = Math.max(_szA.y, _szB.y, _szC.y);
        const triMinY = Math.min(_szA.y, _szB.y, _szC.y);
        if (triMaxY < minY || triMinY > maxY) continue;

        // Filtra solo superfici rivolte verso l'alto (testa, muso, dorso, zampe — no fianchi dritti!)
        _szAB.subVectors(_szB, _szA);
        _szAC.subVectors(_szC, _szA);
        _szN.crossVectors(_szAB, _szAC);
        const nLenSq = _szN.lengthSq();
        if (_szN.y <= 0 || nLenSq < 1e-12 || (_szN.y * _szN.y) < 0.08 * nLenSq) continue;

        // Proietta i 3 vertici nello spazio griglia [0..GRID] del box viola
        const dax = _szA.x - pos.x, daz = _szA.z - pos.z;
        const dbx = _szB.x - pos.x, dbz = _szB.z - pos.z;
        const dcx = _szC.x - pos.x, dcz = _szC.z - pos.z;

        const ax = (dax * cosR - daz * sinR + halfW) * invW;
        const az = (dax * sinR + daz * cosR + halfD) * invD;
        const bx = (dbx * cosR - dbz * sinR + halfW) * invW;
        const bz = (dbx * sinR + dbz * cosR + halfD) * invD;
        const cx = (dcx * cosR - dcz * sinR + halfW) * invW;
        const cz = (dcx * sinR + dcz * cosR + halfD) * invD;

        const minGX = Math.max(0, Math.floor(Math.min(ax, bx, cx)));
        const maxGX = Math.min(GRID - 1, Math.floor(Math.max(ax, bx, cx)));
        const minGZ = Math.max(0, Math.floor(Math.min(az, bz, cz)));
        const maxGZ = Math.min(GRID - 1, Math.floor(Math.max(az, bz, cz)));
        if (minGX > maxGX || minGZ > maxGZ) continue;

        if (maxGX - minGX <= 1 && maxGZ - minGZ <= 1) {
          setCell(Math.floor(ax), Math.floor(az), _szA.y);
          setCell(Math.floor(bx), Math.floor(bz), _szB.y);
          setCell(Math.floor(cx), Math.floor(cz), _szC.y);
          setCell(Math.floor((ax + bx + cx) / 3), Math.floor((az + bz + cz) / 3), (_szA.y + _szB.y + _szC.y) / 3);
        } else {
          const denom = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
          if (Math.abs(denom) < 1e-6) continue;
          const invDen = 1.0 / denom;
          for (let gz = minGZ; gz <= maxGZ; gz++) {
            const pz = gz + 0.5;
            for (let gx = minGX; gx <= maxGX; gx++) {
              const px = gx + 0.5;
              const w0 = ((bz - cz) * (px - cx) + (cx - bx) * (pz - cz)) * invDen;
              const w1 = ((cz - az) * (px - cx) + (ax - cx) * (pz - cz)) * invDen;
              const w2 = 1.0 - w0 - w1;
              if (w0 >= -0.05 && w1 >= -0.05 && w2 >= -0.05) {
                setCell(gx, gz, w0 * _szA.y + w1 * _szB.y + w2 * _szC.y);
              }
            }
          }
        }
      }
    });
  }

  return validCells > 0 ? { grid: GRID, heightMap: heights } : null;
}

function resolveSnowZone(entry) {
  const pos = entry.group.position;
  const rotY = entry.group.rotation.y;
  const [w, h, d] = entry.dims;

  // Bounding box mondo conservativo del box viola
  const absC = Math.abs(Math.cos(rotY));
  const absS = Math.abs(Math.sin(rotY));
  const halfX = (absC * w + absS * d) * 0.5;
  const halfZ = (absS * w + absC * d) * 0.5;
  const halfY = h * 0.5;
  _szZoneBox.min.set(pos.x - halfX, pos.y - halfY, pos.z - halfZ);
  _szZoneBox.max.set(pos.x + halfX, pos.y + halfY, pos.z + halfZ);

  let sig = `${pos.x.toFixed(2)},${pos.y.toFixed(2)},${pos.z.toFixed(2)},${rotY.toFixed(2)},${w.toFixed(2)},${h.toFixed(2)},${d.toFixed(2)}`;
  // Un tappetino sottile (altezza <= 20cm) resta SEMPRE piano piatto solido (es. sopra un tavolo o divano!).
  // Solo i box più alti (> 20cm) che avvolgono un oggetto 3D usano la heightmap 3D della sagoma!
  const allowHeightmap = h > 0.20;
  const overlapping = [];
  if (allowHeightmap) {
    for (const other of placedAssets.values()) {
      if (other.def?.isOccluder || other.def?.isSnowZone || other.def?.isSnowEmitter || other.def?.isGiftTarget || other.def?.wearableWrist) continue;
      if (!other.group?.visible) continue;
      const root = other.variantRoots?.[other.variantIndex || 0];
      if (!root || !root.visible) continue;
      const op = other.group.position;
      if (Math.abs(op.x - pos.x) > halfX + 1.5 || Math.abs(op.z - pos.z) > halfZ + 1.5) continue;
      _szAssetBox.setFromObject(root);
      if (_szZoneBox.intersectsBox(_szAssetBox)) {
        overlapping.push(root);
        sig += `|${other.def.id}:${op.x.toFixed(2)},${op.y.toFixed(2)},${op.z.toFixed(2)},${other.group.rotation.y.toFixed(2)},${other.scaleFactor.toFixed(2)},${other.variantIndex || 0}`;
      }
    }
  }

  if (entry.snowCache && entry.snowCache.sig === sig) {
    return entry.snowCache.zone;
  }
  // Mentre stai trascinando col controller, riusa la cache temporanea per evitare micro-calcoli durante il drag
  if (grabState && entry.snowCache) {
    return entry.snowCache.zone;
  }

  const baked = overlapping.length > 0 ? bakeSnowZoneHeightmap(entry, overlapping) : null;
  if (entry.edgeMesh) {
    entry.edgeMesh.material = baked ? snowZoneSnapEdgeMat : snowZoneEdgeMat;
  }
  const zone = baked
    ? { pos, rotY, dims: entry.dims, grid: baked.grid, heightMap: baked.heightMap }
    : { pos, rotY, dims: entry.dims, heightMap: null };

  entry.snowCache = { sig, zone };
  return zone;
}

function refreshOccluderGuides() {
  for (const entry of placedAssets.values()) {
    if (!entry.def.isOccluder && !entry.def.isSnowZone && !entry.def.isSnowEmitter && !entry.def.isGiftTarget) continue;
    if (entry.guideMesh) entry.guideMesh.visible = occluderGuidesVisible;
    if (entry.edgeMesh) entry.edgeMesh.visible = occluderGuidesVisible;
    if (entry.hitMesh) entry.hitMesh.visible = occluderGuidesVisible;
  }
  if (occluderBtnGuidesMesh?.userData?.setStyle) {
    occluderBtnGuidesMesh.userData.setStyle(
      occluderGuidesVisible ? "👁️ Guide: ON" : "👁️ Guide: OFF",
      occluderGuidesVisible ? "#15803d" : "#0f172a",
      occluderGuidesVisible ? "#86efac" : "#38bdf8"
    );
  }
}

function updateOccluderBox(entry) {
  const [w, h, d] = entry.dims;
  if (entry.depthMesh) entry.depthMesh.scale.set(w, h, d);
  if (entry.guideMesh) entry.guideMesh.scale.set(w, h, d);
  if (entry.edgeMesh) entry.edgeMesh.scale.set(w, h, d);
  // Mantieni la hitbox almeno 5cm per afferrare facilmente anche maschere chirurgiche da 1-2cm!
  if (entry.hitMesh) entry.hitMesh.scale.set(Math.max(w, 0.05), Math.max(h, 0.05), Math.max(d, 0.05));
}

function spawnOccluder(customId = null, savedPose = null, kind = "occluder") {
  const isGift = kind === "gift" || customId === "gift_target" || !!savedPose?.isGiftTarget;
  const isEmitter = !isGift && (kind === "emitter" || customId?.startsWith("emitter_") || !!savedPose?.isSnowEmitter);
  const isSnow = !isGift && !isEmitter && (kind === "snowzone" || customId?.startsWith("snowzone_") || !!savedPose?.isSnowZone);
  const prefix = isGift ? "gift_target" : (isEmitter ? "emitter_" : (isSnow ? "snowzone_" : "occluder_"));
  let id = customId || (isGift ? "gift_target" : null);
  if (!id) {
    let n = 1;
    while (placedAssets.has(`${prefix}${n}`)) n++;
    id = `${prefix}${n}`;
  }
  if (placedAssets.has(id)) {
    selectedAssetId = id;
    occluderGuidesVisible = true;
    refreshOccluderGuides();
    if (isGift) setStatus("🎁 Segnaposto selezionato! Spostalo dove nascondi il regalo poi Guide: OFF", "#fde047");
    return placedAssets.get(id);
  }
  const defaultDims = isGift ? [0.18, 0.18, 0.18] : (isEmitter ? [0.80, 0.06, 0.45] : (isSnow ? [1.2, 0.12, 0.70] : [1.2, 0.85, 0.75]));
  const dims = (savedPose && Array.isArray(savedPose.dims) && savedPose.dims.length === 3)
    ? savedPose.dims.map((v) => Math.max(0.01, Math.min(6.0, Number(v) || 1)))
    : defaultDims;

  const wrapper = new THREE.Group();
  const unitGeo = new THREE.BoxGeometry(1, 1, 1);

  let depthMesh = null;
  if (!isSnow && !isEmitter && !isGift) {
    depthMesh = new THREE.Mesh(unitGeo, occluderDepthMat);
    depthMesh.renderOrder = -10;
    wrapper.add(depthMesh);
  }

  const gMat = isGift ? giftGuideMat : (isEmitter ? emitterGuideMat : (isSnow ? snowZoneGuideMat : occluderGuideMat));
  const eMat = isGift ? giftEdgeMat : (isEmitter ? emitterEdgeMat : (isSnow ? snowZoneEdgeMat : occluderEdgeMat));
  const guideMesh = new THREE.Mesh(unitGeo, gMat);
  guideMesh.renderOrder = 5;
  guideMesh.visible = occluderGuidesVisible;
  wrapper.add(guideMesh);

  const edgeMesh = new THREE.LineSegments(new THREE.EdgesGeometry(unitGeo), eMat);
  edgeMesh.renderOrder = 6;
  edgeMesh.visible = occluderGuidesVisible;
  wrapper.add(edgeMesh);

  const hitMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, colorWrite: false });
  const hitMesh = new THREE.Mesh(unitGeo, hitMat);
  hitMesh.userData = { action: "grabAsset", assetId: id };
  hitMesh.visible = occluderGuidesVisible;
  wrapper.add(hitMesh);
  interactables.push(hitMesh);

  if (savedPose && Array.isArray(savedPose.pos)) {
    wrapper.position.fromArray(savedPose.pos);
    wrapper.rotation.y = savedPose.rotY || 0;
  } else {
    wrapper.position.set(0, isGift ? 0.85 : (isEmitter ? 2.35 : (isSnow ? 0.55 : 0.85)), -1.25);
  }

  scene.add(wrapper);
  const label = isGift
    ? "🎁 Segnaposto Regalo"
    : (isEmitter ? `💡 Plafoniera ${id.replace("emitter_", "")}` : (isSnow ? `❄️ Posa Neve ${id.replace("snowzone_", "")}` : `🧱 Maschera ${id.replace("occluder_", "")}`));
  const entryObj = {
    def: { id, label, isOccluder: !isSnow && !isEmitter && !isGift, isSnowZone: isSnow, isSnowEmitter: isEmitter, isGiftTarget: isGift },
    group: wrapper,
    baseScale: 1,
    scaleFactor: 1,
    dims,
    depthMesh,
    guideMesh,
    edgeMesh,
    hitMesh,
  };
  updateOccluderBox(entryObj);
  placedAssets.set(id, entryObj);
  selectedAssetId = id;
  if (!savedPose) {
    occluderGuidesVisible = true;
    refreshOccluderGuides();
    saveAssetPose(id);
    setStatus(
      isGift ? "🎁 Segnaposto creato! Mettilo dove c'è il regalo, poi Guide: OFF e Salva Stanza" : `${label} aggiunta! Posizionala poi premi Guide: OFF`,
      isGift ? "#fde047" : (isEmitter ? "#7dd3fc" : (isSnow ? "#d8b4fe" : "#86efac"))
    );
  }
  return entryObj;
}

function resizeSelectedOccluder(axisIdx, delta) {
  if (!selectedAssetId || !placedAssets.has(selectedAssetId)) {
    setStatus("Seleziona prima una Maschera (con Guide: ON)", "#fde047");
    return;
  }
  const entry = placedAssets.get(selectedAssetId);
  if (!entry.dims) {
    setStatus("L/A/P funziona solo sulle Maschere Invisibili", "#fde047");
    return;
  }
  if (isLocked(`asset:${selectedAssetId}`)) {
    setStatus("🔒 Maschera bloccata! Sblocca prima col lucchetto.", "#fca5a5");
    return;
  }
  const cur = entry.dims[axisIdx];
  const sign = Math.sign(delta);
  // Passo adattivo chirurgico: 1cm sotto 8cm, 2cm sotto 25cm, 5cm sotto 50cm, normale sopra!
  const step = (cur < 0.08 || (sign < 0 && cur <= 0.08)) ? 0.01
             : (cur < 0.25 || (sign < 0 && cur <= 0.25)) ? 0.02
             : (cur < 0.50 || (sign < 0 && cur <= 0.50)) ? 0.05
             : Math.abs(delta);
  entry.dims[axisIdx] = Math.max(0.01, Math.min(6.0, +(cur + sign * step).toFixed(2)));
  updateOccluderBox(entry);
  saveAssetPose(selectedAssetId);
  setStatus(`🧱 ${entry.def.label}: ${entry.dims.map((v) => `${Math.round(v * 100)}cm`).join("×")}`, "#86efac");
}

function spawnAsset(assetDef, savedPose = null, indexOffset = 0) {
  if (placedAssets.has(assetDef.id)) {
    selectedAssetId = assetDef.id;
    statusText.textContent = `Selezionato "${assetDef.label}". Trascinalo dove vuoi nella stanza.`;
    return Promise.resolve(placedAssets.get(assetDef.id));
  }
  statusText.textContent = `Caricamento ${assetDef.label}...`;
  return new Promise((resolve) => {
    const finalizeRoot = (root, lenticularObj = null, animations = null) => {
      const box = new THREE.Box3().setFromObject(root);
      const size = box.getSize(new THREE.Vector3());
      const center = box.getCenter(new THREE.Vector3());
      const maxDim = Math.max(size.x, size.y, size.z, 0.001);
      const baseScale = (assetDef.size || 0.45) / maxDim;

      // Centra il modello sul proprio pivot
      root.position.sub(center);

      const wrapper = new THREE.Group();
      let dancePivot = null;
      const localBox = new THREE.Box3(box.min.clone().sub(center), box.max.clone().sub(center));
      if (assetDef.id === "cane_ceramica" || assetDef.id === "cane_peluche") {
        dancePivot = new THREE.Group();
        dancePivot.position.set(0, localBox.min.y, 0);
        dancePivot.userData.baseY = localBox.min.y;
        dancePivot.userData.localHeight = Math.max(size.y, 0.001);
        root.position.y -= localBox.min.y;
        dancePivot.add(root);
        wrapper.add(dancePivot);
      } else {
        wrapper.add(root);
      }
      const scaleFactor = savedPose && savedPose.scale ? savedPose.scale : 1.0;
      wrapper.scale.setScalar(baseScale * scaleFactor);

      if (savedPose && Array.isArray(savedPose.pos)) {
        wrapper.position.fromArray(savedPose.pos);
        wrapper.rotation.y = savedPose.rotY || 0;
      } else {
        // Disponi ad arco comodo davanti all'utente se nuovi
        const angle = ((indexOffset % 5) - 2) * 0.32;
        const rowY = indexOffset >= 5 ? 1.52 : 1.15;
        wrapper.position.set(Math.sin(angle) * 0.95, rowY, -0.85 - Math.cos(angle) * 0.25);
        wrapper.rotation.y = -angle;
      }

      // Box invisibile da 12 triangoli per il raycaster (invece di testare 100k-320k triangoli a ogni frame!)
      const minHit = 0.04 / Math.max(baseScale, 0.001);
      const hitGeo = new THREE.BoxGeometry(
        Math.max(size.x, minHit),
        Math.max(size.y, minHit),
        Math.max(size.z, minHit)
      );
      const hitMat = new THREE.MeshBasicMaterial({
        transparent: true,
        opacity: 0,
        depthWrite: false,
        colorWrite: false,
      });
      const hitMesh = new THREE.Mesh(hitGeo, hitMat);
      hitMesh.userData = { action: "grabAsset", assetId: assetDef.id };
      wrapper.add(hitMesh);
      interactables.push(hitMesh);

      scene.add(wrapper);
      let gaze = null;
      if (assetDef.gaze) {
        // box nello spazio locale del wrapper (root centrato sul proprio pivot)
        const gbox = new THREE.Box3(box.min.clone().sub(center), box.max.clone().sub(center));
        gaze = createGaze(wrapper, gbox, assetDef.gaze);
      }
      // Cilindro ellittico invisibile (depth-only) dentro il cinturino dell'orologio da polso:
      // quando è indossato nasconde la parte posteriore del cinturino dietro al polso reale in Passthrough!
      let wristOccluder = null;
      if (assetDef.wearableWrist) {
        const cylGeo = new THREE.CylinderGeometry(1, 1, 1.70 * maxDim, 32, 1, false);
        cylGeo.rotateZ(Math.PI / 2); // asse lungo X (braccio/polso)
        cylGeo.scale(1, 0.398 * maxDim, 0.278 * maxDim); // ellisse anatomica esatta dentro al cinturino (0 clipping)
        wristOccluder = new THREE.Mesh(cylGeo, occluderDepthMat);
        wristOccluder.position.set(-0.10 * maxDim, -0.007 * maxDim, -0.072 * maxDim);
        wristOccluder.renderOrder = -10;
        wristOccluder.visible = false; // attivo solo mentre l'orologio è indossato al polso!
        wrapper.add(wristOccluder);
      }

      let animMixer = null;
      let animAction = null;
      if (animations && animations.length > 0) {
        root.traverse((o) => { if (o.isSkinnedMesh) o.frustumCulled = false; });
        animMixer = new THREE.AnimationMixer(root);
        animAction = animMixer.clipAction(animations[0]);
        animAction.setLoop(THREE.LoopRepeat);
        animAction.play();
        animAction.paused = true;
        animMixer.update(0);
      }

      const entryObj = {
        gaze,
        lenticular: lenticularObj,
        wristOccluder,
        dancePivot,
        animMixer,
        animAction,
        def: assetDef,
        group: wrapper,
        baseScale,
        scaleFactor,
        localBox,
        variantRoots: [root],
        variantLoading: [false],
        variantPromises: [null],
        variantIndex: 0,
        swapAnim: null,
      };
      placedAssets.set(assetDef.id, entryObj);

      // Precarica silenziosamente tutte le varianti magiche (Quadro Albero, Cornice Oro, ...)
      const variantUrls = getAssetVariantUrls(assetDef);
      for (let v = 1; v <= variantUrls.length; v++) {
        preloadAssetVariant(entryObj, v);
      }
      if (assetDef.id === "quadro_albero") {
        preloadChristmasPainting(entryObj);
      }
      if (assetDef.wearableWrist) preloadJingleAudio();

      selectedAssetId = assetDef.id;
      if (!savedPose) saveAssetPose(assetDef.id);
      statusText.textContent = `${assetDef.label} pronto! Afferralo per posizionarlo nella stanza.`;
      resolve(entryObj);
    };

    if (assetDef.lenticular) {
      const lenticularObj = createLenticularFrame(assetDef.lenticular);
      finalizeRoot(lenticularObj.root, lenticularObj);
      return;
    }

    gltfLoader.load(
      assetDef.file,
      (gltf) => finalizeRoot(gltf.scene, null, gltf.animations),
      undefined,
      (err) => {
        console.error("GLB load error", assetDef.file, err);
        statusText.textContent = `Errore caricando ${assetDef.label}.`;
        resolve(null);
      }
    );
  });
}

function getAssetVariantUrls(def) {
  if (!def) return [];
  if (Array.isArray(def.altFiles) && def.altFiles.length > 0) {
    return def.altFiles.filter(Boolean);
  }
  const urls = [];
  if (def.altFile) urls.push(def.altFile);
  if (def.altFile2) urls.push(def.altFile2);
  return urls;
}

function hasAssetVariants(def) {
  return getAssetVariantUrls(def).length > 0;
}

let _metallicEnvMap = null;
function getMetallicEnvMap() {
  if (_metallicEnvMap) return _metallicEnvMap;
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new RoomEnvironment();
  _metallicEnvMap = pmrem.fromScene(envScene, 0.04).texture;
  envScene.dispose();
  pmrem.dispose();
  return _metallicEnvMap;
}

function preloadAssetVariant(entry, which = 1) {
  const urls = getAssetVariantUrls(entry?.def);
  const url = urls[which - 1];
  if (!entry || !url) return Promise.resolve(null);
  if (entry.variantRoots[which]) return Promise.resolve(entry.variantRoots[which]);
  if (entry.variantPromises[which]) return entry.variantPromises[which];
  entry.variantLoading[which] = true;
  const promise = new Promise((resolve) => {
    gltfLoader.load(
      url,
      (gltf) => {
        const altRoot = gltf.scene;
        if (url.includes("gattino_trellis2")) {
          const envTex = getMetallicEnvMap();
          altRoot.traverse((o) => {
            if (o.isMesh && o.material) {
              const mats = Array.isArray(o.material) ? o.material : [o.material];
              for (const m of mats) {
                m.envMap = envTex;
                m.envMapIntensity = 1.25;
                m.needsUpdate = true;
              }
            }
          });
        }
        const altBox = new THREE.Box3().setFromObject(altRoot);
        const altSize = altBox.getSize(new THREE.Vector3());
        const altCenter = altBox.getCenter(new THREE.Vector3());
        if (entry.def?.swapAlign === "base" && entry.localBox) {
          const baseSize = entry.localBox.getSize(new THREE.Vector3());
          const baseMax = Math.max(baseSize.x, baseSize.y, baseSize.z, 0.001);
          const altMax = Math.max(altSize.x, altSize.y, altSize.z, 0.001);
          const s = baseMax / altMax;
          altRoot.scale.multiplyScalar(s);
          const scaledBox = new THREE.Box3().setFromObject(altRoot);
          const scaledCenter = scaledBox.getCenter(new THREE.Vector3());
          altRoot.position.set(-scaledCenter.x, entry.localBox.min.y - scaledBox.min.y, -scaledCenter.z);
        } else {
          // Centra X e Y lasciando Z=0 a filo muro così le cornici sporgono pulite verso la stanza!
          altRoot.position.set(-altCenter.x, -altCenter.y, 0);
        }
        altRoot.visible = false;
        if (entry.dancePivot) {
          altRoot.position.y -= entry.dancePivot.userData.baseY;
          entry.dancePivot.add(altRoot);
        } else {
          entry.group.add(altRoot);
        }
        entry.variantRoots[which] = altRoot;
        entry.variantLoading[which] = false;
        entry.variantPromises[which] = null;
        resolve(altRoot);
      },
      undefined,
      (err) => {
        console.error("Alt GLB load error", url, err);
        entry.variantLoading[which] = false;
        entry.variantPromises[which] = null;
        resolve(null);
      }
    );
  });
  entry.variantPromises[which] = promise;
  return promise;
}

let christmasPaintingActive = false;

function preloadChristmasPainting(entry) {
  if (!entry || entry.christmasRoot || entry.christmasLoading) return Promise.resolve(entry?.christmasRoot || null);
  entry.christmasLoading = true;
  return new Promise((resolve) => {
    gltfLoader.load(
      "./assets/quadro_albero_natale.glb?v=1",
      (gltf) => {
        const cRoot = gltf.scene;
        const cBox = new THREE.Box3().setFromObject(cRoot);
        const cCenter = cBox.getCenter(new THREE.Vector3());
        cRoot.position.set(-cCenter.x, -cCenter.y, 0.002);
        cRoot.traverse((o) => {
          if (!o.isMesh) return;
          o.renderOrder = 3; // Sopra nightDome (2) così resta luminoso di notte, sotto neve (4)
          if (o.material) {
            const mats = Array.isArray(o.material) ? o.material : [o.material];
            for (const m of mats) {
              if (m.name === "Photo" && m.map) {
                m.emissiveMap = m.map;
                m.emissive = new THREE.Color(0x282018);
                m.emissiveIntensity = 0.55;
              }
            }
          }
        });
        cRoot.visible = false;
        entry.group.add(cRoot);
        entry.christmasRoot = cRoot;
        entry.christmasFade = entry.christmasFade || 0;
        entry.christmasLoading = false;
        resolve(cRoot);
      },
      undefined,
      (err) => {
        console.error("Christmas painting GLB error:", err);
        entry.christmasLoading = false;
        resolve(null);
      }
    );
  });
}

function captureRootFrontRT(rootObj, entry, existingRT = null) {
  const clone = rootObj.clone(true);
  clone.visible = true;
  clone.traverse((o) => { if (o.isMesh) o.renderOrder = 0; });

  const snapScene = new THREE.Scene();
  snapScene.add(clone);
  clone.updateMatrixWorld(true);

  const box = new THREE.Box3().setFromObject(clone);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const w = Math.max(size.x, 0.05);
  const h = Math.max(size.y, 0.05);

  const invQ = entry.group.quaternion.clone().invert();
  const sHemi = new THREE.HemisphereLight(0xffffff, 0xcbd5e1, 1.08);
  snapScene.add(sHemi);
  const sDir = new THREE.DirectionalLight(0xfffbeb, 0.82);
  sDir.position.set(0.8, 2.4, 1.2).applyQuaternion(invQ);
  snapScene.add(sDir);
  const sFill = new THREE.DirectionalLight(0xf8fafc, 0.52);
  sFill.position.set(-1.2, 1.8, -1.0).applyQuaternion(invQ);
  snapScene.add(sFill);
  const sRim = new THREE.DirectionalLight(0xdbeafe, 0.65);
  sRim.position.set(-1.2, 1.8, -1.4).applyQuaternion(invQ);
  snapScene.add(sRim);

  const orthoCam = new THREE.OrthographicCamera(-w / 2, w / 2, h / 2, -h / 2, 0.05, 5.0);
  orthoCam.position.set(center.x, center.y, box.max.z + 1.0);
  orthoCam.lookAt(center.x, center.y, center.z);
  orthoCam.updateProjectionMatrix();

  const rt = existingRT || new THREE.WebGLRenderTarget(1024, 768, {
    type: THREE.HalfFloatType,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    depthBuffer: true,
  });

  const prevRT = renderer.getRenderTarget();
  const prevXrEnabled = renderer.xr.enabled;
  const prevAutoClear = renderer.autoClear;
  const prevClearColor = new THREE.Color();
  renderer.getClearColor(prevClearColor);
  const prevClearAlpha = renderer.getClearAlpha();

  renderer.xr.enabled = false;
  renderer.autoClear = true;
  renderer.setRenderTarget(rt);
  renderer.setClearColor(0x000000, 0);
  renderer.clear(true, true, true);
  renderer.render(snapScene, orthoCam);

  renderer.setRenderTarget(prevRT);
  renderer.setClearColor(prevClearColor, prevClearAlpha);
  renderer.autoClear = prevAutoClear;
  renderer.xr.enabled = prevXrEnabled;

  return { rt, size: new THREE.Vector2(w, h) };
}

function ensureChristmasMorphMesh(entry) {
  if (entry.morphMesh) return entry.morphMesh;
  const geo = new THREE.PlaneGeometry(1, 1, 56, 40);
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTexA: { value: null },
      uTexB: { value: null },
      uProgress: { value: 0 },
      uSizeA: { value: new THREE.Vector2(1.4, 0.88) },
      uSizeB: { value: new THREE.Vector2(0.7, 0.90) },
    },
    vertexShader: /* glsl */ `
      uniform float uProgress;
      varying vec2 vUv;
      varying float vWave;
      void main() {
        vUv = uv;
        vec3 pos = position;
        float mid = sin(uProgress * 3.14159265);
        float dome = cos((uv.x - 0.5) * 3.14159265) * cos((uv.y - 0.5) * 3.14159265);
        float ripple = sin(uv.x * 9.42477 - uProgress * 6.28318) * cos(uv.y * 6.28318 + uProgress * 4.71238);
        float zOff = mid * (0.028 * dome + 0.012 * ripple);
        pos.z += zOff;
        vWave = zOff;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uTexA;
      uniform sampler2D uTexB;
      uniform float uProgress;
      varying vec2 vUv;
      varying float vWave;

      void main() {
        float s = clamp(uProgress, 0.0, 1.0);
        vec2 c = vUv - 0.5;
        float r = length(c);

        // Campo fluido di morphing (zero distorsione agli estremi s=0 e s=1!)
        vec2 swirl = vec2(-c.y, c.x) * (0.38 * smoothstep(0.72, 0.0, r));
        vec2 waveFlow = 0.055 * vec2(
          sin(vUv.y * 10.0 + s * 6.28318),
          cos(vUv.x * 10.0 - s * 6.28318)
        );
        vec2 flow = swirl + waveFlow;

        vec2 uvA = clamp(vUv + flow * (s * s * 0.48), 0.002, 0.998);
        vec2 uvB = clamp(vUv - flow * ((1.0 - s) * (1.0 - s) * 0.48), 0.002, 0.998);

        vec4 colA = texture2D(uTexA, uvA);
        vec4 colB = texture2D(uTexB, uvB);

        // Onda di trasformazione dal centro verso l'esterno (0 ovunque a s=0, 1 ovunque a s=1)
        float m = smoothstep(0.0, 1.0, clamp(s * 1.32 - 0.32 * (r / 0.71), 0.0, 1.0));

        // Evita bordi scuri nei vuoti trasparenti tra i pannelli di partenza
        vec3 safeRgbA = colA.a > 0.04 ? colA.rgb : colB.rgb;
        vec3 safeRgbB = colB.a > 0.04 ? colB.rgb : colA.rgb;
        vec3 rgb = mix(safeRgbA, safeRgbB, m);

        float alpha = mix(colA.a, colB.a, smoothstep(0.0, 0.85, m));
        if (alpha < 0.02) discard;

        // Leggero riflesso dorato lungo il fronte del morph
        float shimmer = 4.0 * m * (1.0 - m);
        rgb += vec3(0.32, 0.21, 0.06) * shimmer * alpha;

        gl_FragColor = vec4(rgb, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: true,
    depthTest: true,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(0, 0, 0.018);
  mesh.renderOrder = 3;
  mesh.visible = false;
  entry.group.add(mesh);
  entry.morphMesh = mesh;
  return mesh;
}

function updateChristmasPaintingFade(dt) {
  const entry = placedAssets.get("quadro_albero");
  if (!entry) return;
  const target = christmasPaintingActive ? 1.0 : 0.0;
  if (target > 0 && !entry.christmasRoot && !entry.christmasLoading) {
    preloadChristmasPainting(entry);
  }
  const cur = entry.christmasFade || 0;
  if (target > cur && !entry.christmasRoot) return;
  if (Math.abs(target - cur) < 1e-4 && cur === target) return;

  const underRoot = entry.variantRoots?.[entry.variantIndex] || entry.variantRoots?.[0];
  if (!underRoot || !entry.christmasRoot) return;

  // Cattura le viste frontali una sola volta all'inizio del morph (o se è cambiata variante)
  const capKey = `${entry.variantIndex}:${entry.group.rotation.y.toFixed(2)}`;
  if (!entry.morphSizeA || entry.morphCapKey !== capKey) {
    const resA = captureRootFrontRT(underRoot, entry, entry.morphRtA);
    entry.morphRtA = resA.rt;
    entry.morphSizeA = resA.size;
    entry.morphCapKey = capKey;
  }
  if (!entry.morphSizeB) {
    const resB = captureRootFrontRT(entry.christmasRoot, entry, entry.morphRtB);
    entry.morphRtB = resB.rt;
    entry.morphSizeB = resB.size;
  }

  const safeDt = Math.min(dt, 0.05);
  const speed = target > cur ? 1 / 3.8 : 1 / 3.6; // ~3.8s morph fluido andata, ~3.6s ritorno
  const next = target > cur
    ? Math.min(target, cur + safeDt * speed)
    : Math.max(target, cur - safeDt * speed);
  entry.christmasFade = next;

  const s = next * next * (3 - 2 * next);
  const mesh = ensureChristmasMorphMesh(entry);

  if (next <= 0.0001) {
    mesh.visible = false;
    entry.christmasRoot.visible = false;
    underRoot.visible = true;
    return;
  }
  if (next >= 0.9999) {
    mesh.visible = false;
    underRoot.visible = false;
    entry.christmasRoot.visible = true;
    return;
  }

  // Durante il morph: visibile SOLO la mesh 3D morphata (zero doppi quadri o scatti!)
  underRoot.visible = false;
  entry.christmasRoot.visible = false;
  mesh.visible = true;
  mesh.material.uniforms.uTexA.value = entry.morphRtA.texture;
  mesh.material.uniforms.uTexB.value = entry.morphRtB.texture;
  mesh.material.uniforms.uProgress.value = s;
  const w = THREE.MathUtils.lerp(entry.morphSizeA.x, entry.morphSizeB.x, s);
  const h = THREE.MathUtils.lerp(entry.morphSizeA.y, entry.morphSizeB.y, s);
  mesh.scale.set(w, h, 1);
}

async function toggleAssetVariant(assetId) {
  const entry = placedAssets.get(assetId);
  if (assetId === "quadro_albero" && christmasPaintingActive) return false;
  const urls = getAssetVariantUrls(entry?.def);
  if (!entry || urls.length === 0) return false;
  if (entry.swapAnim) return true;
  const maxVariants = 1 + urls.length;
  const targetIdx = (entry.variantIndex + 1) % maxVariants;
  if (targetIdx > 0 && !entry.variantRoots[targetIdx]) {
    setStatus(`✨ Carico foto ${targetIdx}/${urls.length}...`, "#fde047");
    const loaded = await preloadAssetVariant(entry, targetIdx);
    if (!loaded) {
      setStatus("⚠ Errore caricamento foto quadro", "#fb923c");
      return false;
    }
  }
  const msg =
    targetIdx === 0 ? `🖼️ ${entry.def.label} → Foto originale` :
                      `📷 ${entry.def.label} → Foto ${targetIdx}/${urls.length}`;
  const msgColor = targetIdx === 0 ? "#7dd3fc" : "#fde047";
  pulseHaptics(0.55, 85);
  // Cambio istantaneo (cornice ferma): si scambia solo la foto, nessuna animazione del quadro.
  if (entry.def?.swapStyle === "instant") {
    entry.swapAnim = null;
    entry.variantIndex = targetIdx;
    entry.variantRoots.forEach((r, idx) => {
      if (r) {
        r.visible = idx === targetIdx;
        r.scale.x = 1;
      }
    });
    setStatus(msg, msgColor);
    return true;
  }
  entry.swapAnim = { progress: 0, swapped: false, targetIdx };
  setStatus(msg, msgColor);
  return true;
}

function updateAssetSwaps(dt) {
  const safeDt = Math.min(dt, 0.05);
  for (const entry of placedAssets.values()) {
    const anim = entry.swapAnim;
    if (!anim) continue;
    const getRoot = (idx) => entry.variantRoots[idx] || null;
    anim.progress = Math.min(1, anim.progress + safeDt * 1.9);
    const p = anim.progress;
    // Transizione elegante a rotazione/chiusura orizzontale morbida (~0.52s)
    if (p < 0.5) {
      const s = 1 - Math.sin((p / 0.5) * Math.PI * 0.5);
      const cur = getRoot(entry.variantIndex);
      if (cur) cur.scale.x = Math.max(0.02, s);
    } else {
      if (!anim.swapped) {
        anim.swapped = true;
        entry.variantIndex = anim.targetIdx;
        entry.variantRoots.forEach((r, idx) => {
          if (r) {
            r.visible = idx === entry.variantIndex;
            r.scale.x = idx === entry.variantIndex ? 0.02 : 1;
          }
        });
      }
      const s = Math.sin(((p - 0.5) / 0.5) * Math.PI * 0.5);
      const next = getRoot(entry.variantIndex);
      if (next) next.scale.x = Math.max(0.02, s);
    }
    if (p >= 1) {
      entry.variantRoots.forEach((r) => {
        if (r) r.scale.x = 1;
      });
      entry.swapAnim = null;
    }
  }
}

async function spawnAllAssets() {
  for (let i = 0; i < ASSET_CATALOG.length; i++) {
    await spawnAsset(ASSET_CATALOG[i], null, i);
  }
  statusText.textContent = "Tutti i 9 oggetti caricati! Afferrali per posizionarli nella stanza.";
}

function startGrab(key, controller) {
  const actualKey = key === "reader" ? getCurrentReaderKey() : key;
  if (isLocked(actualKey)) {
    setStatus("🔒 Oggetto bloccato! Tocca 🔒 nel menu per sbloccarlo.", "#fca5a5");
    return;
  }
  if (actualKey === "koala") koalaHugMode = "none";
  const group = getGroupByKey(actualKey);
  if (!group) return;
  if (actualKey.startsWith("asset:")) selectedAssetId = actualKey.slice(6);
  const ctrlPos = new THREE.Vector3();
  controller.getWorldPosition(ctrlPos);
  grabState = {
    group,
    key: actualKey,
    controller,
    offsetPos: group.position.clone().sub(ctrlPos),
    startCtrlYaw: getYaw(controller),
    startGroupYaw: group.rotation.y,
    startCtrlPitch: getPitch(controller),
    startGroupPitch: group.rotation.x,
    allowPitch: actualKey === "reader" || actualKey.startsWith("reader:"),
  };
  statusText.textContent = "Spostamento attivo: rilascia per salvare la posizione.";
}

function endGrab(controller) {
  if (!grabState || (controller && grabState.controller !== controller)) return;
  const key = grabState.key;
  const grp = grabState.group;
  grabState = null;
  snapToRoomSurface(grp, key);
  if (key.startsWith("asset:")) {
    saveAssetPose(key.slice(6));
  } else {
    saveLayout(key);
  }
}

function handleAction(hitObj, sourceController = null) {
  if (!hitObj) return;
  const { action, bookIndex, bookId, assetId, lockKey } = hitObj.userData || {};
  if (action === "physicalBook") openBook(bookIndex);
  else if (action === "koala" || action === "toggleKoalaHug") toggleKoalaHug();
  else if (action === "toggleSkylight") toggleSkylight();
  else if (action === "selectSkylight") {
    if (!skylight.isEnabled()) {
      skylight.setEnabled(true, roomPlanes);
      refreshSkylightButtonVisual();
    }
    selectedAssetId = "__skylight__";
    setStatus("📐 Lucernario selezionato! Usa ↑↓←→ e Scala +/− per posizionarlo", "#93c5fd");
  }
  else if (action === "grabSkylight") {
    selectedAssetId = "__skylight__";
    if (isLocked("skylight")) setStatus("🔒 Lucernario bloccato! Tocca 🔒 per sbloccarlo.", "#fca5a5");
    else if (sourceController) startGrab("skylight", sourceController);
    else setStatus("📐 Lucernario selezionato! Usa frecce o Scala +/−", "#93c5fd");
  }
  else if (action === "toggleLock") toggleLock(lockKey);
  else if (action === "hideCatalog") setCatalogVisible(false);
  else if (action === "nextPage" && readerGroup.visible) triggerFlip(1);
  else if (action === "prevPage" && readerGroup.visible) triggerFlip(-1);
  else if (action === "tiltReaderUp" && readerGroup.visible) tiltOpenBook(0.175);
  else if (action === "tiltReaderDown" && readerGroup.visible) tiltOpenBook(-0.175);
  else if ((action === "closeBook" || action === "backToShelf") && readerGroup.visible) closeBook();
  else if (action === "resetPose") resetLayout();
  else if (action === "saveRoom") saveEntireRoom();
  else if (action === "grabReader" && sourceController) startGrab("reader", sourceController);
  else if (action === "grabCatalog" && sourceController) startGrab("catalog", sourceController);
  else if (action === "grabAsset") {
    // L'Orologio Riccioli è l'interruttore del pannello: click apre, ri-click chiude.
    if (assetId === "orologio") {
      const opening = !catalogGroup.visible;
      setCatalogVisible(opening);
      pulseHaptics(0.55, 85);
      setStatus(opening ? "🕰️ Pannello oggetti aperto" : "🕰️ Pannello oggetti chiuso", "#7dd3fc");
      return;
    }
    selectedAssetId = assetId;
    const entry = placedAssets.get(assetId);
    // Se è un orologio da polso indossabile: il click (Trigger) lo mette/toglie SEMPRE dal polso sinistro (per spostarlo usa il tasto Grip!)
    if (entry?.def?.wearableWrist) {
      toggleWearWristWatch(assetId);
      return;
    }
    // Se il quadro ha varianti magiche (altFile/altFiles), il click/trigger lo trasforma anche se bloccato!
    if (hasAssetVariants(entry?.def)) {
      toggleAssetVariant(assetId);
    } else if (isLocked(`asset:${assetId}`)) {
      setStatus(`🔒 "${entry?.def.label || assetId}" è bloccato!`, "#fca5a5");
    } else if (sourceController) {
      startGrab(`asset:${assetId}`, sourceController);
    } else {
      statusText.textContent = `Selezionato "${entry?.def.label || assetId}". Usa Scala -/+ o Grip per spostarlo.`;
    }
  }
  else if (action === "toggleAsset") {
    const def = ASSET_CATALOG.find((a) => a.id === assetId);
    if (def) {
      if (placedAssets.has(assetId) && selectedAssetId === assetId) {
        if (isLocked(`asset:${assetId}`)) setStatus(`🔒 "${def.label}" bloccato!`, "#fca5a5");
        else removeAsset(assetId);
      } else {
        spawnAsset(def, null, placedAssets.size);
      }
    }
  }
  else if (action === "addOccluder") spawnOccluder(null, null, "occluder");
  else if (action === "addSnowZone") spawnOccluder(null, null, "snowzone");
  else if (action === "addSnowEmitter") spawnOccluder(null, null, "emitter");
  else if (action === "addGiftTarget") spawnOccluder("gift_target", null, "gift");
  else if (action === "toggleOccluderGuides") {
    occluderGuidesVisible = !occluderGuidesVisible;
    refreshOccluderGuides();
    setStatus(occluderGuidesVisible ? "👁️ Guide Maschere VISIBILI (puoi spostarle)" : "🫥 Maschere INVISIBILI attive (nascondono ciò che sta dietro)", "#86efac");
  }
  else if (action === "occW-") resizeSelectedOccluder(0, -0.10);
  else if (action === "occW+") resizeSelectedOccluder(0, 0.10);
  else if (action === "occH-") resizeSelectedOccluder(1, -0.08);
  else if (action === "occH+") resizeSelectedOccluder(1, 0.08);
  else if (action === "occD-") resizeSelectedOccluder(2, -0.10);
  else if (action === "occD+") resizeSelectedOccluder(2, 0.10);
  else if (action === "spawnAllAssets") spawnAllAssets();
  else if (action === "scaleUp") scaleSelectedAsset(1.18);
  else if (action === "scaleDown") scaleSelectedAsset(0.85);
  else if (action === "removeSelected" && selectedAssetId) removeAsset(selectedAssetId);
  else if (action === "toggleSnap") {
    snapEnabled = !snapEnabled;
    if (snapBtnMesh?.userData?.setStyle) {
      snapBtnMesh.userData.setStyle(
        snapEnabled ? "🧲 Snap: ON" : "🧲 Snap: OFF",
        snapEnabled ? "#1d4ed8" : "#0f172a",
        snapEnabled ? "#93c5fd" : "#38bdf8"
      );
    }
    setStatus(snapEnabled ? "🧲 Snap pareti/tavoli ATTIVO" : "✋ Posizionamento LIBERO (Snap OFF)", "#7dd3fc");
  }
  else if (action === "flip180") moveSelected(0, 0, 0, Math.PI);
  else if (action === "moveLeft") moveSelected(-0.03, 0, 0);
  else if (action === "moveRight") moveSelected(0.03, 0, 0);
  else if (action === "moveUp") moveSelected(0, 0.03, 0);
  else if (action === "moveDown") moveSelected(0, -0.03, 0);
  else if (action === "moveFwd") moveSelected(0, 0, -0.03);
  else if (action === "moveBack") moveSelected(0, 0, 0.03);
  else if (action === "rotLeft") moveSelected(0, 0, 0, Math.PI / 12);
  else if (action === "rotRight") moveSelected(0, 0, 0, -Math.PI / 12);
}

const controllerGrips = [];
const controllerModels = [];
const controllerLines = [];

function isHandTrackingActive() {
  const sess = renderer.xr.getSession();
  if (!sess) return false;
  let hasHand = false;
  let hasController = false;
  for (const src of sess.inputSources) {
    if (src.hand) hasHand = true;
    else if (src.gamepad) hasController = true;
  }
  // Appena riprendi in mano i controller fisici, tornano subito attivi al 100%!
  if (hasController) return false;
  return hasHand;
}

function updateControllerVisibility() {
  let watchWorn = false;
  for (const e of placedAssets.values()) {
    if (e.def?.wearableWrist && e.wornOnWrist) { watchWorn = true; break; }
  }
  const menuOpen = catalogGroup.visible;
  const usingHands = isHandTrackingActive();

  for (let i = 0; i < controllerModels.length; i++) {
    controllerModels[i].visible = !usingHands && !controllers[i]?.userData?.isHand && !watchWorn && menuOpen;
  }
  for (let i = 0; i < controllerLines.length; i++) {
    if (usingHands || controllers[i]?.userData?.isHand) {
      // A mani nude: ZERO linee laser che escono dalle mani!
      controllerLines[i].visible = false;
      if (pointerDots[i]) pointerDots[i].visible = false;
      continue;
    }
    controllerLines[i].visible = true;
    controllerLines[i].material.opacity = watchWorn ? (menuOpen ? 0.65 : 0.35) : 0.65;
  }
}
// Posizione definitiva calibrata sul polso sinistro (POS 7.4 confermata sul Quest 3)
function makeWristQuat(colXArr, rollDeg = 0) {
  const cx = new THREE.Vector3(...colXArr).normalize();
  const baseZ = new THREE.Vector3(-1, 0, 0);
  const cz = baseZ.clone().addScaledVector(cx, -baseZ.dot(cx)).normalize();
  if (rollDeg) cz.applyAxisAngle(cx, THREE.MathUtils.degToRad(rollDeg)).normalize();
  const cy = new THREE.Vector3().crossVectors(cz, cx).normalize();
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(cx, cy, cz));
}
const _wristLocalPos = new THREE.Vector3(-0.052, 0.068, 0.072);
const _wristQuat = makeWristQuat([0, -0.75, -0.66], 0);

// Posizione e orientamento ESATTI all'inizio della mano sinistra (joint "wrist" = base della mano virtuale!)
// In W3C WebXR Hand Spec (mano sinistra): -Z = verso dita, +Z = verso gomito, +Y = dorso mano, +X = lato pollice
// Orologio GLB: +X = asse braccio/foro cinturino (-Z_wrist), +Z = quadrante (+Y_wrist), +Y = ore 12 (-X_wrist)
const _handWristLocalPos = new THREE.Vector3(0.0, 0.004, 0.0);
const _handWristQuat = new THREE.Quaternion().setFromRotationMatrix(
  new THREE.Matrix4().makeBasis(
    new THREE.Vector3(0, 0, -1), // +X orologio lungo la mano verso le dita
    new THREE.Vector3(-1, 0, 0), // +Y orologio (ore 12) verso lato mignolo (in alto quando guardi l'ora!)
    new THREE.Vector3(0, 1, 0)   // +Z orologio (quadrante) esce dal dorso della mano
  )
);

function getLeftTrackedHand() {
  if (!isHandTrackingActive()) return null;
  for (const h of hands) {
    if (h.userData?.connected && h.userData?.handedness === "left" && h.joints?.wrist && h.joints.wrist.visible) {
      h.joints.wrist.getWorldPosition(_wTargetPos);
      if (_wTargetPos.lengthSq() > 1e-4) return h;
    }
  }
  for (const h of hands) {
    if (h.userData?.connected && h.joints?.wrist && h.joints.wrist.visible) {
      h.joints.wrist.getWorldPosition(_wTargetPos);
      if (_wTargetPos.lengthSq() > 1e-4) return h;
    }
  }
  return null;
}

const _hW = new THREE.Vector3();
const _hM = new THREE.Vector3();
const _hI = new THREE.Vector3();
const _hP = new THREE.Vector3();
const _hAxX = new THREE.Vector3();
const _hAxY = new THREE.Vector3();
const _hAxZ = new THREE.Vector3();
const _hBasis = new THREE.Matrix4();

/**
 * Calcola la posa ESATTA 1:1 del joint "wrist" (inizio della mano virtuale sinistra),
 * così l'orologio combacia al millimetro e si muove in modo 100% solidale con la mano virtuale.
 */
function computeStableHandWatchPose(hand, outPos, outQuat) {
  const jW = hand?.joints?.wrist;
  if (!jW) return false;
  jW.updateWorldMatrix(true, false);
  jW.getWorldPosition(_hW);
  if (_hW.lengthSq() < 1e-4) return false;

  const jM = hand.joints["middle-finger-metacarpal"] || hand.joints["middle-finger-phalanx-proximal"];
  if (jM) jM.getWorldPosition(_hM);
  else _hM.copy(_hW);

  outPos.copy(_handWristLocalPos).applyMatrix4(jW.matrixWorld);
  jW.getWorldQuaternion(_wGripQuat);
  outQuat.copy(_wGripQuat).multiply(_handWristQuat);
  return true;
}

function getWatchAnchorTarget() {
  const hand = getLeftTrackedHand();
  if (hand) {
    return { node: hand, localPos: _handWristLocalPos, localQuat: _handWristQuat, isHand: true };
  }
  const leftGrip = getLeftGrip();
  if (leftGrip) {
    return { node: leftGrip, localPos: _wristLocalPos, localQuat: _wristQuat, isHand: false };
  }
  return null;
}

const _stablePos = new THREE.Vector3();
const _stableQuat = new THREE.Quaternion();
const _watchWorldPos = new THREE.Vector3();
let watchDetachCooldown = 0;

function updateHandAttachedWatch(dt) {
  const safeDt = Math.min(dt, 0.05);
  if (watchDetachCooldown > 0) watchDetachCooldown = Math.max(0, watchDetachCooldown - safeDt);
  if (watchFlyAnim) return;
  const hand = getLeftTrackedHand();
  if (!hand) {
    // Se hai ripreso in mano i controller mentre indossi l'orologio, riaggancialo al controller sinistro!
    const leftGrip = getLeftGrip();
    if (leftGrip) {
      for (const e of placedAssets.values()) {
        if (!e.def?.wearableWrist || !e.wornOnWrist) continue;
        if (e.group.parent !== leftGrip) {
          const wristScale = (0.068 / (e.def.size || 0.085)) * e.baseScale;
          leftGrip.add(e.group);
          e.group.position.copy(_wristLocalPos);
          e.group.quaternion.copy(_wristQuat);
          e.group.scale.setScalar(wristScale);
          if (e.wristOccluder) e.wristOccluder.visible = true;
          e.wornOnHand = false;
        }
      }
    }
    return;
  }

  for (const e of placedAssets.values()) {
    if (!e.def?.wearableWrist) continue;

    if (!computeStableHandWatchPose(hand, _stablePos, _stableQuat)) continue;

    // 1) AGGANCIO AUTOMATICO PER PROSSIMITÀ: appena avvicini la mano/polso sinistro all'orologio (< 16 cm),
    //    si attacca da solo al polso senza dover pizzicare nulla e fa partire tutta la sequenza!
    if (!e.wornOnWrist) {
      if (watchDetachCooldown <= 0 && !handGrab && !catalogGroup.visible) {
        e.group.getWorldPosition(_watchWorldPos);
        const distWrist = _watchWorldPos.distanceTo(_stablePos);
        const distHand = _hM.lengthSq() > 1e-4 ? _watchWorldPos.distanceTo(_hM) : distWrist;
        if (Math.min(distWrist, distHand) < 0.16) {
          toggleWearWristWatch(e.def.id, 0.45);
          return;
        }
      }
      continue;
    }

    const wristScale = (0.068 / (e.def.size || 0.085)) * e.baseScale;
    const jW = hand.joints?.wrist;

    // Aggancio rigido 1:1 direttamente come figlio del joint "wrist" (inizio della mano virtuale):
    // ZERO ritardo, ZERO deriva, 100% solidale con la mesh della mano virtuale!
    if (jW) {
      jW.updateWorldMatrix(true, false);
      if (e.group.parent !== jW) {
        jW.add(e.group);
      }
      e.group.position.copy(_handWristLocalPos);
      e.group.quaternion.copy(_handWristQuat);
      e.group.scale.setScalar(wristScale);
      if (e.wristOccluder) e.wristOccluder.visible = true;
      e.group.updateMatrixWorld(true);
      if (!e.wornOnHand) {
        e.wornOnHand = true;
        setStatus("⌚ Orologio agganciato in modo solidale all'inizio della mano!", "#c4b5fd");
      }
    }
  }
}

let watchFlyAnim = null; // { assetId, dir: "toWrist"|"toHome", t, duration, leftGrip, startPos, startQuat, startScale, wristScale }
const _wTargetPos = new THREE.Vector3();
const _wTargetQuat = new THREE.Quaternion();
const _wGripQuat = new THREE.Quaternion();
const _wTargetScale = new THREE.Vector3();

// --- Audio Natalizio (Jingle Bell Rock) sull'orologio da polso (Web Audio API, immune ai blocchi autoplay Quest 3!) ---
let jingleAudioCtx = null;
let jingleBuffer = null;
let jingleLoadPromise = null;
let jingleSource = null;
let jingleGain = null;
let jingleAnalyser = null;
let jingleFreqData = null;
let jingleStartAudioTime = 0;
let jingleStartPerfMs = 0;
let jinglePlayToken = 0;
let jingleSnowTimer = null;

function ensureJingleAudioCtx() {
  if (!jingleAudioCtx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (AC) jingleAudioCtx = new AC();
  }
  if (jingleAudioCtx && jingleAudioCtx.state === "suspended") {
    jingleAudioCtx.resume().catch(() => {});
  }
  return jingleAudioCtx;
}

function preloadJingleAudio() {
  if (jingleBuffer) return Promise.resolve(jingleBuffer);
  if (jingleLoadPromise) return jingleLoadPromise;
  const ctx = ensureJingleAudioCtx();
  if (!ctx) return Promise.resolve(null);
  jingleLoadPromise = fetch("./assets/jingle_bell_rock.mp3?v=1")
    .then((r) => r.arrayBuffer())
    .then((arr) => ctx.decodeAudioData(arr))
    .then((buf) => {
      jingleBuffer = buf;
      return buf;
    })
    .catch((err) => {
      console.warn("Jingle audio load failed:", err);
      jingleLoadPromise = null;
      return null;
    });
  return jingleLoadPromise;
}

function stopJingle(fadeSec = 0.5) {
  jinglePlayToken++;
  if (jingleSnowTimer) {
    clearTimeout(jingleSnowTimer);
    jingleSnowTimer = null;
  }
  if (!jingleSource) return;
  const src = jingleSource;
  const gain = jingleGain;
  jingleSource = null;
  jingleGain = null;
  try {
    if (jingleAudioCtx && gain && fadeSec > 0) {
      const now = jingleAudioCtx.currentTime;
      gain.gain.cancelScheduledValues(now);
      gain.gain.setValueAtTime(Math.max(0.0001, gain.gain.value), now);
      gain.gain.linearRampToValueAtTime(0.0001, now + fadeSec);
      src.stop(now + fadeSec + 0.05);
    } else {
      src.stop();
    }
  } catch {}
}

function scheduleJingleStart(delaySec = 1.0) {
  stopJingle(0.1);
  const ctx = ensureJingleAudioCtx();
  if (!ctx) return;
  const token = ++jinglePlayToken;
  const clickedAt = performance.now();

  preloadJingleAudio().then((buf) => {
    if (!buf || token !== jinglePlayToken) return;
    if (ctx.state === "suspended") ctx.resume().catch(() => {});
    const elapsedSec = (performance.now() - clickedAt) / 1000;
    const rem = Math.max(0, delaySec - elapsedSec);
    const startAt = ctx.currentTime + rem;

    const src = ctx.createBufferSource();
    src.buffer = buf;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, startAt);
    gain.gain.linearRampToValueAtTime(0.85, startAt + 0.25);
    if (!jingleAnalyser) {
      jingleAnalyser = ctx.createAnalyser();
      jingleAnalyser.fftSize = 256;
      jingleAnalyser.smoothingTimeConstant = 0.68;
      jingleAnalyser.connect(ctx.destination);
      jingleFreqData = new Uint8Array(jingleAnalyser.frequencyBinCount);
    }
    src.connect(gain);
    gain.connect(jingleAnalyser);
    src.onended = () => {
      if (jingleSource === src) {
        jingleSource = null;
        jingleGain = null;
      }
    };
    jingleStartAudioTime = startAt;
    jingleStartPerfMs = performance.now() + rem * 1000;
    src.start(startAt);
    jingleSource = src;
    jingleGain = gain;
  });
}

let musicSwapActive = false;
const dogDanceStates = {
  cane_ceramica: { blend: 0, beatAvg: 0.25, beatPulse: 0, notified: false, phaseOffset: 0.0 },
  cane_peluche:  { blend: 0, beatAvg: 0.25, beatPulse: 0, notified: false, phaseOffset: 0.85 },
};

function pushArcMoveAnim(entry, targetPos, targetRotY, targetScaleFactor, delay = 0, duration = 1.75, sideSign = 1) {
  const startPos = entry.group.position.clone();
  const dist = startPos.distanceTo(targetPos);
  const dirXZ = new THREE.Vector3(targetPos.x - startPos.x, 0, targetPos.z - startPos.z);
  const sideVec = dirXZ.lengthSq() > 1e-4
    ? new THREE.Vector3(-dirXZ.z, 0, dirXZ.x).normalize()
    : new THREE.Vector3(1, 0, 0);
  const sideAmp = sideSign * Math.min(0.24, 0.08 + dist * 0.10);

  let dRotY = targetRotY - entry.group.rotation.y;
  while (dRotY > Math.PI) dRotY -= Math.PI * 2;
  while (dRotY < -Math.PI) dRotY += Math.PI * 2;

  shuffleAnims.push({
    entry,
    startPos,
    targetPos: targetPos.clone(),
    startRotY: entry.group.rotation.y,
    dRotY,
    startScaleFactor: entry.scaleFactor,
    targetScaleFactor,
    elapsed: 0,
    delay,
    duration: duration + Math.min(0.55, dist * 0.20),
    arcHeight: Math.min(0.55, 0.18 + dist * 0.16),
    sideVec,
    sideAmp,
    done: false,
  });
}

function triggerMusicPelucheSwap() {
  const peluche = placedAssets.get("cane_peluche");
  const ballo = placedAssets.get("dance_3d");
  if (!peluche || !ballo || peluche._musicSwapOrigin || ballo._musicSwapOrigin) return;
  if (!peluche.group.visible || !ballo.group.visible) return;

  const mP = getEntryLocalMetrics(peluche);
  const mB = getEntryLocalMetrics(ballo);
  const scP = peluche.baseScale * peluche.scaleFactor;
  const scB = ballo.baseScale * ballo.scaleFactor;

  peluche._musicSwapOrigin = {
    pos: peluche.group.position.clone(),
    rotY: peluche.group.rotation.y,
    scaleFactor: peluche.scaleFactor,
  };
  ballo._musicSwapOrigin = {
    pos: ballo.group.position.clone(),
    rotY: ballo.group.rotation.y,
    scaleFactor: ballo.scaleFactor,
  };

  const slotB_baseY = ballo.group.position.y + mB.minY * scB;
  const slotB_h = mB.height * scB;
  const slotP_baseY = peluche.group.position.y + mP.minY * scP;
  const slotP_h = mP.height * scP;

  const pScale = THREE.MathUtils.clamp((slotB_h / mP.height) / peluche.baseScale, 0.15, 5.0);
  const pTargetY = slotB_baseY - mP.minY * (peluche.baseScale * pScale);
  const pTargetPos = new THREE.Vector3(ballo.group.position.x, pTargetY, ballo.group.position.z);

  const bScale = THREE.MathUtils.clamp((slotP_h / mB.height) / ballo.baseScale, 0.15, 5.0);
  const bTargetY = slotP_baseY - mB.minY * (ballo.baseScale * bScale);
  const bTargetPos = new THREE.Vector3(peluche.group.position.x, bTargetY, peluche.group.position.z);

  pushArcMoveAnim(peluche, pTargetPos, ballo.group.rotation.y, pScale, 0.0, 1.55, 1);
  pushArcMoveAnim(ballo, bTargetPos, peluche.group.rotation.y, bScale, 0.05, 1.55, -1);
}

function restoreMusicPelucheSwap() {
  const peluche = placedAssets.get("cane_peluche");
  const ballo = placedAssets.get("dance_3d");
  if (peluche?._musicSwapOrigin) {
    const o = peluche._musicSwapOrigin;
    pushArcMoveAnim(peluche, o.pos, o.rotY, o.scaleFactor, 0.0, 1.55, -1);
    delete peluche._musicSwapOrigin;
  }
  if (ballo?._musicSwapOrigin) {
    const o = ballo._musicSwapOrigin;
    pushArcMoveAnim(ballo, o.pos, o.rotY, o.scaleFactor, 0.05, 1.55, 1);
    delete ballo._musicSwapOrigin;
  }
}

function updateSingleDogDance(assetId, st, shouldDance, songElapsed, bassEnergy, safeDt) {
  const entry = placedAssets.get(assetId);
  const pivot = entry?.dancePivot;
  if (!pivot) return;

  const baseY = pivot.userData.baseY || 0;
  const localH = pivot.userData.localHeight || 1.0;

  // Se il modello attivo ha una vera animazione scheletrica ActionMeshV2 (es. Cane Ceramica),
  // usiamo quella direttamente al posto del dondolio rigido!
  if (entry.animMixer && entry.animAction && (entry.variantIndex || 0) === 0) {
    pivot.position.set(0, baseY, 0);
    pivot.rotation.set(0, 0, 0);
    pivot.scale.set(1, 1, 1);
    if (shouldDance) {
      if (!st.notified) {
        st.notified = true;
        pivot.traverse((o) => { if (o.isMesh) o.renderOrder = 3; });
        setStatus("🐶🎶 Cane Ceramica balla (ActionMeshV2)!", "#fde047");
      }
      entry.animAction.paused = false;
      entry.animMixer.update(safeDt);
    } else if (st.notified) {
      st.notified = false;
      entry.animAction.time = 0;
      entry.animAction.paused = true;
      entry.animMixer.update(0);
      pivot.traverse((o) => { if (o.isMesh) o.renderOrder = 0; });
    }
    return;
  }

  st.blend = shouldDance
    ? Math.min(1.0, st.blend + safeDt * 1.15)
    : Math.max(0.0, st.blend - safeDt * 1.5);

  if (st.blend <= 0.001) {
    pivot.position.set(0, baseY, 0);
    pivot.rotation.set(0, 0, 0);
    pivot.scale.set(1, 1, 1);
    st.beatPulse = 0;
    if (st.notified) {
      st.notified = false;
      pivot.traverse((o) => { if (o.isMesh) o.renderOrder = 0; });
    }
    return;
  }

  if (!st.notified) {
    st.notified = true;
    pivot.traverse((o) => { if (o.isMesh) o.renderOrder = 3; });
    if (assetId === "cane_ceramica") {
      setStatus("🐶🎶 I cagnolini ballano a ritmo di Jingle Bell Rock!", "#fde047");
    }
  }

  if (shouldDance && jingleAnalyser && jingleFreqData) {
    st.beatAvg = THREE.MathUtils.lerp(st.beatAvg, bassEnergy, 1.0 - Math.exp(-safeDt * 2.8));
    const transient = THREE.MathUtils.clamp((bassEnergy - st.beatAvg * 0.88) * 4.8, 0, 1);
    st.beatPulse = Math.max(transient, st.beatPulse * Math.exp(-safeDt * 7.2));
  } else {
    st.beatPulse *= Math.exp(-safeDt * 6.0);
  }

  const groove = THREE.MathUtils.clamp(0.72 + bassEnergy * 0.65, 0.72, 1.28);
  const musicTime = Math.max(0, songElapsed);
  const beatPhase = musicTime * Math.PI * 2.0 * 2.0 + st.phaseOffset;
  const swayPhase = beatPhase * 0.5;

  const b = st.blend * st.blend * (3 - 2 * st.blend);
  const rockZ = Math.sin(swayPhase) * (0.24 + 0.11 * st.beatPulse) * b * groove;
  const twistY = Math.sin(swayPhase + 0.35) * (0.38 + 0.16 * st.beatPulse) * b * groove;
  const nodX = Math.abs(Math.sin(beatPhase)) * 0.15 * (0.55 + 0.45 * st.beatPulse) * b * groove;

  const bounce = Math.abs(Math.sin(beatPhase)) * 0.55 + st.beatPulse * 0.45;
  const stretchY = 1.0 + (bounce - 0.32) * 0.16 * b * groove;
  const squashXZ = 1.0 / Math.sqrt(Math.max(0.78, stretchY));
  const hop = Math.max(0, Math.sin(beatPhase)) * (0.065 + 0.055 * st.beatPulse) * localH * b * groove;

  pivot.position.set(0, baseY + hop, 0);
  pivot.rotation.set(nodX, twistY, rockZ);
  pivot.scale.set(squashXZ, stretchY, squashXZ);
}

function updateCaneMusicDance(dt) {
  const safeDt = Math.min(dt, 0.05);
  let songElapsed = -1;
  if (jingleSource) {
    const audioElapsed = jingleAudioCtx ? (jingleAudioCtx.currentTime - jingleStartAudioTime) : -1;
    const perfElapsed = (performance.now() - jingleStartPerfMs) / 1000;
    songElapsed = Math.max(audioElapsed, perfElapsed);
  }

  // Scambia Cane Uncinetto <-> Ballo 3D appena parte la canzone, e rimettili a posto quando finisce
  if (jingleSource && songElapsed >= 0.4 && !musicSwapActive) {
    musicSwapActive = true;
    triggerMusicPelucheSwap();
  } else if (!jingleSource && musicSwapActive) {
    musicSwapActive = false;
    restoreMusicPelucheSwap();
  }

  const shouldDance = Boolean(jingleSource && songElapsed >= 2.0);
  let bassEnergy = 0.45;
  if (shouldDance && jingleAnalyser && jingleFreqData) {
    jingleAnalyser.getByteFrequencyData(jingleFreqData);
    let sum = 0;
    for (let i = 0; i < 6; i++) sum += jingleFreqData[i];
    bassEnergy = sum / (6 * 255);
  }

  updateSingleDogDance("cane_ceramica", dogDanceStates.cane_ceramica, shouldDance, songElapsed, bassEnergy, safeDt);
  updateSingleDogDance("cane_peluche", dogDanceStates.cane_peluche, shouldDance, songElapsed, bassEnergy, safeDt);
}

function getLeftGrip() {
  return controllerGrips.find((g) => g.userData.handedness === "left") || controllerGrips[0] || null;
}

function startWristSurpriseSequence(entry) {
  scheduleJingleStart(10.0);
  jingleSnowTimer = setTimeout(() => {
    jingleSnowTimer = null;
    if (!entry.wornOnWrist) return;
    christmasPaintingActive = true;
    skylight.setEnabled(true, roomPlanes, getCurrentSnowEmitters());
    refreshSkylightButtonVisual();
  }, 10000);
}

function toggleWearWristWatch(assetId, flyDuration = 1.05) {
  const entry = placedAssets.get(assetId);
  if (!entry) return;
  if (watchFlyAnim && watchFlyAnim.assetId === assetId) return; // già in volo

  if (!entry.wornOnWrist) {
    const target = getWatchAnchorTarget();
    if (!target) {
      setStatus("⌚ Entra in AR con mani o controller per indossarlo al polso!", "#fde047");
      return;
    }
    if (!entry.homePos) {
      entry.homePos = entry.group.position.clone();
      entry.homeRotY = entry.group.rotation.y;
      entry.homeScale = entry.group.scale.clone();
    }
    const wristScale = (0.068 / (entry.def.size || 0.085)) * entry.baseScale;
    watchFlyAnim = {
      assetId,
      dir: "toWrist",
      t: 0,
      duration: flyDuration,
      targetNode: target.node,
      targetLocalPos: target.localPos,
      targetLocalQuat: target.localQuat,
      isHandTarget: target.isHand,
      startPos: entry.group.position.clone(),
      startQuat: entry.group.quaternion.clone(),
      startScale: entry.group.scale.clone(),
      wristScale,
    };
    entry.wornOnWrist = true;
    entry.wornOnHand = target.isHand;
    pulseHaptics(0.65, 90);
    setStatus(target.isHand ? "⌚ Orologio agganciato al tuo polso... ✨" : "⌚ Orologio in arrivo sul polso... ✨", "#c4b5fd");
  } else {
    if (entry.wristOccluder) entry.wristOccluder.visible = false;
    watchDetachCooldown = 3.2; // 3.2s per allontanare la mano senza che si riattacchi subito!
    christmasPaintingActive = false;
    stopJingle(0.6);
    skylight.setEnabled(false, roomPlanes, getCurrentSnowEmitters());
    refreshSkylightButtonVisual();
    // Stacca dal polso mantenendo esattamente la posa mondiale corrente, poi vola dolcemente al suo posto!
    const worldPos = new THREE.Vector3();
    const worldQuat = new THREE.Quaternion();
    const worldScale = new THREE.Vector3();
    entry.group.updateWorldMatrix(true, false);
    entry.group.matrixWorld.decompose(worldPos, worldQuat, worldScale);
    scene.add(entry.group);
    entry.group.position.copy(worldPos);
    entry.group.quaternion.copy(worldQuat);
    entry.group.scale.copy(worldScale);
    watchFlyAnim = {
      assetId,
      dir: "toHome",
      t: 0,
      duration: 1.05,
      leftGrip: null,
      startPos: worldPos,
      startQuat: worldQuat,
      startScale: worldScale,
      wristScale: 1,
    };
    pulseHaptics(0.55, 70);
    setStatus("⌚ Orologio in ritorno al suo posto...", "#7dd3fc");
  }
}

function updateWatchFlyAnim(dt) {
  if (!watchFlyAnim) return;
  const a = watchFlyAnim;
  const entry = placedAssets.get(a.assetId);
  if (!entry) { watchFlyAnim = null; return; }

  a.t = Math.min(1, a.t + Math.min(dt, 0.05) / a.duration);
  const s = a.t * a.t * (3 - 2 * a.t); // smoothstep come il Koala
  const arcY = Math.sin(a.t * Math.PI) * 0.07;

  if (a.dir === "toWrist") {
    if (a.isHandTarget) {
      computeStableHandWatchPose(a.targetNode, _wTargetPos, _wTargetQuat);
    } else {
      a.targetNode.updateWorldMatrix(true, false);
      _wTargetPos.copy(a.targetLocalPos).applyMatrix4(a.targetNode.matrixWorld);
      a.targetNode.getWorldQuaternion(_wGripQuat);
      _wTargetQuat.copy(_wGripQuat).multiply(a.targetLocalQuat);
    }
    _wTargetScale.setScalar(a.wristScale);

    entry.group.position.lerpVectors(a.startPos, _wTargetPos, s);
    entry.group.position.y += arcY;
    entry.group.quaternion.slerpQuaternions(a.startQuat, _wTargetQuat, s);
    entry.group.scale.lerpVectors(a.startScale, _wTargetScale, s);

    if (a.t >= 1) {
      if (a.isHandTarget) {
        // Aggancio diretto 1:1 sul joint "wrist" (inizio mano virtuale) -> 100% solidale!
        const jW = a.targetNode?.joints?.wrist;
        if (jW) {
          jW.add(entry.group);
          entry.group.position.copy(_handWristLocalPos);
          entry.group.quaternion.copy(_handWristQuat);
          entry.group.scale.setScalar(a.wristScale);
          entry.group.updateMatrixWorld(true);
        } else {
          scene.add(entry.group);
          entry.group.position.copy(_wTargetPos);
          entry.group.quaternion.copy(_wTargetQuat);
          entry.group.scale.setScalar(a.wristScale);
        }
      } else {
        a.targetNode.add(entry.group);
        entry.group.position.copy(a.targetLocalPos);
        entry.group.quaternion.copy(a.targetLocalQuat);
        entry.group.scale.setScalar(a.wristScale);
      }
      if (entry.wristOccluder) entry.wristOccluder.visible = true;
      watchFlyAnim = null;
      pulseHaptics(0.85, 130);
      // La sequenza sorpresa (15s -> musica/notte/neve/albero -> +25s freccia) parte SOLO da quando si attacca al polso!
      startWristSurpriseSequence(entry);
      setStatus("⌚ Orologio indossato al polso sinistro! ✨", "#c4b5fd");
    }
  } else {
    _wTargetPos.copy(entry.homePos || a.startPos);
    _wTargetQuat.setFromAxisAngle(UP_AXIS, entry.homeRotY || 0);
    _wTargetScale.copy(entry.homeScale || a.startScale);

    entry.group.position.lerpVectors(a.startPos, _wTargetPos, s);
    entry.group.position.y += arcY;
    entry.group.quaternion.slerpQuaternions(a.startQuat, _wTargetQuat, s);
    entry.group.scale.lerpVectors(a.startScale, _wTargetScale, s);

    if (a.t >= 1) {
      entry.group.position.copy(_wTargetPos);
      entry.group.rotation.set(0, entry.homeRotY || 0, 0);
      entry.group.scale.copy(_wTargetScale);
      entry.wornOnWrist = false;
      watchFlyAnim = null;
      pulseHaptics(0.55, 70);
      setStatus("⌚ Orologio riposto nella stanza!", "#7dd3fc");
    }
  }
}

for (let i = 0; i < 2; i++) {
  const controller = renderer.xr.getController(i);
  const lineGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, -2.5)]);
  const line = new THREE.Line(lineGeo, new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.65 }));
  controller.add(line);
  controllerLines.push(line);
  scene.add(controller);

  const grip = renderer.xr.getControllerGrip(i);
  const ctrlModel = controllerModelFactory.createControllerModel(grip);
  ctrlModel.visible = false;
  grip.add(ctrlModel);
  controllerModels.push(ctrlModel);
  scene.add(grip);
  controllerGrips.push(grip);
  controller.addEventListener("connected", (e) => {
    grip.userData.handedness = e.data?.handedness || "";
    controller.userData.isHand = Boolean(e.data?.hand);
    updateControllerVisibility();
  });
  controller.addEventListener("disconnected", () => {
    controller.userData.isHand = false;
    endGrab(controller);
    updateControllerVisibility();
  });

  controller.addEventListener("selectstart", () => {
    if (controller.userData.isHand || isHandTrackingActive()) return;
    tempMatrix.identity().extractRotation(controller.matrixWorld);
    raycaster.ray.origin.setFromMatrixPosition(controller.matrixWorld);
    raycaster.ray.direction.set(0, 0, -1).applyMatrix4(tempMatrix);
    const activeTargets = interactables.filter((o) => o.visible && isGroupVisible(o));
    const hits = raycaster.intersectObjects(activeTargets, false);
    if (hits.length > 0) handleAction(hits[0].object, controller);
  });

  controller.addEventListener("selectend", () => endGrab(controller));

  // Tasto Grip (Squeeze) sui controller Quest: afferra l'oggetto puntato oppure libreria/libro!
  controller.addEventListener("squeezestart", () => {
    if (controller.userData.isHand || isHandTrackingActive()) return;
    tempMatrix.identity().extractRotation(controller.matrixWorld);
    raycaster.ray.origin.setFromMatrixPosition(controller.matrixWorld);
    raycaster.ray.direction.set(0, 0, -1).applyMatrix4(tempMatrix);
    const activeTargets = interactables.filter((o) => o.visible && isGroupVisible(o));
    const hits = raycaster.intersectObjects(activeTargets, false);
    const hitAct = hits.length > 0 ? hits[0].object.userData?.action : null;
    if (hitAct === "grabReader" || hitAct === "nextPage" || hitAct === "prevPage" || hitAct === "closeBook" || hitAct === "tiltReaderUp" || hitAct === "tiltReaderDown") {
      startGrab("reader", controller);
    } else if (hitAct === "grabAsset") {
      const aid = hits[0].object.userData.assetId;
      if (!placedAssets.get(aid)?.wornOnWrist) startGrab(`asset:${aid}`, controller);
    } else if (hitAct === "grabSkylight") {
      selectedAssetId = "__skylight__";
      startGrab("skylight", controller);
    } else if (hitAct === "koala") {
      startGrab("koala", controller);
    } else if (hitAct === "physicalBook") {
      selectedBookId = hits[0].object.userData.bookId;
      startGrab(`book:${selectedBookId}`, controller);
    } else if (readerGroup.visible) {
      startGrab("reader", controller);
    } else if (selectedAssetId && placedAssets.has(selectedAssetId)) {
      startGrab(`asset:${selectedAssetId}`, controller);
    } else if (selectedBookId && physicalBooks.has(selectedBookId)) {
      startGrab(`book:${selectedBookId}`, controller);
    }
  });
  controller.addEventListener("squeezeend", () => endGrab(controller));

  controllers.push(controller);

  // Hand tracking nativo (mesh grigia nascosta in Passthrough così vedi le tue mani reali!)
  const hand = renderer.xr.getHand(i);
  const handModel = handModelFactory.createHandModel(hand, "mesh");
  handModel.visible = false;
  hand.add(handModel);
  hand.addEventListener("connected", (e) => {
    hand.userData.connected = true;
    hand.userData.handedness = e.data?.handedness || "";
    updateControllerVisibility();
  });
  hand.addEventListener("disconnected", () => {
    hand.userData.connected = false;
    hand.userData.handedness = "";
    updateControllerVisibility();
  });
  scene.add(hand);
  hands.push(hand);

  const dot = new THREE.Mesh(
    new THREE.SphereGeometry(0.008, 12, 12),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
  );
  dot.visible = false;
  scene.add(dot);
  pointerDots.push(dot);
}

function isGroupVisible(obj) {
  let cur = obj;
  while (cur) {
    if (!cur.visible) return false;
    cur = cur.parent;
  }
  return true;
}

// Tocco diretto col dito indice + Gestione Mani 1-dito (sposta) e 2-mani (ruota/scala) in AR
let touchCooldown = 0;
const handPinch = [
  { active: false, pos: new THREE.Vector3() },
  { active: false, pos: new THREE.Vector3() },
];
let handGrab = null; // { key, group, handIdx, offset, twoHand: false, startAngle, startDist, startRotY, startScale }

function findGrabTargetAt(pos) {
  const activeTargets = interactables.filter((o) => o.visible && isGroupVisible(o));
  const box = new THREE.Box3();
  for (const target of activeTargets) {
    const act = target.userData?.action;
    if (act === "grabAsset" || act === "physicalBook" || act === "koala" || act === "grabReader" || act === "grabCatalog") {
      box.setFromObject(target).expandByScalar(0.09);
      if (box.containsPoint(pos)) {
        let k;
        if (act === "grabAsset") k = `asset:${target.userData.assetId}`;
        else if (act === "physicalBook") k = `book:${target.userData.bookId}`;
        else if (act === "koala") k = "koala";
        else if (act === "grabReader") k = getCurrentReaderKey();
        else k = act.replace("grab", "").toLowerCase();
        if (isLocked(k)) continue;
        return k;
      }
    }
  }
  return null;
}

let watchDetachHoldSec = 0;

function updateHandGestures(dt) {
  // A mani nude disabilitiamo completamente spostamento, rotazione e zoom sugli oggetti della stanza:
  // le mani interagiscono SOLO con l'orologio da polso (aggancio automatico per prossimità in
  // updateHandAttachedWatch, e tocco prolungato 0.35s col dito indice DESTRO sull'orologio per toglierlo).
  handGrab = null;
  handPinch[0].active = false;
  handPinch[1].active = false;

  if (watchFlyAnim) {
    watchDetachHoldSec = 0;
    return;
  }

  if (touchCooldown > 0) {
    touchCooldown -= dt;
    watchDetachHoldSec = 0;
    return;
  }

  const leftHand = getLeftTrackedHand();
  const rightHand = hands.find((h) => h !== leftHand && h.userData?.handedness === "right");
  const tip = rightHand?.joints?.["index-finger-tip"];
  if (!tip) {
    watchDetachHoldSec = 0;
    return;
  }

  const pos = new THREE.Vector3();
  tip.getWorldPosition(pos);
  if (pos.lengthSq() < 1e-4) {
    watchDetachHoldSec = 0;
    return;
  }

  const activeTargets = interactables.filter((o) => o.visible && isGroupVisible(o));
  const box = new THREE.Box3();
  let touchingWatch = null;
  for (const target of activeTargets) {
    if (target.userData?.action !== "grabAsset") continue;
    const targetEntry = placedAssets.get(target.userData.assetId);
    if (!targetEntry?.def?.wearableWrist || !targetEntry?.wornOnWrist) continue;
    box.setFromObject(target).expandByScalar(0.008);
    if (box.containsPoint(pos)) {
      touchingWatch = target;
      break;
    }
  }

  if (touchingWatch) {
    watchDetachHoldSec += Math.min(dt, 0.05);
    if (watchDetachHoldSec >= 0.35) {
      watchDetachHoldSec = 0;
      handleAction(touchingWatch);
      touchCooldown = 1.5;
    }
  } else {
    watchDetachHoldSec = 0;
  }
}

// Click/Tap + Drag 2D su Tablet/Telefono/Desktop
const pointer = new THREE.Vector2();
const dragPlane = new THREE.Plane();
const dragHit = new THREE.Vector3();
let drag2D = null; // { key, group, offset }

const moveFwdVec = new THREE.Vector3();
const moveRightVec = new THREE.Vector3();

function moveSelected(dx, dy, dz, dRotY = 0) {
  let grp = null;
  let key = null;
  if (selectedAssetId === "__skylight__") {
    grp = skylight.group;
    key = "skylight";
  } else if (selectedAssetId && placedAssets.has(selectedAssetId)) {
    grp = placedAssets.get(selectedAssetId).group;
    key = `asset:${selectedAssetId}`;
  } else if (readerGroup.visible) {
    grp = readerGroup;
    key = getCurrentReaderKey();
  } else if (selectedBookId && physicalBooks.has(selectedBookId)) {
    grp = physicalBooks.get(selectedBookId).group;
    key = `book:${selectedBookId}`;
  } else {
    grp = koala.group;
    key = "koala";
  }
  if (!grp) return;
  if (isLocked(key)) {
    setStatus("🔒 Oggetto bloccato! Sblocca prima col lucchetto.", "#fca5a5");
    return;
  }

  // Spostamento relativo a dove stai guardando (super intuitivo in Passthrough!)
  const activeCam = renderer.xr.isPresenting ? renderer.xr.getCamera(camera) : camera;
  activeCam.getWorldDirection(moveFwdVec);
  moveFwdVec.y = 0;
  if (moveFwdVec.lengthSq() < 0.001) moveFwdVec.set(0, 0, -1);
  moveFwdVec.normalize();
  moveRightVec.crossVectors(moveFwdVec, new THREE.Vector3(0, 1, 0)).normalize();

  // dx > 0 = destra, dz < 0 = avanti (verso dove guardi)
  grp.position.addScaledVector(moveRightVec, dx);
  grp.position.addScaledVector(moveFwdVec, -dz);
  grp.position.y += dy;
  grp.rotation.y += dRotY;
  if (key.startsWith("asset:")) saveAssetPose(selectedAssetId);
  else saveLayout(key);
  updateSelectionBox();
}

renderer.domElement.addEventListener("pointerdown", (e) => {
  if (renderer.xr.isPresenting) return;
  pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
  pointer.y = -(e.clientY / window.innerHeight) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);
  const activeTargets = interactables.filter((o) => o.visible && isGroupVisible(o));
  const hits = raycaster.intersectObjects(activeTargets, false);
  if (hits.length === 0) return;

  const hitObj = hits[0].object;
  const act = hitObj.userData?.action;
  if (act === "grabAsset" && hitObj.userData.assetId === "orologio") {
    e.stopImmediatePropagation();
    e.preventDefault();
    const opening = !catalogGroup.visible;
    setCatalogVisible(opening);
    setStatus(opening ? "🕰️ Pannello oggetti aperto" : "🕰️ Pannello oggetti chiuso", "#7dd3fc");
    return;
  }
  if (act === "grabAsset" || act === "grabSkylight" || act === "physicalBook" || act === "koala" || act === "grabReader" || act === "grabCatalog") {
    e.stopImmediatePropagation();
    e.preventDefault();
    let key;
    if (act === "grabAsset") {
      key = `asset:${hitObj.userData.assetId}`;
      selectedAssetId = hitObj.userData.assetId;
      updateSelectionBox();
    } else if (act === "grabSkylight") {
      key = "skylight";
      selectedAssetId = "__skylight__";
      updateSelectionBox();
    } else if (act === "physicalBook") {
      key = `book:${hitObj.userData.bookId}`;
      selectedBookId = hitObj.userData.bookId;
    } else if (act === "koala") {
      key = "koala";
    } else if (act === "grabReader") {
      key = getCurrentReaderKey();
    } else {
      key = act.replace("grab", "").toLowerCase();
    }
    const isMagicAsset = act === "grabAsset" && hasAssetVariants(placedAssets.get(hitObj.userData.assetId)?.def);
    if (isLocked(key)) {
      if (act === "koala" || isMagicAsset) handleAction(hitObj);
      else setStatus("🔒 Oggetto bloccato! Sblocca prima col lucchetto.", "#fca5a5");
      return;
    }
    const grp = getGroupByKey(key);
    if (grp) {
      const camDir = new THREE.Vector3();
      camera.getWorldDirection(camDir);
      dragPlane.setFromNormalAndCoplanarPoint(camDir.negate(), hits[0].point);
      const isTapOrDrag = act === "physicalBook" || act === "koala" || isMagicAsset;
      drag2D = {
        key,
        group: grp,
        offset: grp.position.clone().sub(hits[0].point),
        pendingClick: isTapOrDrag ? { hitObj, startX: e.clientX, startY: e.clientY, moved: false } : null,
      };
      controls.enabled = false;
      if (!isTapOrDrag) {
        statusText.textContent = `Trascinamento attivo (${placedAssets.get(selectedAssetId)?.def.label || key})...`;
      }
      return;
    }
  }
  e.stopImmediatePropagation();
  handleAction(hitObj);
  updateSelectionBox();
}, { capture: true });

renderer.domElement.addEventListener("pointermove", (e) => {
  if (!drag2D || renderer.xr.isPresenting) return;
  e.stopImmediatePropagation();
  e.preventDefault();
  if (drag2D.pendingClick && !drag2D.pendingClick.moved) {
    const dist = Math.hypot(e.clientX - drag2D.pendingClick.startX, e.clientY - drag2D.pendingClick.startY);
    if (dist < 6) return;
    drag2D.pendingClick.moved = true;
    statusText.textContent = "Spostamento fotolibro sul tavolo...";
  }
  pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
  pointer.y = -(e.clientY / window.innerHeight) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);
  if (raycaster.ray.intersectPlane(dragPlane, dragHit)) {
    drag2D.group.position.copy(dragHit).add(drag2D.offset);
    updateSelectionBox();
  }
}, { capture: true });

function stopDrag2D(e) {
  if (!drag2D) return;
  if (e) e.stopImmediatePropagation();
  const { key, pendingClick } = drag2D;
  drag2D = null;
  controls.enabled = true;
  if (pendingClick && !pendingClick.moved) {
    handleAction(pendingClick.hitObj);
    updateSelectionBox();
    return;
  }
  if (key.startsWith("asset:")) saveAssetPose(key.slice(6));
  else saveLayout(key);
  updateSelectionBox();
}
renderer.domElement.addEventListener("pointerup", stopDrag2D, { capture: true });
renderer.domElement.addEventListener("pointercancel", stopDrag2D, { capture: true });

const btnPrev = document.getElementById("btn-prev");
if (btnPrev) btnPrev.onclick = () => triggerFlip(-1);
const btnNext = document.getElementById("btn-next");
if (btnNext) btnNext.onclick = () => triggerFlip(1);
const btnShelf = document.getElementById("btn-shelf");
if (btnShelf) btnShelf.onclick = () => closeBook();
const btnKoala = document.getElementById("btn-koala");
if (btnKoala) btnKoala.onclick = () => toggleKoalaHug();
const btnSaveRoom = document.getElementById("btn-save-room");
if (btnSaveRoom) btnSaveRoom.onclick = () => saveEntireRoom();
const btnSkylight = document.getElementById("btn-skylight");
if (btnSkylight) btnSkylight.onclick = () => toggleSkylight();
document.getElementById("btn-spawn-all").onclick = () => spawnAllAssets();
document.getElementById("btn-scale-down").onclick = () => scaleSelectedAsset(0.85);
document.getElementById("btn-scale-up").onclick = () => scaleSelectedAsset(1.18);
document.getElementById("btn-rot-l").onclick = () => moveSelected(0, 0, 0, 0.25);
document.getElementById("btn-rot-r").onclick = () => moveSelected(0, 0, 0, -0.25);
document.getElementById("btn-mv-l").onclick = () => moveSelected(-0.08, 0, 0);
document.getElementById("btn-mv-r").onclick = () => moveSelected(0.08, 0, 0);
document.getElementById("btn-mv-u").onclick = () => moveSelected(0, 0.08, 0);
document.getElementById("btn-mv-d").onclick = () => moveSelected(0, -0.08, 0);
document.getElementById("btn-mv-f").onclick = () => moveSelected(0, 0, 0.08);
document.getElementById("btn-mv-b").onclick = () => moveSelected(0, 0, -0.08);
document.getElementById("btn-reset-pos").onclick = () => resetLayout();

// ============================================================================
// 7. Pulsante WebXR Passthrough AR (Quest 3 + Space Setup + Persistent Anchors)
// ============================================================================
const roomPlanes = []; // { orientation, pos: Vector3, normal: Vector3, yaw: number }
const WALL_OBJECT_IDS = new Set(["quadro_rosso", "quadro_albero", "quadro_marilyn", "orologio", "ventaglio", "cubi_fiori"]);

function updateRoomPlanes(frame) {
  const refSpace = renderer.xr.getReferenceSpace();
  if (!refSpace || !frame.detectedPlanes) return;
  roomPlanes.length = 0;
  for (const plane of frame.detectedPlanes) {
    const pose = frame.getPose(plane.planeSpace, refSpace);
    if (!pose) continue;
    const p = pose.transform.position;
    const o = pose.transform.orientation;
    const q = new THREE.Quaternion(o.x, o.y, o.z, o.w);
    // In WebXR planeSpace, +Y is the plane normal
    const normal = new THREE.Vector3(0, 1, 0).applyQuaternion(q).normalize();
    const yaw = Math.atan2(normal.x, normal.z);
    let area = 0;
    if (plane.polygon && plane.polygon.length >= 3) {
      for (let i = 0; i < plane.polygon.length; i++) {
        const a = plane.polygon[i];
        const b = plane.polygon[(i + 1) % plane.polygon.length];
        area += a.x * b.z - b.x * a.z;
      }
      area = Math.abs(area) * 0.5;
    }
    roomPlanes.push({
      orientation: plane.orientation, // "horizontal" | "vertical"
      semanticLabel: plane.semanticLabel || "",
      area,
      pos: new THREE.Vector3(p.x, p.y, p.z),
      normal,
      quatInv: q.clone().invert(),
      polygon: plane.polygon ? Array.from(plane.polygon, (pt) => ({ x: pt.x, z: pt.z })) : null,
      yaw,
    });
  }
  if (roomPlanes.length > 0 && !roomRelApplied) {
    applyRoomRelativeLayout();
  }
}

function snapToRoomSurface(grp, key) {
  if (!snapEnabled || !roomPlanes.length || !grp) return false;
  const assetId = key.startsWith("asset:") ? key.slice(6) : null;
  const preferWall = assetId && WALL_OBJECT_IDS.has(assetId);
  const objPos = grp.position;

  let bestPlane = null;
  let bestDist = preferWall ? 0.18 : 0.14;

  for (const pl of roomPlanes) {
    if (preferWall && pl.orientation !== "vertical") continue;
    if (!preferWall && pl.orientation !== "horizontal") continue;
    const diff = objPos.clone().sub(pl.pos);
    const signedDist = diff.dot(pl.normal);
    const absDist = Math.abs(signedDist);
    if (absDist < bestDist) {
      bestDist = absDist;
      bestPlane = { pl, signedDist };
    }
  }

  if (!bestPlane) return false;
  const { pl, signedDist } = bestPlane;
  if (pl.orientation === "vertical") {
    // Mantiene il lato verso cui il quadro sta già guardando (NON lo ribalta MAI al contrario!)
    const curY = grp.rotation.y;
    const normAng = (a) => Math.atan2(Math.sin(a), Math.cos(a));
    const d0 = Math.abs(normAng(curY - pl.yaw));
    const d180 = Math.abs(normAng(curY - (pl.yaw + Math.PI)));
    grp.rotation.y = d0 <= d180 ? pl.yaw : pl.yaw + Math.PI;

    // Calcola il semi-spessore reale lungo la normale per appoggiarlo a filo muro senza sprofondare
    const box = new THREE.Box3().setFromObject(grp);
    const sz = box.getSize(new THREE.Vector3());
    const halfDepth = (Math.abs(pl.normal.x) * sz.x + Math.abs(pl.normal.z) * sz.z) * 0.5;
    const sign = signedDist >= 0 ? 1 : -1;
    grp.position.addScaledVector(pl.normal, sign * (halfDepth + 0.008) - signedDist);
    setStatus("🧲 Allineato a filo parete!", "#86efac");
  } else {
    // Appoggia sulla superficie orizzontale (tavolo/mensola)
    const box = new THREE.Box3().setFromObject(grp);
    const halfH = (box.max.y - box.min.y) * 0.5;
    grp.position.y += (halfH - signedDist);
    setStatus("🧲 Appoggiato sulla superficie!", "#86efac");
  }
  return true;
}

async function initXR() {
  if (!navigator.xr) {
    arBtn.textContent = "WebXR non supportato su questo browser";
    arBtn.disabled = true;
    return;
  }
  const supported = await navigator.xr.isSessionSupported("immersive-ar");
  if (!supported) {
    arBtn.textContent = "Apri su Meta Quest Browser per AR";
    arBtn.disabled = true;
    return;
  }
  arBtn.onclick = async () => {
    // Sblocca subito Web Audio API dentro il gesto utente così la musica parte al 100% anche a mani nude!
    ensureJingleAudioCtx();
    preloadJingleAudio();
    const session = await navigator.xr.requestSession("immersive-ar", {
      optionalFeatures: ["local-floor", "hand-tracking", "anchors", "plane-detection", "mesh-detection", "layers"],
    });
    // Super-sampling WebXR 1.5x + MSAA + Foveation OFF per massima nitidezza anti-aliasing su Quest 3!
    if (typeof renderer.xr.setFramebufferScaleFactor === "function") {
      try { renderer.xr.setFramebufferScaleFactor(1.5); } catch (_) {}
    }
    renderer.xr.setSession(session);
    // Disattiva del tutto il Foveated Rendering (0 = nitidezza piena uniforme su tutta la lente!)
    if (typeof renderer.xr.setFoveation === "function") {
      try { renderer.xr.setFoveation(0); } catch (_) {}
    }
    renderer.shadowMap.enabled = false;
    dirLight.castShadow = false;
    session.addEventListener("end", () => {
      arBtn.style.display = "";
      renderer.domElement.style.visibility = "hidden";
      renderer.shadowMap.enabled = true;
      dirLight.castShadow = true;
      roomAnchor = null;
      lastAnchorFrame = null;
      appliedAnchorFrame = null;
    });
    arBtn.style.display = "none";
    renderer.domElement.style.visibility = "visible";
    roomAnchor = null;
    lastAnchorFrame = null;
    appliedAnchorFrame = null;
    restoredKeys.clear();
    pendingAnchorRestore = true;
    roomRelApplied = false;
    if (catalogGroup.visible) {
      setTimeout(() => { if (renderer.xr.isPresenting && catalogGroup.visible) placeCatalogInFront(); }, 350);
    }
    setStatus("AR attivo • Aggancio stanza in corso...", "#7dd3fc");
  };
}
initXR();

// Carica eventuale books.json, assets.json e ripristina posizioni salvate
const DEFAULT_KOALA_POSE = { pos: [0.58, 0.92, -0.72], rotY: -0.35 };
const koala = createKoala();
koala.group.position.set(...DEFAULT_KOALA_POSE.pos);
koala.group.rotation.y = DEFAULT_KOALA_POSE.rotY;
scene.add(koala.group);
interactables.push(koala.hitMesh);

const skylight = createSkylightAndSnow(scene);
interactables.push(skylight.hitMesh);

let koalaHugMode = "none"; // "none" | "hugging" | "returning"
const koalaHomePos = new THREE.Vector3(...DEFAULT_KOALA_POSE.pos);
let koalaHomeRotY = DEFAULT_KOALA_POSE.rotY;
const koalaFlyStartPos = new THREE.Vector3();
let koalaFlyStartRotY = 0;
const koalaFlyEndPos = new THREE.Vector3();
let koalaFlyEndRotY = 0;
let koalaFlyT = 1; // 0..1 smoothstep trajectory

function lerpAngle(a, b, t) {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

function computeChestTarget(outPos) {
  const xrCam = renderer.xr.isPresenting ? renderer.xr.getCamera(camera) : camera;
  xrCam.getWorldPosition(koalaUserPos);
  xrCam.getWorldDirection(koalaCamDir);
  koalaCamDir.y = 0;
  if (koalaCamDir.lengthSq() < 0.001) koalaCamDir.set(0, 0, -1);
  koalaCamDir.normalize();
  outPos.copy(koalaUserPos).addScaledVector(koalaCamDir, renderer.xr.isPresenting ? 0.29 : 0.62);
  outPos.y = renderer.xr.isPresenting ? koalaUserPos.y - 0.38 : koalaUserPos.y - 0.26;
  return Math.atan2(koalaUserPos.x - outPos.x, koalaUserPos.z - outPos.z);
}

function toggleKoalaHug(forceMode = null) {
  const nextMode = forceMode || (koalaHugMode === "none" || koalaHugMode === "returning" ? "hugging" : "returning");
  if (nextMode === "hugging") {
    if (koalaHugMode === "none") {
      koalaHomePos.copy(koala.group.position);
      koalaHomeRotY = koala.group.rotation.y;
    }
    koalaFlyStartPos.copy(koala.group.position);
    koalaFlyStartRotY = koala.group.rotation.y;
    koalaFlyEndRotY = computeChestTarget(koalaFlyEndPos);
    koalaFlyT = 0;
    koalaHugMode = "hugging";
  } else if (nextMode === "returning") {
    koalaFlyStartPos.copy(koala.group.position);
    koalaFlyStartRotY = koala.group.rotation.y;
    koalaFlyT = 0;
    koalaHugMode = "returning";
  } else {
    koalaHugMode = "none";
  }
  pulseHaptics(0.5, 80);
  if (koalaHugMode === "hugging") {
    setStatus("🐨❤️ Il Koala viene ad abbracciarti! (Re-click per rimandarlo al suo posto)", "#f9a8d4");
  } else {
    setStatus("🐨 Il Koala torna esattamente al suo posto!", "#7dd3fc");
  }
}

const koalaUserPos = new THREE.Vector3();
const koalaCamDir = new THREE.Vector3();
const koalaTargetPos = new THREE.Vector3();

function updateKoala(dt) {
  const safeDt = Math.min(dt, 0.033);
  const xrCam = renderer.xr.isPresenting ? renderer.xr.getCamera(camera) : camera;
  xrCam.getWorldPosition(koalaUserPos);

  const isGrabbed =
    (grabState && grabState.key === "koala") ||
    (handGrab && handGrab.key === "koala") ||
    (drag2D && drag2D.key === "koala");

  if (koalaHugMode === "hugging" && !isGrabbed) {
    if (koalaFlyT < 1) {
      koalaFlyT = Math.min(1, koalaFlyT + safeDt * 1.18); // ~0.85s smoothstep sincronizzato con le ossa!
      const s = koalaFlyT * koalaFlyT * (3 - 2 * koalaFlyT);
      koala.group.position.lerpVectors(koalaFlyStartPos, koalaFlyEndPos, s);
      koala.group.rotation.y = lerpAngle(koalaFlyStartRotY, koalaFlyEndRotY, s);
    } else {
      // Una volta arrivato, segue solo se ti sposti davvero (>8 cm), così i micro-movimenti testa non lo fanno tremare!
      const targetYaw = computeChestTarget(koalaTargetPos);
      if (koala.group.position.distanceTo(koalaTargetPos) > 0.08) {
        koala.group.position.lerp(koalaTargetPos, Math.min(1, safeDt * 2.4));
        koala.group.rotation.y = lerpAngle(koala.group.rotation.y, targetYaw, Math.min(1, safeDt * 2.4));
      }
    }
  } else if (koalaHugMode === "returning" && !isGrabbed) {
    const data = readSavedLayout();
    if (data.koala && data.koala.anchorRel && lastAnchorFrame) {
      const world = fromAnchorRel(data.koala.anchorRel, lastAnchorFrame);
      if (world) {
        koalaHomePos.set(world.pos[0], world.pos[1], world.pos[2]);
        koalaHomeRotY = world.rotY;
      }
    }
    koalaFlyT = Math.min(1, koalaFlyT + safeDt * 1.18);
    const s = koalaFlyT * koalaFlyT * (3 - 2 * koalaFlyT);
    koala.group.position.lerpVectors(koalaFlyStartPos, koalaHomePos, s);
    koala.group.rotation.y = lerpAngle(koalaFlyStartRotY, koalaHomeRotY, s);
    if (koalaFlyT >= 1) {
      koala.group.position.copy(koalaHomePos);
      koala.group.rotation.y = koalaHomeRotY;
      koalaHugMode = "none";
    }
  }

  const animState = koalaHugMode === "hugging" ? "hugged" : "idle";
  koala.update(safeDt, animState, koalaUserPos);
}

async function boot() {
  try {
    const respA = await fetch("./assets.json", { cache: "no-store" });
    if (respA.ok) {
      const cat = await respA.json();
      if (Array.isArray(cat)) ASSET_CATALOG = cat;
    }
  } catch (_) {}
  buildPhysicalBooks();
  buildCatalogPanel();

  // Sincronizza layout salvato dal server/Drive o da saved_layout.json statico
  try {
    let respL = await fetch("./api/layout", { cache: "no-store" });
    if (!respL.ok) respL = await fetch("./saved_layout.json", { cache: "no-store" });
    if (respL.ok) {
      const serverData = await respL.json();
      if (serverData && Object.keys(serverData).length > 0) {
        const localData = readSavedLayout();
        const merged = {
          ...serverData,
          ...localData,
          assets: { ...(serverData.assets || {}), ...(localData.assets || {}) },
          anchors: { ...(serverData.anchors || {}), ...(localData.anchors || {}) },
        };
        localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
        cachedLayoutData = merged;
      }
    }
  } catch (_) {}

  loadLayout();

  // Ripristina automaticamente gli oggetti 3D gia' posizionati in precedenza
  const saved = readSavedLayout();
  const preloadEl = document.getElementById("preload-status");
  if (saved.assets && Object.keys(saved.assets).length > 0) {
    const loadPromises = [];
    for (const [id, pose] of Object.entries(saved.assets)) {
      if (id === "gift_target" || pose?.isGiftTarget) {
        spawnOccluder("gift_target", pose, "gift");
        continue;
      }
      if (id.startsWith("emitter_") || pose?.isSnowEmitter) {
        spawnOccluder(id, pose, "emitter");
        continue;
      }
      if (id.startsWith("snowzone_") || pose?.isSnowZone) {
        spawnOccluder(id, pose, "snowzone");
        continue;
      }
      if (id.startsWith("occluder_") || pose?.isOccluder) {
        spawnOccluder(id, pose, "occluder");
        continue;
      }
      const def = ASSET_CATALOG.find((a) => a.id === id);
      if (def) loadPromises.push({ def, pose });
    }
    if (!saved.assets.orologio) setCatalogVisible(true);

    const total = loadPromises.length;
    if (total > 0) {
      let done = 0;
      let okCount = 0;
      const arWasEnabled = navigator.xr && !arBtn.disabled;
      if (arWasEnabled) {
        arBtn.disabled = true;
        arBtn.textContent = `⏳ Caricamento (0/${total})...`;
      }
      if (preloadEl) preloadEl.textContent = `⏳ Caricamento scena (0/${total})...`;

      const spawnWithTimeout = (def, pose, ms = 25000) => Promise.race([
        spawnAsset(def, pose),
        new Promise((res) => setTimeout(() => res(null), ms)),
      ]);

      const loadWithRetry = async (def, pose) => {
        let res = await spawnWithTimeout(def, pose);
        if (!res) res = await spawnWithTimeout(def, pose);
        done++;
        if (res) okCount++;
        if (preloadEl) preloadEl.textContent = `⏳ Caricamento scena (${done}/${total})...`;
        if (arWasEnabled) arBtn.textContent = `⏳ Caricamento (${done}/${total})...`;
      };

      const queue = [...loadPromises];
      const workers = Array.from({ length: Math.min(2, queue.length) }, async () => {
        while (queue.length > 0) {
          const item = queue.shift();
          if (item) await loadWithRetry(item.def, item.pose);
        }
      });
      await Promise.all(workers);
      if (preloadEl) {
        if (okCount === total) {
          preloadEl.textContent = `✅ Tutti caricati (${okCount}/${total})! Premi Entra in Passthrough AR.`;
          preloadEl.style.color = "#86efac";
        } else {
          preloadEl.textContent = `⚠ Caricati ${okCount}/${total} (controlla Wi-Fi o ricarica)`;
          preloadEl.style.color = "#fde047";
        }
      }
      if (arWasEnabled) {
        arBtn.disabled = false;
        arBtn.textContent = "Entra in Passthrough AR";
      }
    } else if (preloadEl) {
      preloadEl.textContent = "✅ Scena pronta! Premi Entra in Passthrough AR.";
      preloadEl.style.color = "#86efac";
    }
  } else {
    setCatalogVisible(true);
    if (preloadEl) {
      preloadEl.textContent = "✅ Scena pronta! Premi Entra in Passthrough AR.";
      preloadEl.style.color = "#86efac";
    }
  }
}
boot();

// ============================================================================
// 8. Loop di Rendering (Animazione Pagina Curva + Grab + WebXR Anchors)
// ============================================================================
const clock = new THREE.Clock();

function extractAnchorFrame(anchorPose) {
  const p = anchorPose.transform.position;
  const o = anchorPose.transform.orientation;
  _tmpQuatA.set(o.x, o.y, o.z, o.w);
  // Estrae lo Yaw orizzontale puro proiettando +Z sul piano XZ (zero gimbal lock / zero errori di segno!)
  _tmpFwd.set(0, 0, 1).applyQuaternion(_tmpQuatA);
  _tmpFwd.y = 0;
  const yaw = _tmpFwd.lengthSq() > 1e-6 ? Math.atan2(_tmpFwd.x, _tmpFwd.z) : 0;
  const quat = new THREE.Quaternion().setFromAxisAngle(UP_AXIS, yaw);
  return { pos: new THREE.Vector3(p.x, p.y, p.z), yaw, quat };
}

function anchorDriftedSignificantly(a, b) {
  if (!a || !b) return true;
  const dist = a.pos.distanceTo(b.pos);
  let dy = Math.abs(a.yaw - b.yaw) % (Math.PI * 2);
  if (dy > Math.PI) dy = Math.PI * 2 - dy;
  // Deadzone anti-tremolio: ignora micro-jitter SLAM (< 1.5 cm e < 0.8°) così gli oggetti lontani non vibrano!
  return dist > 0.015 || dy > 0.014;
}

function applyAllAnchorRelObjects(aFrame, onlyUnrestored = false) {
  const data = readSavedLayout();
  let activeCount = 0;
  let newlyRestored = false;

  const applyOne = (key, entryData) => {
    if (!entryData || !entryData.anchorRel) return;
    if (onlyUnrestored && restoredKeys.has(key)) return;
    // Non sovrascrivere mentre l'utente sta afferrando/spostando l'oggetto o mentre il koala è in abbraccio/rientro!
    if ((grabState && grabState.key === key) || (handGrab && handGrab.key === key)) return;
    if (key === "koala" && koalaHugMode !== "none") return;
    if (key.startsWith("asset:") && placedAssets.get(key.slice(6))?.wornOnWrist) return;
    const grp = getGroupByKey(key);
    if (!grp) return;
    const world = fromAnchorRel(entryData.anchorRel, aFrame);
    if (world) {
      grp.position.set(world.pos[0], world.pos[1], world.pos[2]);
      grp.rotation.y = world.rotY;
      if ((key === "reader" || key.startsWith("reader:")) && typeof entryData.rotX === "number") {
        grp.rotation.x = entryData.rotX;
      }
      if (key === "koala") {
        koalaHomePos.set(world.pos[0], world.pos[1], world.pos[2]);
        koalaHomeRotY = world.rotY;
      }
      activeCount++;
      if (!restoredKeys.has(key)) {
        restoredKeys.add(key);
        newlyRestored = true;
      }
    }
  };

  if (readerGroup.visible && openBookId) applyOne(getCurrentReaderKey(), data[getCurrentReaderKey()]);
  applyOne("koala", data.koala);
  applyOne("catalog", data.catalog);
  applyOne("skylight", data.skylight);
  for (const id of physicalBooks.keys()) applyOne(`book:${id}`, data[`book:${id}`]);
  if (data.assets) {
    for (const [id, pose] of Object.entries(data.assets)) applyOne(`asset:${id}`, pose);
  }
  if (newlyRestored && activeCount > 0) {
    setStatus(`🔒 Stanza ancorata! (${activeCount} ogg. bloccati)`, "#4ade80");
  }
}

let pendingFinishSaveAfterAnchor = false;
let anchorRestoreAttempts = 0;
let boundResetRefSpace = null;
let prevLeftYPressed = false;
let lastLeftYPressMs = 0;
let prevLeftXPressed = false;
let prevLeftStickPressed = false;
let prevRightAPressed = false;
let prevRightBPressed = false;
let calibP1 = null;
let activeCalibFrame = null;

// --- Scambio magico casuale degli oggetti 3D sul tasto A (e ripristino su B, controller destro) ---
const SHUFFLE_FIXED_IDS = new Set([
  "quadro_rosso",
  "quadro_albero",
  "quadro_marilyn",
  "quadro_lenticolare",
  "orologio",
  "orologio_polso",
  "ventaglio",
  "albero_koala",
]);

// Cornice Oro gira ma può finire SOLO sui posti fisici di Cornice Oro, Cane Uncinetto (peluche) e Diorama NY!
const SHUFFLE_RESTRICTED_IDS = new Set(["cornice_oro"]);
const SHUFFLE_ALLOWED_FOR_RESTRICTED = new Set(["cornice_oro", "cane_peluche", "diorama_ny"]);

let shuffleAnims = [];
const _shufPos = new THREE.Vector3();

function getEntryLocalMetrics(entry) {
  const activeRoot = entry.variantRoots?.[entry.variantIndex] || entry.variantRoots?.[0];
  if (activeRoot) {
    const prevPos = entry.group.position.clone();
    const prevRot = entry.group.rotation.clone();
    const prevScale = entry.group.scale.clone();
    entry.group.position.set(0, 0, 0);
    entry.group.rotation.set(0, 0, 0);
    entry.group.scale.setScalar(1);
    entry.group.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(activeRoot);
    entry.group.position.copy(prevPos);
    entry.group.rotation.copy(prevRot);
    entry.group.scale.copy(prevScale);
    entry.group.updateMatrixWorld(true);
    if (!box.isEmpty()) {
      const sz = box.getSize(new THREE.Vector3());
      return { height: Math.max(sz.y, 0.001), minY: box.min.y };
    }
  }
  if (entry.localBox) {
    const sz = entry.localBox.getSize(new THREE.Vector3());
    return { height: Math.max(sz.y, 0.001), minY: entry.localBox.min.y };
  }
  return { height: 1.0, minY: -0.5 };
}

function makeConstrainedDerangement(items) {
  const n = items.length;
  const result = new Array(n).fill(-1);
  if (n < 2) return [0];

  const allowed = items.map((src, i) => {
    const restricted = SHUFFLE_RESTRICTED_IDS.has(src.id);
    const list = [];
    for (let j = 0; j < n; j++) {
      if (j === i) continue;
      if (restricted && !SHUFFLE_ALLOWED_FOR_RESTRICTED.has(items[j].slotOwnerId)) continue;
      list.push(j);
    }
    return list;
  });

  // Se un oggetto vincolato non ha altri slot consentiti disponibili nella stanza, resta al suo posto
  const activeIndices = [];
  const usedSlots = new Set();
  for (let i = 0; i < n; i++) {
    if (allowed[i].length === 0) {
      result[i] = i;
      usedSlots.add(i);
    } else {
      activeIndices.push(i);
    }
  }
  activeIndices.sort((a, b) => allowed[a].length - allowed[b].length);

  function solve(step) {
    if (step >= activeIndices.length) return true;
    const i = activeIndices[step];
    const cands = allowed[i].slice();
    for (let k = cands.length - 1; k > 0; k--) {
      const r = Math.floor(Math.random() * (k + 1));
      [cands[k], cands[r]] = [cands[r], cands[k]];
    }
    for (const j of cands) {
      if (usedSlots.has(j)) continue;
      result[i] = j;
      usedSlots.add(j);
      if (solve(step + 1)) return true;
      usedSlots.delete(j);
      result[i] = -1;
    }
    return false;
  }

  if (solve(0)) return result;
  return Array.from({ length: n }, (_, i) => i);
}

function triggerMagicObjectShuffle() {
  if (shuffleAnims.length > 0 || grabState) return;
  const items = [];
  for (const [id, entry] of placedAssets.entries()) {
    const d = entry.def;
    if (!d || SHUFFLE_FIXED_IDS.has(id)) continue;
    if (d.isOccluder || d.isSnowZone || d.isSnowEmitter || d.isGiftTarget || d.wearableWrist || d.lenticular) continue;
    if (entry.wornOnWrist || !entry.group.visible) continue;
    if (!entry._shuffleSlotOwnerId) entry._shuffleSlotOwnerId = id;
    const metrics = getEntryLocalMetrics(entry);
    const curTotalScale = entry.baseScale * entry.scaleFactor;
    const worldHeight = metrics.height * curTotalScale;
    const baseY = entry.group.position.y + metrics.minY * curTotalScale;
    items.push({
      id,
      entry,
      slotOwnerId: entry._shuffleSlotOwnerId,
      metrics,
      slotX: entry.group.position.x,
      slotZ: entry.group.position.z,
      slotBaseY: baseY,
      slotHeight: worldHeight,
      slotRotY: entry.group.rotation.y,
    });
  }
  if (items.length < 2) {
    setStatus("Servono almeno 2 oggetti nella stanza per scambiarli!", "#fde047");
    return;
  }

  const perm = makeConstrainedDerangement(items);
  shuffleAnims = [];
  for (let i = 0; i < items.length; i++) {
    const src = items[i];
    if (!src.entry._shuffleHome) {
      src.entry._shuffleHome = {
        pos: src.entry.group.position.clone(),
        rotY: src.entry.group.rotation.y,
        scaleFactor: src.entry.scaleFactor,
        slotOwnerId: src.slotOwnerId,
      };
    }
    const dst = items[perm[i]];
    src.entry._shuffleSlotOwnerId = dst.slotOwnerId;
    if (perm[i] === i) continue;
    const targetTotalScale = dst.slotHeight / src.metrics.height;
    const targetScaleFactor = THREE.MathUtils.clamp(targetTotalScale / src.entry.baseScale, 0.15, 5.0);
    const clampedTotalScale = src.entry.baseScale * targetScaleFactor;
    const targetY = dst.slotBaseY - src.metrics.minY * clampedTotalScale;
    const targetPos = new THREE.Vector3(dst.slotX, targetY, dst.slotZ);

    pushArcMoveAnim(
      src.entry,
      targetPos,
      dst.slotRotY,
      targetScaleFactor,
      (i / Math.max(items.length - 1, 1)) * 0.20,
      1.75,
      i % 2 === 0 ? 1 : -1
    );
  }
  pulseHaptics(0.6, 80);
  setStatus(`✨ Scambio magico di ${items.length} oggetti in corso...`, "#c4b5fd");
}

function triggerRestoreShuffledObjects() {
  if (shuffleAnims.length > 0 || grabState) return;
  const toRestore = [];
  for (const entry of placedAssets.values()) {
    if (!entry._shuffleHome || entry.wornOnWrist) continue;
    toRestore.push(entry);
  }
  if (toRestore.length === 0) {
    setStatus("Tutti gli oggetti sono già al loro posto originale!", "#7dd3fc");
    return;
  }
  shuffleAnims = [];
  toRestore.forEach((entry, i) => {
    const h = entry._shuffleHome;
    entry._shuffleSlotOwnerId = h.slotOwnerId;
    pushArcMoveAnim(
      entry,
      h.pos,
      h.rotY,
      h.scaleFactor,
      (i / Math.max(toRestore.length - 1, 1)) * 0.18,
      1.65,
      i % 2 === 0 ? -1 : 1
    );
    delete entry._shuffleHome;
  });
  pulseHaptics(0.65, 90);
  setStatus("↺ Rimetto tutti gli oggetti al loro posto originale...", "#7dd3fc");
}

function updateShuffleAnims(dt) {
  if (shuffleAnims.length === 0) return;
  const safeDt = Math.min(dt, 0.05);
  let allDone = true;
  for (const a of shuffleAnims) {
    if (a.done) continue;
    a.elapsed += safeDt;
    if (a.elapsed < a.delay) {
      allDone = false;
      continue;
    }
    const rawT = Math.min(1, (a.elapsed - a.delay) / a.duration);
    const s = rawT < 0.5 ? 4 * rawT * rawT * rawT : 1 - Math.pow(-2 * rawT + 2, 3) / 2;
    const lift = Math.sin(s * Math.PI);

    _shufPos.lerpVectors(a.startPos, a.targetPos, s);
    _shufPos.y += lift * a.arcHeight;
    _shufPos.addScaledVector(a.sideVec, lift * a.sideAmp);

    a.entry.group.position.copy(_shufPos);
    a.entry.group.rotation.y = a.startRotY + a.dRotY * s;
    a.entry.scaleFactor = THREE.MathUtils.lerp(a.startScaleFactor, a.targetScaleFactor, s);
    a.entry.group.scale.setScalar(a.entry.baseScale * a.entry.scaleFactor);

    if (rawT >= 1) {
      a.entry.group.position.copy(a.targetPos);
      a.entry.group.rotation.y = a.startRotY + a.dRotY;
      a.entry.scaleFactor = a.targetScaleFactor;
      a.entry.group.scale.setScalar(a.entry.baseScale * a.targetScaleFactor);
      a.done = true;
    } else {
      allDone = false;
    }
  }
  if (allDone) {
    shuffleAnims = [];
    for (const e of placedAssets.values()) {
      if (e.def?.isSnowZone) e.snowCache = null;
    }
    pulseHaptics(0.45, 55);
    setStatus("✨ Oggetti scambiati e adattati alle altezze!", "#86efac");
  }
}

function applyCalibFrameToRoom(cFrame) {
  const data = readSavedLayout();
  let count = 0;
  const applyOne = (key, entryData) => {
    if (!entryData || !entryData.calibRel) return;
    if (key.startsWith("asset:") && placedAssets.get(key.slice(6))?.wornOnWrist) return;
    const grp = getGroupByKey(key);
    if (!grp) return;
    const world = fromAnchorRel(entryData.calibRel, cFrame);
    if (world) {
      grp.position.fromArray(world.pos);
      grp.rotation.y = world.rotY;
      if (key === "koala" && koalaHugMode === "none") {
        koalaHomePos.copy(grp.position);
        koalaHomeRotY = grp.rotation.y;
      }
      restoredKeys.add(key);
      count++;
    }
  };
  applyOne("koala", data.koala);
  applyOne("catalog", data.catalog);
  applyOne("skylight", data.skylight);
  if (data.assets) {
    for (const [id, pose] of Object.entries(data.assets)) applyOne(`asset:${id}`, pose);
  }
  return count;
}

function handleAnchors(frame) {
  const session = renderer.xr.getSession();
  const refSpace = renderer.xr.getReferenceSpace();
  if (!session || !refSpace) return;

  if (boundResetRefSpace !== refSpace && typeof refSpace.addEventListener === "function") {
    boundResetRefSpace = refSpace;
    refSpace.addEventListener("reset", () => {
      realignSavedRoom(false);
    });
  }

  // 1. Ripristino dell'UNICA Persistent Room Anchor con retry automatico (se il Quest 3 sta ancora riconoscendo la stanza)
  if (pendingAnchorRestore && !anchorBusy) {
    pendingAnchorRestore = false;
    const saved = readSavedLayout();
    const uuid = saved.roomAnchorUuid;
    if (uuid && typeof session.restorePersistentAnchor === "function") {
      anchorBusy = true;
      session.restorePersistentAnchor(uuid)
        .then((anchor) => {
          roomAnchor = anchor;
          anchorRestoreAttempts = 0;
          setStatus("✅ Ancora stanza trovata! Riposiziono...", "#86efac");
        })
        .catch(() => {
          roomAnchor = null;
          anchorRestoreAttempts++;
          if (anchorRestoreAttempts >= 2 && !roomRelApplied) {
            applyRoomRelativeLayout(true);
          }
          if (anchorRestoreAttempts < 3) {
            setStatus(`⏳ Cerco stanza (${anchorRestoreAttempts}/3)...`, "#fde047");
            setTimeout(() => {
              if (!roomAnchor && renderer.xr.isPresenting) pendingAnchorRestore = true;
            }, 1800);
          } else {
            setStatus("⚠ Ancora non trovata: usa 2× X sui 2 spigoli o 💾 Salva", "#fb923c");
          }
        })
        .finally(() => { anchorBusy = false; });
    } else if (!uuid) {
      setStatus("Posiziona gli oggetti e premi 💾 Salva Stanza", "#7dd3fc");
    } else {
      setStatus("⚠ Persistent Anchors non supportate qui", "#fb923c");
    }
  }

  // 2. Se abbiamo già roomAnchor attiva, leggi la posa SINCRONAMENTE sul frame attivo!
  if (roomAnchor) {
    let aPose = null;
    try { aPose = frame.getAnchorPose(roomAnchor, refSpace); } catch (_) {}
    if (aPose) {
      const curFrame = extractAnchorFrame(aPose);
      lastAnchorFrame = curFrame;
      if (pendingFinishSaveAfterAnchor || pendingSaveRoomInXR) {
        pendingFinishSaveAfterAnchor = false;
        pendingSaveRoomInXR = false;
        appliedAnchorFrame = { pos: curFrame.pos.clone(), yaw: curFrame.yaw, quat: curFrame.quat.clone() };
        const { count } = writeAllObjectsToLayout(lastAnchorFrame);
        restoredKeys.clear();
        restoredKeys.add("reader"); restoredKeys.add("koala"); restoredKeys.add("catalog"); restoredKeys.add("skylight");
        for (const id of physicalBooks.keys()) restoredKeys.add(`book:${id}`);
        for (const id of placedAssets.keys()) restoredKeys.add(`asset:${id}`);
        const hasUuid = Boolean(readSavedLayout().roomAnchorUuid);
        if (hasUuid) {
          flashSaveButton("✅ SALVATO!", "#16a34a", "#86efac", 3200);
          pulseHaptics(0.85, 160);
          setStatus(`✅ SALVATO! Ancora Quest 3 OK (${count} ogg)`, "#4ade80");
        } else {
          flashSaveButton("⚠ SALV. LOCALE", "#b45309", "#fcd34d", 3200);
          setStatus(`⚠ Salvato senza UUID persistente (${count})`, "#fde047");
        }
      } else if (!appliedAnchorFrame || anchorDriftedSignificantly(appliedAnchorFrame, curFrame)) {
        // Primo ancoraggio o vero riposizionamento stanza (> 1.5 cm / > 0.8°): aggiorna tutto
        appliedAnchorFrame = { pos: curFrame.pos.clone(), yaw: curFrame.yaw, quat: curFrame.quat.clone() };
        applyAllAnchorRelObjects(appliedAnchorFrame, false);
      } else {
        // Ancora stabile: NON ritoccare gli oggetti già posizionati (zero tremolio!), aggiorna solo eventuali .glb appena scaricati
        applyAllAnchorRelObjects(appliedAnchorFrame, true);
      }
    }
    return;
  }

  // 3. Creazione nuova Persistent Room Anchor (chiamata frame.createAnchor SINCRONA sul frame attivo!)
  if (pendingSaveRoomInXR && !anchorBusy) {
    pendingSaveRoomInXR = false;
    if (typeof frame.createAnchor !== "function") {
      const { count } = writeAllObjectsToLayout(null);
      flashSaveButton("⚠ NO ANCHOR API", "#b45309", "#fcd34d", 3200);
      setStatus(`⚠ Browser senza createAnchor (${count} salvati)`, "#fb923c");
      return;
    }
    anchorBusy = true;
    // Crea l'ancora radice vicina all'utente sul pavimento (y=0) con orientamento identità
    // (best practice Meta Quest WebXR per massima stabilità e persistenza)
    const xrCam = renderer.xr.getCamera(camera);
    xrCam.getWorldPosition(_tmpVecA);
    const xform = new XRRigidTransform(
      { x: _tmpVecA.x, y: 0, z: _tmpVecA.z, w: 1 },
      { x: 0, y: 0, z: 0, w: 1 }
    );

    // Avvia createAnchor sincronamente dentro il frame attivo!
    frame.createAnchor(xform, refSpace)
      .then(async (anchor) => {
        roomAnchor = anchor;
        if (typeof anchor.requestPersistentHandle === "function") {
          const uuid = await anchor.requestPersistentHandle();
          const d = readSavedLayout();
          const oldUuid = d.roomAnchorUuid;
          d.roomAnchorUuid = uuid;
          persistLayoutData(d);
          if (oldUuid && oldUuid !== uuid && typeof session.deletePersistentAnchor === "function") {
            try { await session.deletePersistentAnchor(oldUuid); } catch (_) {}
          }
        }
        // Al frame successivo (con XRFrame fresco!) salva tutti gli anchorRel e illumina di VERDE!
        pendingFinishSaveAfterAnchor = true;
      })
      .catch((err) => {
        if (activeCalibFrame) {
          const d = readSavedLayout();
          delete d.roomAnchorUuid;
          persistLayoutData(d);
          const { count } = writeAllObjectsToLayout(null);
          flashSaveButton("✅ SALVATO!", "#16a34a", "#86efac", 3200);
          pulseHaptics(0.85, 160);
          setStatus(`✅ SALVATO (2 Punti)! (${count} ogg)`, "#4ade80");
        } else {
          const { count } = writeAllObjectsToLayout(null);
          flashSaveButton("⚠ SALV. LOCALE", "#b45309", "#fcd34d", 3200);
          setStatus(`⚠ Err ancora: ${String(err?.message || err).slice(0, 22)} (${count})`, "#fb923c");
        }
      })
      .finally(() => { anchorBusy = false; });
  }
}

renderer.setAnimationLoop((time, frame) => {
  const dt = Math.min(clock.getDelta(), 0.05);

  // Spostamento attivo in 3D (con inclinazione pitch per il fotolibro aperto!)
  if (grabState) {
    grabState.controller.getWorldPosition(tempVec);
    grabState.group.position.copy(tempVec).add(grabState.offsetPos);
    const curYaw = getYaw(grabState.controller);
    grabState.group.rotation.y = grabState.startGroupYaw + (curYaw - grabState.startCtrlYaw);
    if (grabState.allowPitch) {
      const curPitch = getPitch(grabState.controller);
      grabState.group.rotation.x = THREE.MathUtils.clamp(
        grabState.startGroupPitch + (curPitch - grabState.startCtrlPitch),
        -1.48,
        0.35
      );
    }
  }

  if (renderer.xr.isPresenting && frame) {
    updateRoomPlanes(frame);
    handleAnchors(frame);
  }

  // Animazione curvatura pagina
  if (flipAnim) {
    const speed = 2.2;
    flipAnim.progress += flipAnim.dir * dt * speed;
    if (flipAnim.dir > 0 && flipAnim.progress >= 1) {
      currentSpread += 1;
      flipAnim = null;
      flipPivot.visible = false;
      refreshSpreadTextures();
    } else if (flipAnim.dir < 0 && flipAnim.progress <= 0) {
      currentSpread -= 1;
      flipAnim = null;
      flipPivot.visible = false;
      refreshSpreadTextures();
    } else {
      applyPageCurl(flipAnim.progress);
    }
  }

  // Hover highlight sui libri nella mensola in AR
  for (let i = 0; i < controllers.length; i++) {
    const c = controllers[i];
    const dot = pointerDots[i];
    if (!renderer.xr.isPresenting) { dot.visible = false; continue; }
    tempMatrix.identity().extractRotation(c.matrixWorld);
    raycaster.ray.origin.setFromMatrixPosition(c.matrixWorld);
    raycaster.ray.direction.set(0, 0, -1).applyMatrix4(tempMatrix);
    const activeTargets = interactables.filter((o) => o.visible && isGroupVisible(o));
    const hits = raycaster.intersectObjects(activeTargets, false);
    if (hits.length > 0) {
      dot.position.copy(hits[0].point);
      dot.visible = true;
    } else {
      dot.visible = false;
    }
  }

  if (renderer.xr.isPresenting && !grabState) {
    updateHandGestures(dt);
  }

  // Tasti sui controller:
  //   Sinistro X (2 spigoli): calibrazione fisica a 2 punti
  //   Sinistro Y (1 tap / doppio tap): riallinea ad ancora Quest o muri Room Setup
  //   Sinistro Stick: apri/chiudi menu
  //   Destro A: scambio magico casuale posizioni + adattamento altezze degli oggetti 3D
  //   Destro B: riporta tutti gli oggetti scambiati al loro posto originale
  if (renderer.xr.isPresenting) {
    const sess = renderer.xr.getSession();
    const refSpace = renderer.xr.getReferenceSpace();
    let yDown = false;
    let xDown = false;
    let stickDown = false;
    let rightADown = false;
    let rightBDown = false;
    let leftSrc = null;
    if (sess) {
      for (const src of sess.inputSources) {
        if (src.handedness === "left" && src.gamepad) {
          leftSrc = src;
          if (src.gamepad.buttons[5]?.pressed) yDown = true;
          if (src.gamepad.buttons[4]?.pressed) xDown = true;
          if (src.gamepad.buttons[3]?.pressed) stickDown = true;
        } else if (src.handedness === "right" && src.gamepad) {
          if (src.gamepad.buttons[4]?.pressed) rightADown = true;
          if (src.gamepad.buttons[5]?.pressed) rightBDown = true;
        }
      }
    }
    if (rightADown && !prevRightAPressed) {
      triggerMagicObjectShuffle();
    }
    prevRightAPressed = rightADown;
    if (rightBDown && !prevRightBPressed) {
      triggerRestoreShuffledObjects();
    }
    prevRightBPressed = rightBDown;
    if (stickDown && !prevLeftStickPressed) {
      const next = !catalogGroup.visible;
      setCatalogVisible(next);
      if (next) placeCatalogInFront();
      pulseHaptics(0.5, 60);
    }
    prevLeftStickPressed = stickDown;
    if (xDown && !prevLeftXPressed && leftSrc && frame && refSpace) {
      const space = leftSrc.targetRaySpace || leftSrc.gripSpace;
      const pose = space ? frame.getPose(space, refSpace) : null;
      if (pose) {
        const p = pose.transform.position;
        pulseHaptics(0.6, 80);
        if (!calibP1) {
          calibP1 = new THREE.Vector3(p.x, 0, p.z);
          setStatus("📍 Punto 1 OK! Tocca il 2° spigolo e premi X", "#7dd3fc");
        } else {
          const dx = p.x - calibP1.x;
          const dz = p.z - calibP1.z;
          if (Math.hypot(dx, dz) < 0.15) {
            setStatus("⚠ Troppo vicino al Punto 1! Tocca un altro spigolo e premi X", "#fde047");
          } else {
            const yaw = Math.atan2(dx, dz);
            const quat = new THREE.Quaternion().setFromAxisAngle(UP_AXIS, yaw);
            activeCalibFrame = { pos: new THREE.Vector3(calibP1.x, 0, calibP1.z), yaw, quat };
            calibP1 = null;
            const restored = applyCalibFrameToRoom(activeCalibFrame);
            if (restored > 0) {
              setStatus(`✅ Stanza allineata ai 2 punti (${restored} ogg.)!`, "#4ade80");
            } else {
              setStatus("✅ 2 Punti registrati! Ora premi 💾 Salva Stanza", "#4ade80");
            }
          }
        }
      }
    }
    prevLeftXPressed = xDown;

    if (yDown && !prevLeftYPressed) {
      const now = performance.now();
      const doubleTap = (now - lastLeftYPressMs) < 1500;
      lastLeftYPressMs = now;
      realignSavedRoom(doubleTap || !roomAnchor);
    }
    prevLeftYPressed = yDown;
  }

  updateKoala(dt);
  updateWatchFlyAnim(dt);
  updateHandAttachedWatch(dt);
  updateControllerVisibility();
  updateAssetSwaps(dt);
  updateChristmasPaintingFade(dt);
  updateCaneMusicDance(dt);
  updateShuffleAnims(dt);
  _snowZones.length = 0;
  _snowEmitters.length = 0;
  {
    const gt = performance.now() / 1000;
    for (const e of placedAssets.values()) {
      if (e.gaze) e.gaze.update(renderer, camera, gt);
      if (e.lenticular) e.lenticular.update(dt, camera);
      if (e.def?.isSnowZone) _snowZones.push(resolveSnowZone(e));
      if (e.def?.isSnowEmitter) _snowEmitters.push({ pos: e.group.position, rotY: e.group.rotation.y, dims: e.dims });
    }
  }
  skylight.update(dt, roomPlanes, false, isLocked("skylight"), _snowZones, _snowEmitters);
  nightTree.update(dt, skylight.isEnabled(), renderer.xr.isPresenting ? renderer.xr.getCamera(camera) : camera, placedAssets.get("albero_koala"), placedAssets.get("gift_target"));

  if (renderer.xr.isPresenting) {
    renderer.render(scene, camera);
  }
});

window.addEventListener("resize", () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// ============================================================================
// FretVision XR — Trainer Chitarra AR su Meta Quest 3 (Gretsch 23 Tasti)
// Tracking 6DoF via Controller sulla chitarra + Calibrazione 3 punti +
// Note che scendono sui tasti veri + Scale + Accordi + Wait Mode Audio
// ============================================================================

import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { XRControllerModelFactory } from "three/addons/webxr/XRControllerModelFactory.js";
import { XRHandModelFactory } from "three/addons/webxr/XRHandModelFactory.js";
import {
  NUM_FRETS,
  STRING_MIDI,
  STRING_COLORS,
  STRING_NAMES,
  NOTE_NAMES,
  SCALES,
  CHORDS,
  BUILTIN_SONGS,
  stringFretToMidi,
  parseAsciiTab,
  parseMidiArrayBuffer,
} from "./songs.js?v=1";
import { GuitarAudioEngine } from "./audio.js?v=1";

// ============================================================================
// Stato Globale Applicazione
// ============================================================================
const CAL_STORAGE_KEY = "fretvision_gretsch23_cal_v1";

const state = {
  // Modalità visiva: "song" (note che scendono), "scale", "chord"
  mode: "song",
  // Modalità tracking: "left" (ctrl SX sulla chitarra), "right" (ctrl DX), "fixed" (spazio fisso)
  anchorMode: "left",
  showGrid: true,
  showFingerNumbers: true,

  // Canzoni & playback
  songs: [...BUILTIN_SONGS],
  songIdx: 0,
  playing: true,
  beat: 0,
  speed: 0.75, // 0.5, 0.75, 1.0
  loop: true,
  waitMode: false,
  waitingForBeat: null,

  // Scale & Accordi
  scaleIdx: 0,
  scaleRoot: 9, // 9 = A (La)
  chordIdx: 0,

  // Calibrazione 3 punti
  calibrating: false,
  calStep: 0, // 0=Capotasto 6ª (Mi basso), 1=Capotasto 1ª (Mi alto), 2=12° Tasto centro
  calPointsLocal: [],
  calHeadLocal: null,
  isCalibrated: false,
  trackerVisible: false,
  trackerSourceType: "", // "input" | "tracked" | ""
  debugSourcesStr: "",
  hasAnchorMatrix: false,
  lastAnchorMatrix: new THREE.Matrix4(),

  // Geometria manico (valori default Gretsch 24.6" / 625mm, 23 tasti, capotasto 43mm)
  scaleLength: 0.625,
  nutWidth: 0.043,
  neckTaper: 0.24, // allargamento dal capotasto al 23° tasto
  flipStringY: false,

  // Trasformazione rigida (in spazio locale del controller ancora, oppure mondo in modalità fixed)
  neckPos: new THREE.Vector3(0, 0, 0),
  neckQuat: new THREE.Quaternion(),

  // Fine-tuning millimetrico in coordinate locali del manico
  fineOffset: { x: 0, y: 0, z: 0 },

  // Note già suonate dal synth / già superate
  lastPlayedBeat: -999,
  lastClickBeat: -999,
  hitFlashUntil: new Map(), // key "s_f" -> timestamp ms
  solvedNoteIndices: new Set(),
};

const audio = new GuitarAudioEngine();

// ============================================================================
// Setup Renderer, Scena, Camera & Luci
// ============================================================================
const container = document.getElementById("canvas-container");
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.xr.enabled = true;
renderer.outputColorSpace = THREE.SRGBColorSpace;
container.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(55, window.innerWidth / window.innerHeight, 0.02, 30);
camera.position.set(0.24, 0.36, 0.52);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.target.set(0.22, 0.0, 0.0);
controls.update();

scene.add(new THREE.AmbientLight(0xffffff, 0.9));
const dirLight = new THREE.DirectionalLight(0xffffff, 1.1);
dirLight.position.set(1.2, 2.2, 1.6);
scene.add(dirLight);

// ============================================================================
// Matematica Esatta Tastiera 23 Tasti (Legge della Scala Temperata)
// ============================================================================
function fretBarX(fret) {
  return state.scaleLength * (1 - Math.pow(2, -fret / 12));
}

function fretFingerX(fret) {
  if (fret <= 0) return -0.008; // appena prima del capotasto per corda a vuoto
  const xPrev = fretBarX(fret - 1);
  const xCurr = fretBarX(fret);
  return xPrev + (xCurr - xPrev) * 0.54; // punto reale dove si preme il dito
}

const TOTAL_NECK_LEN = () => fretBarX(NUM_FRETS) + 0.012;

function neckWidthAt(x) {
  const maxL = fretBarX(NUM_FRETS);
  const t = Math.max(0, Math.min(1, x / maxL));
  return state.nutWidth * (1 + state.neckTaper * t);
}

// s = 0 (6ª corda Mi basso, in alto = +Y) ... s = 5 (1ª corda Mi cantino, in basso = -Y)
function stringYAt(x, s) {
  const halfSpan = neckWidthAt(x) * 0.42;
  const norm = 1 - (2 * s) / 5; // +1 per 6ª corda, -1 per 1ª corda
  return (state.flipStringY ? -1 : 1) * halfSpan * norm;
}

// ============================================================================
// Gruppo Principale del Manico AR (`guitarAnchorGroup` -> `fretboardGroup`)
// ============================================================================
const guitarAnchorGroup = new THREE.Group();
scene.add(guitarAnchorGroup);

const fretboardGroup = new THREE.Group();
guitarAnchorGroup.add(fretboardGroup);

// Modello 3D dimostrativo stile Gretsch (visibile SOLO in anteprima Desktop fuori da AR!)
const desktopGretschGroup = new THREE.Group();
fretboardGroup.add(desktopGretschGroup);

function buildDesktopGretschModel() {
  while (desktopGretschGroup.children.length > 0) {
    const ch = desktopGretschGroup.children.pop();
    if (ch.geometry) ch.geometry.dispose();
  }
  const len = TOTAL_NECK_LEN();
  const w0 = state.nutWidth;
  const w1 = neckWidthAt(len);

  // Tastiera in palissandro scuro con forma trapezoidale reale
  const shape = new THREE.Shape();
  shape.moveTo(0, w0 / 2);
  shape.lineTo(len, w1 / 2);
  shape.lineTo(len, -w1 / 2);
  shape.lineTo(0, -w0 / 2);
  shape.closePath();

  const boardGeo = new THREE.ExtrudeGeometry(shape, { depth: 0.012, bevelEnabled: false });
  boardGeo.translate(0, 0, -0.014);
  const boardMat = new THREE.MeshStandardMaterial({ color: 0x261812, roughness: 0.72, metalness: 0.05 });
  desktopGretschGroup.add(new THREE.Mesh(boardGeo, boardMat));

  // Binding crema stile Gretsch
  const edgePts = [
    new THREE.Vector3(0, w0 / 2, -0.002),
    new THREE.Vector3(len, w1 / 2, -0.002),
    new THREE.Vector3(len, -w1 / 2, -0.002),
    new THREE.Vector3(0, -w0 / 2, -0.002),
    new THREE.Vector3(0, w0 / 2, -0.002),
  ];
  const bindGeo = new THREE.BufferGeometry().setFromPoints(edgePts);
  desktopGretschGroup.add(new THREE.Line(bindGeo, new THREE.LineBasicMaterial({ color: 0xf5e6c8 })));

  // Paletta stilizzata Gretsch
  const headGeo = new THREE.BoxGeometry(0.145, 0.072, 0.014);
  const headMesh = new THREE.Mesh(headGeo, new THREE.MeshStandardMaterial({ color: 0x0f2d24, roughness: 0.35, metalness: 0.25 }));
  headMesh.position.set(-0.078, 0, -0.012);
  desktopGretschGroup.add(headMesh);

  // Corpo hollowbody verde smeraldo Gretsch accennato
  const bodyGeo = new THREE.CylinderGeometry(0.165, 0.165, 0.045, 36);
  bodyGeo.rotateX(Math.PI / 2);
  bodyGeo.scale(1.18, 0.85, 1);
  const bodyMesh = new THREE.Mesh(bodyGeo, new THREE.MeshStandardMaterial({ color: 0x0d3b2e, roughness: 0.28, metalness: 0.3 }));
  bodyMesh.position.set(len + 0.12, -0.015, -0.032);
  desktopGretschGroup.add(bodyMesh);

  // Pickup dorati Filter'Tron
  const puMat = new THREE.MeshStandardMaterial({ color: 0xd4af37, roughness: 0.25, metalness: 0.85 });
  for (const px of [len + 0.032, len + 0.135]) {
    const pu = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.072, 0.012), puMat);
    pu.position.set(px, 0, -0.008);
    desktopGretschGroup.add(pu);
  }

  // Segnatasti "Thumbnail" perlati Gretsch
  const inlayMat = new THREE.MeshStandardMaterial({ color: 0xe8e2d0, roughness: 0.3, metalness: 0.1 });
  for (const f of [3, 5, 7, 9, 12, 15, 17, 19, 21]) {
    const ix = fretFingerX(f);
    const iy = (state.flipStringY ? -1 : 1) * neckWidthAt(ix) * 0.34;
    const dot = new THREE.Mesh(new THREE.BoxGeometry(0.011, 0.0055, 0.001), inlayMat);
    dot.position.set(ix, iy, -0.0015);
    desktopGretschGroup.add(dot);
  }
}

// ============================================================================
// Griglia AR Trasparente dei 23 Tasti & 6 Corde (sovrapposta alla Gretsch reale)
// ============================================================================
const gridGroup = new THREE.Group();
fretboardGroup.add(gridGroup);

const labelTexCache = new Map();
function getBadgeTexture(text, bgColor, textColor = "#ffffff", borderColor = "#ffffff") {
  const key = `${text}|${bgColor}|${textColor}|${borderColor}`;
  if (labelTexCache.has(key)) return labelTexCache.get(key);
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext("2d");
  ctx.clearRect(0, 0, 128, 128);
  ctx.beginPath();
  ctx.arc(64, 64, 54, 0, Math.PI * 2);
  ctx.fillStyle = bgColor;
  ctx.fill();
  ctx.lineWidth = 8;
  ctx.strokeStyle = borderColor;
  ctx.stroke();

  ctx.fillStyle = textColor;
  ctx.font = text.length > 2 ? "bold 40px system-ui, sans-serif" : "bold 56px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, 64, 67);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  labelTexCache.set(key, tex);
  return tex;
}

function getSmallLabelTexture(text, color = "#e2e8f0") {
  const key = `lbl|${text}|${color}`;
  if (labelTexCache.has(key)) return labelTexCache.get(key);
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 64;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "rgba(15,23,42,0.72)";
  ctx.beginPath();
  ctx.roundRect(10, 8, 108, 48, 14);
  ctx.fill();
  ctx.fillStyle = color;
  ctx.font = "bold 34px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, 64, 34);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  labelTexCache.set(key, tex);
  return tex;
}

function rebuildFretboardGrid() {
  while (gridGroup.children.length > 0) {
    const ch = gridGroup.children.pop();
    if (ch.geometry) ch.geometry.dispose();
  }

  const maxX = fretBarX(NUM_FRETS);

  // 24 barrette (0 = Capotasto evidenziato in oro, 1..23 = tasti Gretsch)
  for (let f = 0; f <= NUM_FRETS; f++) {
    const x = fretBarX(f);
    const hw = neckWidthAt(x) * 0.5;
    const isNut = f === 0;
    const isOctave = f === 12;
    const thickness = isNut ? 0.0032 : isOctave ? 0.0022 : 0.0011;
    const color = isNut ? 0xfacc15 : isOctave ? 0x38bdf8 : 0x94a3b8;
    const opacity = isNut ? 0.92 : isOctave ? 0.78 : 0.42;

    const bar = new THREE.Mesh(
      new THREE.BoxGeometry(thickness, hw * 2, 0.0008),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false })
    );
    bar.position.set(x, 0, 0.0012);
    gridGroup.add(bar);

    // Numeri tasti guida sopra il bordo superiore del manico
    if ([3, 5, 7, 9, 12, 15, 17, 19, 21, 23].includes(f)) {
      const fx = fretFingerX(f);
      const topY = (state.flipStringY ? -1 : 1) * (neckWidthAt(fx) * 0.5 + 0.013);
      const sp = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: getSmallLabelTexture(String(f), f === 12 ? "#38bdf8" : "#cbd5e1"),
          transparent: true,
          depthTest: false,
        })
      );
      sp.scale.set(0.021, 0.0105, 1);
      sp.position.set(fx, topY, 0.003);
      gridGroup.add(sp);
    }
  }

  // 6 corde colorate traslucide + nomi corde al capotasto
  for (let s = 0; s < 6; s++) {
    const y0 = stringYAt(0, s);
    const y1 = stringYAt(maxX, s);
    const pts = [new THREE.Vector3(0, y0, 0.0018), new THREE.Vector3(maxX, y1, 0.0018)];
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    const mat = new THREE.LineBasicMaterial({
      color: STRING_COLORS[s],
      transparent: true,
      opacity: 0.55,
    });
    gridGroup.add(new THREE.Line(geo, mat));

    // Etichetta corda (E A D G B e) prima del capotasto
    const lbl = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: getBadgeTexture(STRING_NAMES[s], STRING_COLORS[s], "#ffffff", "#0f172a"),
        transparent: true,
        depthTest: false,
      })
    );
    lbl.scale.set(0.009, 0.009, 1);
    lbl.position.set(-0.016, y0, 0.004);
    gridGroup.add(lbl);
  }

  buildDesktopGretschModel();
}

// ============================================================================
// Pool Note Che Scendono (Zero allocazioni nel loop 90Hz!)
// ============================================================================
const fallingGroup = new THREE.Group();
fretboardGroup.add(fallingGroup);

const NOTE_POOL_SIZE = 44;
const LOOKAHEAD_BEATS = 3.6;
const DROP_HEIGHT_M = 0.21; // altezza in metri da cui scendono le note verso i tasti

const discGeo = new THREE.CylinderGeometry(0.0072, 0.0072, 0.0034, 20);
discGeo.rotateX(Math.PI / 2);
const ringGeo = new THREE.RingGeometry(0.0052, 0.0088, 24);
const openBarGeo = new THREE.BoxGeometry(0.006, 0.011, 0.0034);
const tailGeo = new THREE.BoxGeometry(0.0045, 0.0045, 1.0);
const stemGeo = new THREE.CylinderGeometry(0.00055, 0.00055, 1.0, 6);
stemGeo.rotateX(Math.PI / 2);

const notePool = [];
for (let i = 0; i < NOTE_POOL_SIZE; i++) {
  const root = new THREE.Group();
  root.visible = false;

  const headMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.96 });
  const headMesh = new THREE.Mesh(discGeo, headMat);
  root.add(headMesh);

  const openMesh = new THREE.Mesh(openBarGeo, headMat);
  openMesh.visible = false;
  root.add(openMesh);

  const badgeSprite = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthTest: false }));
  badgeSprite.scale.set(0.0135, 0.0135, 1);
  badgeSprite.position.z = 0.003;
  root.add(badgeSprite);

  const tailMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.45 });
  const tailMesh = new THREE.Mesh(tailGeo, tailMat);
  tailMesh.visible = false;
  root.add(tailMesh);

  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
  });
  const targetRing = new THREE.Mesh(ringGeo, ringMat);
  fallingGroup.add(targetRing);
  targetRing.visible = false;

  const stemMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.25,
    depthWrite: false,
  });
  const stemMesh = new THREE.Mesh(stemGeo, stemMat);
  fallingGroup.add(stemMesh);
  stemMesh.visible = false;

  fallingGroup.add(root);
  notePool.push({
    root,
    headMesh,
    openMesh,
    headMat,
    badgeSprite,
    tailMesh,
    tailMat,
    targetRing,
    ringMat,
    stemMesh,
    stemMat,
  });
}

// Banner accordo corrente galleggiante sopra il manico
const chordBannerSprite = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthTest: false }));
chordBannerSprite.scale.set(0.09, 0.045, 1);
chordBannerSprite.position.set(0.14, 0.065, 0.045);
chordBannerSprite.visible = false;
fretboardGroup.add(chordBannerSprite);

// ============================================================================
// Gruppo Overlay Scale & Accordi Statici (su tutti i 23 tasti!)
// ============================================================================
const staticOverlayGroup = new THREE.Group();
fretboardGroup.add(staticOverlayGroup);

function rebuildStaticOverlay() {
  while (staticOverlayGroup.children.length > 0) {
    staticOverlayGroup.remove(staticOverlayGroup.children[0]);
  }
  if (state.mode === "song") {
    staticOverlayGroup.visible = false;
    return;
  }
  staticOverlayGroup.visible = true;

  if (state.mode === "scale") {
    const scale = SCALES[state.scaleIdx];
    const intervalSet = new Set(scale.intervals);
    for (let s = 0; s < 6; s++) {
      for (let f = 0; f <= NUM_FRETS; f++) {
        const midi = stringFretToMidi(s, f);
        const rel = ((midi - state.scaleRoot) % 12 + 12) % 12;
        if (!intervalSet.has(rel)) continue;
        const isRoot = rel === 0;
        const x = fretFingerX(f);
        const y = stringYAt(Math.max(0, x), s);
        const noteName = NOTE_NAMES[midi % 12];
        const bg = isRoot ? "#f59e0b" : STRING_COLORS[s];
        const border = isRoot ? "#fef08a" : "#0f172a";

        const sp = new THREE.Sprite(
          new THREE.SpriteMaterial({
            map: getBadgeTexture(noteName, bg, isRoot ? "#111827" : "#ffffff", border),
            transparent: true,
            depthTest: false,
          })
        );
        const sz = isRoot ? 0.0135 : 0.0102;
        sp.scale.set(sz, sz, 1);
        sp.position.set(x, y, isRoot ? 0.0085 : 0.006);
        staticOverlayGroup.add(sp);
      }
    }
  } else if (state.mode === "chord") {
    const ch = CHORDS[state.chordIdx];
    for (let s = 0; s < 6; s++) {
      const f = ch.frets[s];
      const finger = ch.fingers[s];
      if (f < 0) {
        // X rossa al capotasto
        const sp = new THREE.Sprite(
          new THREE.SpriteMaterial({
            map: getBadgeTexture("X", "#991b1b", "#fecaca", "#ef4444"),
            transparent: true,
            depthTest: false,
          })
        );
        sp.scale.set(0.011, 0.011, 1);
        sp.position.set(-0.008, stringYAt(0, s), 0.008);
        staticOverlayGroup.add(sp);
      } else if (f === 0) {
        // O verde corda a vuoto
        const sp = new THREE.Sprite(
          new THREE.SpriteMaterial({
            map: getBadgeTexture("O", "#15803d", "#dcfce7", "#4ade80"),
            transparent: true,
            depthTest: false,
          })
        );
        sp.scale.set(0.012, 0.012, 1);
        sp.position.set(-0.008, stringYAt(0, s), 0.008);
        staticOverlayGroup.add(sp);
      } else {
        const x = fretFingerX(f);
        const y = stringYAt(x, s);
        const sp = new THREE.Sprite(
          new THREE.SpriteMaterial({
            map: getBadgeTexture(finger > 0 ? String(finger) : String(f), STRING_COLORS[s], "#ffffff", "#fef08a"),
            transparent: true,
            depthTest: false,
          })
        );
        sp.scale.set(0.016, 0.016, 1);
        sp.position.set(x, y, 0.0095);
        staticOverlayGroup.add(sp);
      }
    }
  }
}

// ============================================================================
// Controller XR, Hand Tracking & Punta di Calibrazione Ciano
// ============================================================================
const controllerModelFactory = new XRControllerModelFactory();
const handModelFactory = new XRHandModelFactory();

const controllers = [];
const controllerGrips = [];
const hands = [];
const inputMeta = new Map(); // controller -> { handedness, inputSource }

// Pallini dei punti già toccati durante la calibrazione
const calMarkerGroup = new THREE.Group();
scene.add(calMarkerGroup);
const calMarkers = [0, 1, 2].map((idx) => {
  const m = new THREE.Mesh(
    new THREE.SphereGeometry(0.006, 16, 16),
    new THREE.MeshBasicMaterial({ color: idx === 2 ? 0x38bdf8 : 0xfacc15 })
  );
  m.visible = false;
  calMarkerGroup.add(m);
  return m;
});

function createRayLine() {
  const geo = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, 0, -2.0),
  ]);
  return new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.75 }));
}

// Punta luminosa ciano per toccare con precisione millimetrica capotasto e 12° tasto!
function createStylusTip() {
  const grp = new THREE.Group();
  const sphere = new THREE.Mesh(
    new THREE.SphereGeometry(0.0042, 16, 16),
    new THREE.MeshBasicMaterial({ color: 0x22d3ee })
  );
  const halo = new THREE.Mesh(
    new THREE.RingGeometry(0.0065, 0.009, 24),
    new THREE.MeshBasicMaterial({ color: 0xfacc15, side: THREE.DoubleSide })
  );
  grp.add(sphere, halo);
  // Posizionata appena davanti alla punta frontale del controller Touch Plus
  grp.position.set(0, -0.008, -0.055);
  grp.visible = false;
  return grp;
}

for (let i = 0; i < 4; i++) {
  const ctrl = renderer.xr.getController(i);
  const ray = createRayLine();
  const stylus = createStylusTip();
  ctrl.add(ray);
  ctrl.add(stylus);
  ctrl.userData = { ray, stylus, index: i, handedness: null, isHand: false, connected: false };

  ctrl.addEventListener("connected", (ev) => {
    const src = ev.data;
    ctrl.userData.handedness = src.handedness || null;
    ctrl.userData.isHand = Boolean(src.hand);
    ctrl.userData.connected = true;
    inputMeta.set(ctrl, { handedness: src.handedness, inputSource: src });
    refreshPanelTexture();
  });
  ctrl.addEventListener("disconnected", () => {
    ctrl.userData.handedness = null;
    ctrl.userData.isHand = false;
    ctrl.userData.connected = false;
    inputMeta.delete(ctrl);
    refreshPanelTexture();
  });
  ctrl.addEventListener("selectstart", () => onPointerSelect(ctrl));
  scene.add(ctrl);
  controllers.push(ctrl);

  const grip = renderer.xr.getControllerGrip(i);
  const ctrlModel = controllerModelFactory.createControllerModel(grip);
  ctrlModel.visible = false; // In Passthrough vedi già il controller reale, niente mesh doppia!
  grip.add(ctrlModel);
  scene.add(grip);
  controllerGrips.push(grip);

  const hand = renderer.xr.getHand(i);
  const handModel = handModelFactory.createHandModel(hand, "mesh");
  handModel.visible = false; // In Passthrough vedi già le tue mani reali sulla chitarra!
  hand.add(handModel);
  scene.add(hand);
  hands.push(hand);
}

// Lettura diretta da WebXR XRFrame: supporta SIA session.inputSources SIA session.trackedSources!
// Su Meta Quest 3, quando lasci un controller fermo/fissato sulla chitarra, il visore lo sposta
// in session.trackedSources (che Three.js ignora), ma la sua posa 6DoF continua a essere tracciata!
function readNativeAnchorPose(frame) {
  if (state.anchorMode === "fixed" || !frame) return null;
  const session = renderer.xr.getSession();
  const refSpace = renderer.xr.getReferenceSpace();
  if (!session || !refSpace) return null;

  const diag = [];
  let found = null;

  const scanList = (list, tag) => {
    if (!list) return;
    for (const src of list) {
      if (!src) continue;
      const h = src.handedness === "left" ? "SX" : src.handedness === "right" ? "DX" : "?";
      const kind = src.hand ? "Mano" : "Ctrl";
      diag.push(`${kind}${h}:${tag}`);
      if (!found && !src.hand && src.handedness === state.anchorMode) {
        const space = src.gripSpace || src.targetRaySpace;
        if (space) {
          const pose = frame.getPose(space, refSpace);
          if (pose) {
            found = { pose, tag };
          }
        }
      }
    }
  };

  scanList(session.inputSources, "in");
  scanList(session.trackedSources, "trk");
  state.debugSourcesStr = diag.length > 0 ? diag.join(" ") : "nessuna";
  return found;
}

function isCalibrationPointer(ctrl) {
  if (state.anchorMode === "fixed") return true;
  // Il controller usato per calibrare è quello NON fissato alla chitarra!
  if (ctrl.userData.handedness && ctrl.userData.handedness === state.anchorMode && !ctrl.userData.isHand) {
    return false;
  }
  return true;
}

// ============================================================================
// Calibrazione 3 Punti & Salvataggio su localStorage
// ============================================================================
const tmpPos = new THREE.Vector3();
const tmpMatInv = new THREE.Matrix4();
const tmpHeadPos = new THREE.Vector3();

function startCalibration() {
  state.calibrating = true;
  state.calStep = 0;
  state.calPointsLocal = [];
  state.calHeadLocal = null;
  for (const m of calMarkers) m.visible = false;
  audio.playClick(true);
  refreshPanelTexture();
  updateHtmlStatus();
}

function cancelCalibration() {
  state.calibrating = false;
  state.calStep = 0;
  for (const m of calMarkers) m.visible = false;
  refreshPanelTexture();
  updateHtmlStatus();
}

function recordCalibrationPoint(worldPoint) {
  let localPt = worldPoint.clone();

  if (state.anchorMode !== "fixed") {
    if (!state.hasAnchorMatrix) {
      audio.playClick(false);
      return;
    }
    tmpMatInv.copy(state.lastAnchorMatrix).invert();
    localPt.applyMatrix4(tmpMatInv);
  }

  state.calPointsLocal.push(localPt);
  calMarkers[state.calStep].position.copy(worldPoint);
  calMarkers[state.calStep].visible = true;
  audio.playClick(state.calStep === 2);

  if (state.calStep < 2) {
    state.calStep++;
    refreshPanelTexture();
    updateHtmlStatus();
    return;
  }

  // Passo 3 completato -> calcola geometria esatta del manico!
  // Calcola la direzione "davanti al chitarrista" (verso la stanza + leggermente in alto),
  // perché il lato corde di una chitarra guarda SEMPRE in avanti/alto rispetto al corpo del musicista!
  const camFwd = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
  camFwd.y = 0;
  if (camFwd.lengthSq() < 0.0001) camFwd.set(0, 0, -1);
  camFwd.normalize();
  const desiredFrontWorld = camFwd.multiplyScalar(0.85).add(new THREE.Vector3(0, 0.52, 0)).normalize();

  // Trasforma la direzione (vettore, non punto!) nello spazio locale dell'ancora
  let desiredFrontLocal = desiredFrontWorld.clone();
  if (state.anchorMode !== "fixed" && state.hasAnchorMatrix) {
    tmpMatInv.copy(state.lastAnchorMatrix).invert();
    desiredFrontLocal.transformDirection(tmpMatInv).normalize();
  }

  applyCalibrationFromThreePoints(
    state.calPointsLocal[0],
    state.calPointsLocal[1],
    state.calPointsLocal[2],
    desiredFrontLocal
  );

  state.calibrating = false;
  state.calStep = 0;
  state.isCalibrated = true;
  for (const m of calMarkers) m.visible = false;
  saveCalibration();
  audio.playSuccessChime();
  refreshPanelTexture();
  updateHtmlStatus();
}

function applyCalibrationFromThreePoints(pNutHigh, pNutLow, pFret12, desiredFrontDir) {
  const nutCenter = pNutHigh.clone().add(pNutLow).multiplyScalar(0.5);
  const rawWidth = pNutHigh.distanceTo(pNutLow);
  const dist12 = nutCenter.distanceTo(pFret12);

  // Protezione da tocchi accidentali troppo vicini/lontani
  state.nutWidth = THREE.MathUtils.clamp(rawWidth, 0.036, 0.060);
  state.scaleLength = THREE.MathUtils.clamp(dist12 * 2.0, 0.56, 0.72);

  // xAxis = dal capotasto verso il 12° tasto/ponte
  const xAxis = pFret12.clone().sub(nutCenter).normalize();
  // rawY = dalla 1ª corda (basso) alla 6ª corda (alto)
  const rawY = pNutHigh.clone().sub(pNutLow).normalize();
  // Ortogonalizza yAxis rispetto a xAxis
  const yAxis = rawY.clone().addScaledVector(xAxis, -rawY.dot(xAxis)).normalize();
  // zAxis = normale uscente dalla tastiera
  const zAxis = new THREE.Vector3().crossVectors(xAxis, yAxis).normalize();

  // Garantisce che +Z punti SEMPRE dal lato CORDE (davanti la chitarra verso la stanza/alto),
  // mai da dietro il manico! Funziona sia per destrorsi che per mancini.
  if (zAxis.dot(desiredFrontDir) < 0) {
    yAxis.negate();
    zAxis.crossVectors(xAxis, yAxis).normalize();
    state.flipStringY = true;
  } else {
    state.flipStringY = false;
  }

  const rotMat = new THREE.Matrix4().makeBasis(xAxis, yAxis, zAxis);
  state.neckPos.copy(nutCenter);
  state.neckQuat.setFromRotationMatrix(rotMat);
  state.fineOffset = { x: 0, y: 0, z: 0 };

  applyNeckTransformToGroup();
  rebuildFretboardGrid();
  rebuildStaticOverlay();
}

// Capovolge al volo di 180° attorno all'asse del manico (se mai le note venissero da dietro)
function flipFretboardSide() {
  const qFlip = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI);
  state.neckQuat.multiply(qFlip);
  state.flipStringY = !state.flipStringY;
  state.fineOffset.y *= -1;
  state.fineOffset.z *= -1;
  applyNeckTransformToGroup();
  rebuildFretboardGrid();
  rebuildStaticOverlay();
  saveCalibration();
}

function applyNeckTransformToGroup() {
  fretboardGroup.position.copy(state.neckPos);
  fretboardGroup.quaternion.copy(state.neckQuat);
  // Applica fine-tuning millimetrico lungo gli assi locali del manico
  const off = new THREE.Vector3(state.fineOffset.x, state.fineOffset.y, state.fineOffset.z);
  off.applyQuaternion(state.neckQuat);
  fretboardGroup.position.add(off);
}

function saveCalibration() {
  try {
    const payload = {
      calVersion: 2,
      anchorMode: state.anchorMode,
      scaleLength: state.scaleLength,
      nutWidth: state.nutWidth,
      flipStringY: state.flipStringY,
      neckPos: state.neckPos.toArray(),
      neckQuat: state.neckQuat.toArray(),
      fineOffset: state.fineOffset,
    };
    localStorage.setItem(CAL_STORAGE_KEY, JSON.stringify(payload));
  } catch (_) {}
}

function loadCalibration() {
  try {
    const raw = localStorage.getItem(CAL_STORAGE_KEY);
    if (!raw) return false;
    const d = JSON.parse(raw);
    if (!d || !Array.isArray(d.neckPos) || !Array.isArray(d.neckQuat)) return false;
    state.anchorMode = d.anchorMode || "left";
    state.scaleLength = d.scaleLength || 0.625;
    state.nutWidth = d.nutWidth || 0.043;
    state.flipStringY = Boolean(d.flipStringY);
    state.neckPos.fromArray(d.neckPos);
    state.neckQuat.fromArray(d.neckQuat);
    state.fineOffset = d.fineOffset || { x: 0, y: 0, z: 0 };
    state.isCalibrated = true;
    // Migrazione automatica v1 -> v2: ribalta subito la vecchia calibrazione sul lato DAVANTI!
    if ((d.calVersion || 1) < 2) {
      const qFlip = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI);
      state.neckQuat.multiply(qFlip);
      state.flipStringY = !state.flipStringY;
      saveCalibration();
    }
    applyNeckTransformToGroup();
    return true;
  } catch (_) {
    return false;
  }
}

// ============================================================================
// Pannello 3D Interattivo in Passthrough (Controller Ray + Hand Pinch!)
// ============================================================================
const PANEL_W = 0.56;
const PANEL_H = 0.36;
const panelCanvas = document.createElement("canvas");
panelCanvas.width = 1120;
panelCanvas.height = 720;
const panelCtx = panelCanvas.getContext("2d");

const panelTex = new THREE.CanvasTexture(panelCanvas);
panelTex.colorSpace = THREE.SRGBColorSpace;
panelTex.anisotropy = 8;

const panelMesh = new THREE.Mesh(
  new THREE.PlaneGeometry(PANEL_W, PANEL_H),
  new THREE.MeshBasicMaterial({ map: panelTex, transparent: true, side: THREE.DoubleSide })
);
panelMesh.position.set(0.0, 1.32, -0.68);
panelMesh.visible = false; // visibile in AR
scene.add(panelMesh);

// Reticolo puntatore sul pannello 3D
const panelCursor = new THREE.Mesh(
  new THREE.CircleGeometry(0.007, 16),
  new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
);
panelCursor.position.z = 0.003;
panelCursor.visible = false;
panelMesh.add(panelCursor);

let panelButtons = [];

function placePanelInFrontOfUser() {
  const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
  dir.y = 0;
  if (dir.lengthSq() < 0.001) dir.set(0, 0, -1);
  dir.normalize();
  const camPos = new THREE.Vector3();
  camera.getWorldPosition(camPos);
  panelMesh.position.copy(camPos).addScaledVector(dir, 0.72);
  panelMesh.position.y = Math.max(0.85, camPos.y + 0.06);
  panelMesh.lookAt(camPos.x, panelMesh.position.y - 0.05, camPos.z);
}

function drawRoundBtn(ctx, id, x, y, w, h, label, active = false, color = "#1e293b", activeColor = "#0284c7") {
  panelButtons.push({ id, x, y, w, h });
  ctx.fillStyle = active ? activeColor : color;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 14);
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = active ? "#7dd3fc" : "rgba(255,255,255,0.18)";
  ctx.stroke();

  ctx.fillStyle = "#f8fafc";
  ctx.font = "bold 24px system-ui, -apple-system, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(label, x + w / 2, y + h / 2 + 1);
}

function refreshPanelTexture() {
  const ctx = panelCtx;
  const W = panelCanvas.width;
  const H = panelCanvas.height;
  panelButtons = [];

  ctx.clearRect(0, 0, W, H);
  // Sfondo vetro scuro elegante
  ctx.fillStyle = "rgba(10, 15, 28, 0.90)";
  ctx.beginPath();
  ctx.roundRect(8, 8, W - 16, H - 16, 26);
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = state.calibrating ? "#facc15" : "rgba(56, 189, 248, 0.45)";
  ctx.stroke();

  // Header
  ctx.fillStyle = "#38bdf8";
  ctx.font = "bold 32px system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText("FRETVISION XR • GRETSCH 23 TASTI", 34, 48);

  // Badge Stato Tracking + Accordatore Live
  const sideLbl = state.anchorMode === "left" ? "SX" : "DX";
  const trkLabel =
    state.anchorMode === "fixed"
      ? "🟡 FISSO"
      : state.trackerVisible
      ? state.trackerSourceType === "trk"
        ? `🟢 TRACKER ${sideLbl} OK (FERMO)`
        : `🟢 TRACKER ${sideLbl} OK`
      : `🔴 CTRL ${sideLbl} NON VISTO`;
  ctx.textAlign = "right";
  ctx.font = "bold 23px system-ui, sans-serif";
  ctx.fillStyle = state.anchorMode === "fixed" ? "#facc15" : state.trackerVisible ? "#4ade80" : "#f87171";
  ctx.fillText(trkLabel, W - 34, 46);

  // Info Scala / Diagnostica / Accordatore riga 2
  ctx.textAlign = "left";
  ctx.font = "19px system-ui, sans-serif";
  ctx.fillStyle = "#94a3b8";
  const calTxt = state.isCalibrated
    ? `Scala: ${(state.scaleLength * 1000).toFixed(0)}mm • Capotasto: ${(state.nutWidth * 1000).toFixed(1)}mm`
    : state.debugSourcesStr
    ? `Visti: ${state.debugSourcesStr}`
    : "Non ancora calibrata — premi CALIBRA 3 PUNTI";
  ctx.fillText(calTxt, 34, 84);

  if (audio.micActive) {
    const det = audio.detected;
    ctx.textAlign = "right";
    ctx.fillStyle = det.active ? "#4ade80" : "#94a3b8";
    ctx.font = "bold 22px system-ui, sans-serif";
    const centsStr = det.active ? ` (${det.cents >= 0 ? "+" : ""}${det.cents}c)` : "";
    ctx.fillText(`🎙 Nota: ${det.noteName}${centsStr}`, W - 34, 84);
  }

  // SE IN CALIBRAZIONE -> mostra guida gigante chiarissima!
  if (state.calibrating) {
    ctx.fillStyle = "rgba(250, 204, 21, 0.14)";
    ctx.beginPath();
    ctx.roundRect(30, 118, W - 60, 440, 20);
    ctx.fill();
    ctx.strokeStyle = "#facc15";
    ctx.lineWidth = 3;
    ctx.stroke();

    const steps = [
      "PASSO 1 / 3 — CAPOTASTO (6ª CORDA MI BASSO)",
      "PASSO 2 / 3 — CAPOTASTO (1ª CORDA MI CANTINO)",
      "PASSO 3 / 3 — 12° TASTO (CENTRO TASTIERA)",
    ];
    const hints = [
      "Appoggia il pallino CIANO della punta sullo spigolo del capotasto\nlato corda più spessa (in alto), poi premi il GRILLETTO.",
      "Appoggia il pallino CIANO sullo spigolo del capotasto\nlato corda più sottile (in basso), poi premi il GRILLETTO.",
      "Appoggia il pallino CIANO esattamente sopra la barretta del 12° TASTO\nal centro tra le corde, poi premi il GRILLETTO!",
    ];

    ctx.textAlign = "center";
    ctx.fillStyle = "#fde047";
    ctx.font = "bold 36px system-ui, sans-serif";
    ctx.fillText(steps[state.calStep], W / 2, 195);

    ctx.fillStyle = "#f8fafc";
    ctx.font = "28px system-ui, sans-serif";
    const lines = hints[state.calStep].split("\n");
    ctx.fillText(lines[0], W / 2, 290);
    ctx.fillText(lines[1], W / 2, 336);

    const otherCtrl = state.anchorMode === "left" ? "DESTRO" : state.anchorMode === "right" ? "SINISTRO" : "QUALSIASI";
    ctx.fillStyle = "#7dd3fc";
    ctx.font = "bold 24px system-ui, sans-serif";
    ctx.fillText(
      `Usa il controller ${otherCtrl} come puntatore • Puoi muovere la chitarra tra un tocco e l'altro!`,
      W / 2,
      435
    );

    drawRoundBtn(ctx, "cal_cancel", W / 2 - 170, 588, 340, 74, "✖ ANNULLA CALIBRAZIONE", false, "#7f1d1d");
    panelTex.needsUpdate = true;
    return;
  }

  // RIGA 1: Modalità + Tracker + Calibra + Griglia
  const y1 = 114;
  drawRoundBtn(ctx, "mode_song", 30, y1, 165, 64, "🎵 NOTE", state.mode === "song");
  drawRoundBtn(ctx, "mode_scale", 207, y1, 165, 64, "🎸 SCALE", state.mode === "scale");
  drawRoundBtn(ctx, "mode_chord", 384, y1, 175, 64, "🎼 ACCORDI", state.mode === "chord");

  const ancLbl =
    state.anchorMode === "left" ? "Ctrl: SX" : state.anchorMode === "right" ? "Ctrl: DX" : "Ctrl: FISSO";
  drawRoundBtn(ctx, "cycle_anchor", 574, y1, 165, 64, ancLbl, state.anchorMode !== "fixed", "#334155", "#0f766e");
  drawRoundBtn(ctx, "start_cal", 752, y1, 210, 64, "🎯 CALIBRA 3PT", false, "#b45309");
  drawRoundBtn(ctx, "toggle_grid", 974, y1, 116, 64, state.showGrid ? "Griglia" : "NoGrig", state.showGrid);

  // RIGA 2: Selettore Brano / Scala / Accordo
  const y2 = 198;
  drawRoundBtn(ctx, "prev_item", 30, y2, 86, 74, "◀", false, "#334155");
  drawRoundBtn(ctx, "next_item", W - 116, y2, 86, 74, "▶", false, "#334155");

  ctx.fillStyle = "rgba(30, 41, 59, 0.85)";
  ctx.beginPath();
  ctx.roundRect(128, y2, W - 256, 74, 14);
  ctx.fill();
  ctx.textAlign = "center";

  if (state.mode === "song") {
    const song = state.songs[state.songIdx];
    ctx.fillStyle = "#f8fafc";
    ctx.font = "bold 28px system-ui, sans-serif";
    ctx.fillText(song.title, W / 2, y2 + 27);
    ctx.fillStyle = "#94a3b8";
    ctx.font = "20px system-ui, sans-serif";
    ctx.fillText(`${song.subtitle}  •  Beat ${Math.max(0, Math.floor(state.beat))}/${Math.ceil(song.totalBeats)}`, W / 2, y2 + 56);
  } else if (state.mode === "scale") {
    const sc = SCALES[state.scaleIdx];
    ctx.fillStyle = "#fde047";
    ctx.font = "bold 29px system-ui, sans-serif";
    ctx.fillText(`${NOTE_NAMES[state.scaleRoot]}  ${sc.name}`, W / 2, y2 + 28);
    ctx.fillStyle = "#94a3b8";
    ctx.font = "20px system-ui, sans-serif";
    ctx.fillText("Toniche in ORO • Tutti i 23 tasti illuminati", W / 2, y2 + 56);
  } else {
    const ch = CHORDS[state.chordIdx];
    ctx.fillStyle = "#4ade80";
    ctx.font = "bold 34px system-ui, sans-serif";
    ctx.fillText(`Accordo: ${ch.name}`, W / 2, y2 + 28);
    ctx.fillStyle = "#94a3b8";
    ctx.font = "20px system-ui, sans-serif";
    ctx.fillText("Numeri = Dito (1 Indice .. 4 Mignolo) • O = Vuota • X = Muta", W / 2, y2 + 56);
  }

  // RIGA 3: Controlli Playback (o Tonalità in modalità Scale)
  const y3 = 294;
  if (state.mode === "scale") {
    drawRoundBtn(ctx, "root_prev", 30, y3, 240, 68, "◀ TONALITÀ −", false, "#334155");
    ctx.fillStyle = "#f8fafc";
    ctx.font = "bold 32px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(`Tonalità: ${NOTE_NAMES[state.scaleRoot]}`, W / 2, y3 + 35);
    drawRoundBtn(ctx, "root_next", W - 270, y3, 240, 68, "TONALITÀ + ▶", false, "#334155");
  } else {
    drawRoundBtn(
      ctx,
      "play_pause",
      30,
      y3,
      230,
      68,
      state.playing ? "⏸ PAUSA" : "▶ PLAY",
      state.playing,
      "#15803d",
      "#0284c7"
    );
    drawRoundBtn(ctx, "restart", 274, y3, 175, 68, "⏮ INIZIO", false, "#334155");
    drawRoundBtn(ctx, "speed_down", 463, y3, 100, 68, "− Vel", false, "#334155");
    drawRoundBtn(
      ctx,
      "speed_reset",
      573,
      y3,
      140,
      68,
      `${Math.round(state.speed * 100)}%`,
      state.speed !== 1.0,
      "#1e293b",
      "#4f46e5"
    );
    drawRoundBtn(ctx, "speed_up", 723, y3, 100, 68, "+ Vel", false, "#334155");
    drawRoundBtn(ctx, "toggle_loop", 837, y3, 253, 68, state.loop ? "🔁 LOOP: ON" : "🔁 LOOP: OFF", state.loop);
  }

  // RIGA 4: Synth + Metronomo + Microfono + Wait Mode
  const y4 = 384;
  drawRoundBtn(ctx, "toggle_synth", 30, y4, 245, 68, audio.synthEnabled ? "🎸 Synth: ON" : "🎸 Synth: OFF", audio.synthEnabled);
  drawRoundBtn(ctx, "toggle_metro", 290, y4, 245, 68, audio.metronomeEnabled ? "⏱ Metro: ON" : "⏱ Metro: OFF", audio.metronomeEnabled);
  drawRoundBtn(
    ctx,
    "toggle_mic",
    550,
    y4,
    255,
    68,
    audio.micActive ? "🎙 Mic: ATTIVO" : "🎙 Mic: OFF",
    audio.micActive,
    "#334155",
    "#16a34a"
  );
  drawRoundBtn(
    ctx,
    "toggle_wait",
    820,
    y4,
    270,
    68,
    state.waitMode ? "⏳ WAIT: ON" : "⏳ WAIT: OFF",
    state.waitMode,
    "#334155",
    "#9333ea"
  );

  // RIGA 5: Fine-Tuning millimetrico (±2mm)
  const y5 = 482;
  ctx.textAlign = "left";
  ctx.fillStyle = "#94a3b8";
  ctx.font = "bold 20px system-ui, sans-serif";
  const fx = (state.fineOffset.x * 1000).toFixed(0);
  const fy = (state.fineOffset.y * 1000).toFixed(0);
  const fz = (state.fineOffset.z * 1000).toFixed(0);
  ctx.fillText(`FINE-TUNING (±2mm):  Manico ${fx}mm • Corde ${fy}mm • Altezza ${fz}mm`, 34, y5 - 12);

  drawRoundBtn(ctx, "nudge_xm", 30, y5 + 6, 128, 60, "← Tasti", false, "#1e293b");
  drawRoundBtn(ctx, "nudge_xp", 168, y5 + 6, 128, 60, "Tasti →", false, "#1e293b");
  drawRoundBtn(ctx, "nudge_yp", 310, y5 + 6, 118, 60, "↑ Su", false, "#1e293b");
  drawRoundBtn(ctx, "nudge_ym", 438, y5 + 6, 118, 60, "↓ Giù", false, "#1e293b");
  drawRoundBtn(ctx, "nudge_zm", 570, y5 + 6, 126, 60, "Z − Vic.", false, "#1e293b");
  drawRoundBtn(ctx, "nudge_zp", 706, y5 + 6, 126, 60, "Z + Lon.", false, "#1e293b");
  drawRoundBtn(ctx, "nudge_reset", 846, y5 + 6, 244, 60, "↺ Reset Offset", false, "#475569");

  // RIGA 6: Riposiziona pannello + Inverti lato + Etichette + Legenda corde
  const y6 = 582;
  drawRoundBtn(ctx, "recenter_panel", 30, y6, 210, 62, "📌 PANNELLO", false, "#0f4c81");
  drawRoundBtn(ctx, "flip_side", 252, y6, 200, 62, "🔄 INVERTI LATO", false, "#7c2d12");
  drawRoundBtn(ctx, "toggle_fingers", 464, y6, 162, 62, state.showFingerNumbers ? "TASTO" : "DITO", true, "#334155", "#334155");

  // Legenda colori 6 corde in basso a destra
  let lx = 644;
  for (let s = 0; s < 6; s++) {
    ctx.fillStyle = STRING_COLORS[s];
    ctx.beginPath();
    ctx.arc(lx + 18, y6 + 31, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 20px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(STRING_NAMES[s], lx + 18, y6 + 32);
    lx += 74;
  }

  panelTex.needsUpdate = true;
}

// ============================================================================
// Azioni Pulsanti (condivise fra Pannello 3D AR e UI HTML Desktop)
// ============================================================================
async function handleAction(id) {
  audio.ensureContext();
  switch (id) {
    case "mode_song":
      state.mode = "song";
      rebuildStaticOverlay();
      break;
    case "mode_scale":
      state.mode = "scale";
      rebuildStaticOverlay();
      break;
    case "mode_chord":
      state.mode = "chord";
      rebuildStaticOverlay();
      break;
    case "cycle_anchor": {
      const order = ["left", "right", "fixed"];
      state.anchorMode = order[(order.indexOf(state.anchorMode) + 1) % order.length];
      saveCalibration();
      break;
    }
    case "start_cal":
      startCalibration();
      return;
    case "cal_cancel":
      cancelCalibration();
      return;
    case "toggle_grid":
      state.showGrid = !state.showGrid;
      gridGroup.visible = state.showGrid;
      break;
    case "prev_item":
      if (state.mode === "song") {
        state.songIdx = (state.songIdx - 1 + state.songs.length) % state.songs.length;
        resetPlayback();
      } else if (state.mode === "scale") {
        state.scaleIdx = (state.scaleIdx - 1 + SCALES.length) % SCALES.length;
        rebuildStaticOverlay();
      } else {
        state.chordIdx = (state.chordIdx - 1 + CHORDS.length) % CHORDS.length;
        rebuildStaticOverlay();
      }
      break;
    case "next_item":
      if (state.mode === "song") {
        state.songIdx = (state.songIdx + 1) % state.songs.length;
        resetPlayback();
      } else if (state.mode === "scale") {
        state.scaleIdx = (state.scaleIdx + 1) % SCALES.length;
        rebuildStaticOverlay();
      } else {
        state.chordIdx = (state.chordIdx + 1) % CHORDS.length;
        rebuildStaticOverlay();
      }
      break;
    case "root_prev":
      state.scaleRoot = (state.scaleRoot + 11) % 12;
      rebuildStaticOverlay();
      break;
    case "root_next":
      state.scaleRoot = (state.scaleRoot + 1) % 12;
      rebuildStaticOverlay();
      break;
    case "play_pause":
      state.playing = !state.playing;
      break;
    case "restart":
      resetPlayback();
      state.playing = true;
      break;
    case "speed_down":
      state.speed = Math.max(0.35, Math.round((state.speed - 0.1) * 100) / 100);
      break;
    case "speed_up":
      state.speed = Math.min(1.3, Math.round((state.speed + 0.1) * 100) / 100);
      break;
    case "speed_reset":
      state.speed = state.speed === 1.0 ? 0.65 : 1.0;
      break;
    case "toggle_loop":
      state.loop = !state.loop;
      break;
    case "toggle_synth":
      audio.synthEnabled = !audio.synthEnabled;
      break;
    case "toggle_metro":
      audio.metronomeEnabled = !audio.metronomeEnabled;
      break;
    case "toggle_mic":
      await audio.toggleMic();
      break;
    case "toggle_wait":
      state.waitMode = !state.waitMode;
      if (state.waitMode && !audio.micActive) {
        await audio.toggleMic();
      }
      state.waitingForBeat = null;
      break;
    case "nudge_xm": state.fineOffset.x -= 0.002; applyNeckTransformToGroup(); saveCalibration(); break;
    case "nudge_xp": state.fineOffset.x += 0.002; applyNeckTransformToGroup(); saveCalibration(); break;
    case "nudge_ym": state.fineOffset.y -= 0.002; applyNeckTransformToGroup(); saveCalibration(); break;
    case "nudge_yp": state.fineOffset.y += 0.002; applyNeckTransformToGroup(); saveCalibration(); break;
    case "nudge_zm": state.fineOffset.z -= 0.002; applyNeckTransformToGroup(); saveCalibration(); break;
    case "nudge_zp": state.fineOffset.z += 0.002; applyNeckTransformToGroup(); saveCalibration(); break;
    case "nudge_reset": state.fineOffset = { x: 0, y: 0, z: 0 }; applyNeckTransformToGroup(); saveCalibration(); break;
    case "recenter_panel": placePanelInFrontOfUser(); break;
    case "flip_side": flipFretboardSide(); break;
    case "toggle_fingers": state.showFingerNumbers = !state.showFingerNumbers; break;
  }
  refreshPanelTexture();
  updateHtmlStatus();
}

function resetPlayback() {
  state.beat = 0;
  state.lastPlayedBeat = -999;
  state.lastClickBeat = -999;
  state.waitingForBeat = null;
  state.solvedNoteIndices.clear();
}

// ============================================================================
// Raycasting Controller & Hand Pinch sul Pannello 3D + Tocco Calibrazione
// ============================================================================
const raycaster = new THREE.Raycaster();
const tempMatrix = new THREE.Matrix4();

function raycastPanelFromController(ctrl) {
  if (!panelMesh.visible) return null;
  tempMatrix.identity().extractRotation(ctrl.matrixWorld);
  raycaster.ray.origin.setFromMatrixPosition(ctrl.matrixWorld);
  raycaster.ray.direction.set(0, 0, -1).applyMatrix4(tempMatrix);
  const hits = raycaster.intersectObject(panelMesh, false);
  return hits.length > 0 ? hits[0] : null;
}

function onPointerSelect(ctrl) {
  // 1) Se punta il pannello 3D, clicca il pulsante colpito (anche durante calibrazione per Annulla!)
  const hit = raycastPanelFromController(ctrl);
  if (hit && hit.uv) {
    const px = hit.uv.x * panelCanvas.width;
    const py = (1 - hit.uv.y) * panelCanvas.height;
    for (const b of panelButtons) {
      if (px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h) {
        handleAction(b.id);
        return;
      }
    }
  }

  // 2) Se siamo in modalità calibrazione 3 punti e questo è il controller puntatore:
  if (state.calibrating && isCalibrationPointer(ctrl)) {
    const stylus = ctrl.userData.stylus;
    if (ctrl.userData.isHand) {
      // Se calibra a mani nude in modalità Fixed, usa la punta dell'indice!
      const hand = hands[ctrl.userData.index];
      const idxTip = hand && hand.joints ? hand.joints["index-finger-tip"] : null;
      if (idxTip) {
        idxTip.getWorldPosition(tmpPos);
        recordCalibrationPoint(tmpPos);
        return;
      }
    }
    stylus.getWorldPosition(tmpPos);
    recordCalibrationPoint(tmpPos);
  }
}

// ============================================================================
// Aggiornamento Note Che Scendono, Synth, Metronomo & Wait Mode
// ============================================================================
function updateFallingNotes(dt, nowMs) {
  if (state.mode !== "song") {
    for (const p of notePool) {
      p.root.visible = false;
      p.targetRing.visible = false;
      p.stemMesh.visible = false;
    }
    chordBannerSprite.visible = false;
    return;
  }

  const song = state.songs[state.songIdx];
  const beatsPerSec = (song.bpm * state.speed) / 60;

  // Aggiorna pitch detector se microfono attivo
  const pitch = audio.updatePitch();

  // Logica avanzamento tempo (con supporto Wait Mode!)
  if (state.playing) {
    let blockedByWait = false;
    if (state.waitMode) {
      // Trova la prossima nota non ancora suonata vicina al beat attuale
      for (let i = 0; i < song.notes.length; i++) {
        if (state.solvedNoteIndices.has(i)) continue;
        const n = song.notes[i];
        if (n.beat <= state.beat + 0.04) {
          const targetMidi = stringFretToMidi(n.s, n.f);
          // Match nota (tolleranza 1 semitono esatto o stessa classe di nota su ottava!)
          const matched =
            pitch.active &&
            (pitch.midi === targetMidi || (pitch.midi % 12 === targetMidi % 12 && Math.abs(pitch.midi - targetMidi) <= 12));
          if (matched) {
            state.solvedNoteIndices.add(i);
            state.hitFlashUntil.set(`${n.s}_${n.f}`, nowMs + 280);
            audio.playSuccessChime();
          } else {
            // Blocca il cursore esattamente sopra questa nota finché il chitarrista non la suona!
            state.beat = Math.min(state.beat, n.beat);
            blockedByWait = true;
            break;
          }
        }
      }
    }

    if (!blockedByWait) {
      const prevBeat = state.beat;
      state.beat += dt * beatsPerSec;

      // Metronomo ad ogni beat intero
      const currIntBeat = Math.floor(state.beat);
      if (currIntBeat > state.lastClickBeat && currIntBeat >= 0) {
        state.lastClickBeat = currIntBeat;
        audio.playClick(currIntBeat % 4 === 0);
      }

      // Trigger audio guida synth per note attraversate in questo frame
      for (let i = 0; i < song.notes.length; i++) {
        const n = song.notes[i];
        if (n.beat > prevBeat && n.beat <= state.beat) {
          audio.playNote(stringFretToMidi(n.s, n.f), n.dur / beatsPerSec);
          state.hitFlashUntil.set(`${n.s}_${n.f}`, nowMs + 220);
        }
      }

      if (state.beat >= song.totalBeats) {
        if (state.loop) {
          resetPlayback();
        } else {
          state.playing = false;
        }
      }
    }
  }

  // Rendering Pool delle note nella finestra temporale [-0.15 .. +LOOKAHEAD_BEATS]
  let poolIdx = 0;
  let activeChordName = null;

  for (let i = 0; i < song.notes.length && poolIdx < NOTE_POOL_SIZE; i++) {
    const n = song.notes[i];
    const delta = n.beat - state.beat; // > 0 in arrivo, ~0 al momento giusto
    if (delta > LOOKAHEAD_BEATS || delta + n.dur < -0.15) continue;

    if (n.chordName && delta <= 1.2 && delta >= -0.4) {
      activeChordName = n.chordName;
    }

    const p = notePool[poolIdx++];
    const x = fretFingerX(n.f);
    const y = stringYAt(Math.max(0, x), n.s);
    const colHex = STRING_COLORS[n.s];
    const isHitNow = Math.abs(delta) < 0.14 || (delta < 0 && delta + n.dur > 0);
    const isFlashing = (state.hitFlashUntil.get(`${n.s}_${n.f}`) || 0) > nowMs;

    // Altezza Z perpendicolare alla tastiera (0.005 = sul tasto, DROP_HEIGHT_M = in arrivo)
    const frac = Math.max(0, Math.min(1, delta / LOOKAHEAD_BEATS));
    const zPos = 0.0055 + frac * DROP_HEIGHT_M;

    p.root.visible = true;
    p.root.position.set(x, y, zPos);

    const isOpen = n.f === 0;
    p.headMesh.visible = !isOpen;
    p.openMesh.visible = isOpen;
    p.headMat.color.set(isFlashing ? "#ffffff" : colHex);

    const scalePulse = isHitNow ? 1.28 : 1.0 - frac * 0.18;
    p.root.scale.setScalar(scalePulse);

    // Badge numero tasto (o dito)
    const badgeText = state.showFingerNumbers
      ? String(n.f)
      : n.finger > 0
      ? `D${n.finger}`
      : "0";
    p.badgeSprite.material.map = getBadgeTexture(
      badgeText,
      isFlashing ? "#22c55e" : colHex,
      "#ffffff",
      isHitNow ? "#fef08a" : "#0f172a"
    );

    // Coda sustain se durata > 0.55 beat
    if (n.dur > 0.55) {
      const tailLen = Math.min(DROP_HEIGHT_M * 0.75, (n.dur / LOOKAHEAD_BEATS) * DROP_HEIGHT_M);
      p.tailMesh.visible = true;
      p.tailMesh.scale.set(1, 1, tailLen);
      p.tailMesh.position.set(0, 0, tailLen * 0.5 + 0.002);
      p.tailMat.color.set(colHex);
    } else {
      p.tailMesh.visible = false;
    }

    // Anello bersaglio fisso sul tasto vero che si stringe man mano che la nota scende!
    p.targetRing.visible = true;
    p.targetRing.position.set(x, y, 0.0032);
    const ringScale = isHitNow ? 1.35 : 0.95 + frac * 1.35;
    p.targetRing.scale.setScalar(ringScale);
    p.ringMat.color.set(isHitNow || isFlashing ? "#fde047" : colHex);
    p.ringMat.opacity = isHitNow ? 0.98 : 0.28 + (1 - frac) * 0.65;

    // Linea guida verticale sottile dalla nota che scende al tasto esatto
    if (zPos > 0.015) {
      p.stemMesh.visible = true;
      const stemLen = zPos - 0.004;
      p.stemMesh.scale.set(1, 1, stemLen);
      p.stemMesh.position.set(x, y, 0.004 + stemLen * 0.5);
      p.stemMat.color.set(colHex);
    } else {
      p.stemMesh.visible = false;
    }
  }

  // Nasconde elementi inutilizzati del pool
  for (let i = poolIdx; i < NOTE_POOL_SIZE; i++) {
    notePool[i].root.visible = false;
    notePool[i].targetRing.visible = false;
    notePool[i].stemMesh.visible = false;
  }

  // Mostra nome accordo se presente (sempre sopra il bordo superiore del manico)
  if (activeChordName) {
    chordBannerSprite.visible = true;
    chordBannerSprite.position.set(0.14, (state.flipStringY ? -1 : 1) * 0.065, 0.045);
    chordBannerSprite.material.map = getSmallLabelTexture(activeChordName, "#4ade80");
  } else {
    chordBannerSprite.visible = false;
  }
}

// ============================================================================
// Loop Principale XR / Desktop (90 Hz)
// ============================================================================
let lastTime = performance.now();
let lastHudRefresh = 0;

const tmpAnchorPos = new THREE.Vector3();
const tmpAnchorQuat = new THREE.Quaternion();
const tmpAnchorScl = new THREE.Vector3();

renderer.setAnimationLoop((nowMs, frame) => {
  const dt = Math.min(0.05, (nowMs - lastTime) / 1000);
  lastTime = nowMs;

  const inXR = renderer.xr.isPresenting;
  desktopGretschGroup.visible = !inXR;
  panelMesh.visible = inXR;

  if (inXR) {
    // 1) Aggiorna posa dell'ancora chitarra leggendo SIA inputSources SIA trackedSources!
    if (state.anchorMode !== "fixed") {
      const nativeHit = readNativeAnchorPose(frame);
      if (nativeHit && nativeHit.pose) {
        state.lastAnchorMatrix.fromArray(nativeHit.pose.transform.matrix);
        state.lastAnchorMatrix.decompose(tmpAnchorPos, tmpAnchorQuat, tmpAnchorScl);
        state.hasAnchorMatrix = true;
        state.trackerVisible = true;
        state.trackerSourceType = nativeHit.tag;
        guitarAnchorGroup.position.copy(tmpAnchorPos);
        guitarAnchorGroup.quaternion.copy(tmpAnchorQuat);
      } else {
        state.trackerVisible = false;
        state.trackerSourceType = "";
      }
    } else {
      state.trackerVisible = true;
      state.trackerSourceType = "fixed";
      guitarAnchorGroup.position.set(0, 0, 0);
      guitarAnchorGroup.quaternion.identity();
    }

    // 2) Mostra punta ciano di calibrazione solo sul controller puntatore durante calibrazione
    //    e nasconde il raggio sul controller fissato alla chitarra!
    let cursorHit = null;
    for (let i = 0; i < controllers.length; i++) {
      const c = controllers[i];
      if (!c.userData.connected) {
        c.userData.ray.visible = false;
        c.userData.stylus.visible = false;
        continue;
      }
      const isAnchorCtrl = state.anchorMode !== "fixed" && c.userData.handedness === state.anchorMode && !c.userData.isHand;
      c.userData.ray.visible = !isAnchorCtrl;
      c.userData.stylus.visible = state.calibrating && !isAnchorCtrl && !c.userData.isHand;
      if (!isAnchorCtrl && !cursorHit) {
        const hit = raycastPanelFromController(c);
        if (hit) cursorHit = hit;
      }
    }

    if (cursorHit) {
      panelCursor.visible = true;
      const localHit = panelMesh.worldToLocal(cursorHit.point.clone());
      panelCursor.position.set(localHit.x, localHit.y, 0.003);
    } else {
      panelCursor.visible = false;
    }

    // Aggiorna pannello 3D a ~6 Hz per mostrare beat, accordatore live & stato tracker
    if (nowMs - lastHudRefresh > 160) {
      lastHudRefresh = nowMs;
      refreshPanelTexture();
    }
  } else {
    // Modalità anteprima Desktop / Smartphone: centra sempre la Gretsch sullo schermo
    guitarAnchorGroup.position.set(0, 0, 0);
    guitarAnchorGroup.quaternion.identity();
    fretboardGroup.position.set(0, 0, 0);
    fretboardGroup.quaternion.identity();
    controls.update();
  }

  updateFallingNotes(dt, nowMs);
  renderer.render(scene, camera);
});

// ============================================================================
// Collegamento UI HTML (Desktop + Pre-AR Upload Tab/MIDI + Avvio Quest 3 AR)
// ============================================================================
const arBtn = document.getElementById("ar-btn");
const statusEl = document.getElementById("status-text");

function updateHtmlStatus() {
  if (!statusEl) return;
  const song = state.songs[state.songIdx];
  const modeStr =
    state.mode === "song"
      ? `Brano: ${song.title}`
      : state.mode === "scale"
      ? `Scala: ${NOTE_NAMES[state.scaleRoot]} ${SCALES[state.scaleIdx].name}`
      : `Accordo: ${CHORDS[state.chordIdx].name}`;
  const trkStr =
    state.anchorMode === "left"
      ? "Controller SX sulla chitarra"
      : state.anchorMode === "right"
      ? "Controller DX sulla chitarra"
      : "Modalità Fissa (senza tracker)";
  statusEl.textContent = `${modeStr} • ${trkStr} • Vel ${Math.round(state.speed * 100)}%`;
}

// Binding pulsanti HTML di anteprima / setup
document.querySelectorAll("[data-action]").forEach((btn) => {
  btn.addEventListener("click", () => handleAction(btn.dataset.action));
});

// Upload file MIDI (.mid) o ASCII Tab (.txt)
const fileInput = document.getElementById("file-import");
if (fileInput) {
  fileInput.addEventListener("change", async (ev) => {
    const file = ev.target.files && ev.target.files[0];
    if (!file) return;
    try {
      const name = file.name.replace(/\.[^.]+$/, "");
      let parsed = null;
      if (file.name.toLowerCase().endsWith(".mid") || file.name.toLowerCase().endsWith(".midi")) {
        const buf = await file.arrayBuffer();
        parsed = parseMidiArrayBuffer(buf, name);
      } else {
        const txt = await file.text();
        parsed = parseAsciiTab(txt, name, 95);
      }
      if (!parsed) {
        alert("Non sono riuscito a leggere note valide da questo file. Prova un file .mid o una tab ASCII a 6 righe (e| B| G| D| A| E|).");
        return;
      }
      state.songs.unshift(parsed);
      state.songIdx = 0;
      state.mode = "song";
      resetPlayback();
      rebuildStaticOverlay();
      refreshPanelTexture();
      updateHtmlStatus();
      alert(`Importato "${parsed.title}" con ${parsed.notes.length} note! Ora entra in AR per suonarlo sui tasti.`);
    } catch (err) {
      alert("Errore importazione: " + err.message);
    } finally {
      fileInput.value = "";
    }
  });
}

// Incolla ASCII Tab rapida dal box testo
const pasteBtn = document.getElementById("btn-parse-paste");
const pasteArea = document.getElementById("tab-paste");
if (pasteBtn && pasteArea) {
  pasteBtn.addEventListener("click", () => {
    const parsed = parseAsciiTab(pasteArea.value, "Tab Incollata", 92);
    if (!parsed) {
      alert("Incolla una tab a 6 righe (e|--- B|--- G|--- D|--- A|--- E|---).");
      return;
    }
    state.songs.unshift(parsed);
    state.songIdx = 0;
    state.mode = "song";
    resetPlayback();
    rebuildStaticOverlay();
    refreshPanelTexture();
    updateHtmlStatus();
  });
}

// Avvio sessione WebXR Passthrough su Meta Quest 3
async function initWebXRButton() {
  if (!navigator.xr) {
    arBtn.textContent = "Apri su Meta Quest 3 Browser per AR (Anteprima 3D attiva)";
    arBtn.disabled = true;
    return;
  }
  const supported = await navigator.xr.isSessionSupported("immersive-ar").catch(() => false);
  if (!supported) {
    arBtn.textContent = "Anteprima 3D attiva — Apri su Meta Quest 3 per AR";
    arBtn.disabled = true;
    return;
  }

  arBtn.disabled = false;
  arBtn.textContent = "🎸 Entra in Passthrough AR (Quest 3)";
  arBtn.onclick = async () => {
    audio.ensureContext();
    try {
      const noHandsEl = document.getElementById("chk-no-hands");
      const disableHands = Boolean(noHandsEl && noHandsEl.checked);
      const optFeatures = disableHands
        ? ["local-floor", "anchors"]
        : ["local-floor", "hand-tracking", "anchors"];
      const session = await navigator.xr.requestSession("immersive-ar", {
        optionalFeatures: optFeatures,
      });
      if (typeof renderer.xr.setFramebufferScaleFactor === "function") {
        try { renderer.xr.setFramebufferScaleFactor(1.4); } catch (_) {}
      }
      await renderer.xr.setSession(session);
      if (typeof renderer.xr.setFoveation === "function") {
        try { renderer.xr.setFoveation(0); } catch (_) {}
      }
      arBtn.style.display = "none";
      document.getElementById("hud").style.display = "none";

      // Posiziona il pannello 3D davanti al giocatore dopo un paio di frame
      setTimeout(() => {
        placePanelInFrontOfUser();
        refreshPanelTexture();
      }, 350);

      // Se già calibrata ripristina la posa esatta; altrimenti posa provvisoria visibile
      if (state.isCalibrated) {
        applyNeckTransformToGroup();
      } else {
        state.neckPos.set(0.05, 0.0, -0.02);
        state.neckQuat.identity();
        applyNeckTransformToGroup();
      }

      session.addEventListener("end", () => {
        arBtn.style.display = "";
        document.getElementById("hud").style.display = "";
        cancelCalibration();
      });
    } catch (err) {
      alert("Impossibile avviare Passthrough AR: " + err.message);
    }
  };
}

// Resize finestra
window.addEventListener("resize", () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// ============================================================================
// Bootstrap Iniziale
// ============================================================================
const hadCal = loadCalibration();
if (!hadCal) {
  state.neckPos.set(0, 0, 0);
  state.neckQuat.identity();
  applyNeckTransformToGroup();
}
rebuildFretboardGrid();
rebuildStaticOverlay();
refreshPanelTexture();
updateHtmlStatus();
initWebXRButton();

import * as THREE from "three";

// ============================================================================
// Lucernario Magico 3D (Cielo con Parallasse Stereoscopica) + Neve sulle Superfici Quest 3
// ============================================================================

const SKY_VERT = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorldPos;
  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const SKY_FRAG = /* glsl */ `
  precision highp float;
  uniform float uTime;
  uniform float uOpen;
  uniform float uShowBorder;
  varying vec2 vUv;
  varying vec3 vWorldPos;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.52;
    mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
    for (int i = 0; i < 4; i++) {
      v += a * noise(p);
      p = rot * p * 2.03 + vec2(17.1, 31.7);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    if (uOpen <= 0.002) discard;

    // Direzione raggio 3D reale da ciascun occhio Quest 3 verso il cielo -> vera profondità stereoscopica!
    vec3 ray = normalize(vWorldPos - cameraPosition);
    float upY = max(ray.y, 0.14);
    vec2 skyProj = ray.xz / upY;

    // Gradiente cielo invernale crepuscolare profondo e accogliente
    float zenith = clamp(ray.y, 0.0, 1.0);
    vec3 colHorizon = vec3(0.20, 0.36, 0.56);
    vec3 colMid     = vec3(0.09, 0.19, 0.36);
    vec3 colZenith  = vec3(0.04, 0.09, 0.21);
    vec3 sky = mix(colHorizon, colMid, smoothstep(0.05, 0.48, zenith));
    sky = mix(sky, colZenith, smoothstep(0.42, 0.96, zenith));

    // Alone morbido lunare invernale in alto
    vec3 moonDir = normalize(vec3(0.28, 0.88, -0.36));
    float moonDot = max(dot(ray, moonDir), 0.0);
    sky += vec3(0.55, 0.68, 0.88) * pow(moonDot, 12.0) * 0.38;
    sky += vec3(0.92, 0.96, 1.00) * smoothstep(0.9965, 0.9992, moonDot) * 0.85;

    // Stelle delicate scintillanti nello strato infinito
    vec2 starGrid = skyProj * 18.0;
    vec2 sid = floor(starGrid);
    vec2 sf = fract(starGrid) - 0.5;
    float sh = hash21(sid);
    if (sh > 0.92) {
      float dist = length(sf - (vec2(fract(sh * 31.7), fract(sh * 83.3)) - 0.5) * 0.55);
      float twinkle = 0.62 + 0.38 * sin(uTime * (2.2 + sh * 4.0) + sh * 40.0);
      float star = smoothstep(0.09, 0.0, dist) * twinkle * smoothstep(0.25, 0.75, zenith);
      sky += vec3(0.86, 0.93, 1.0) * star * 0.85;
    }

    // 3 strati di nuvole invernali a quote diverse (vera parallasse 3D camminando sotto!)
    // Strato alto (velature morbide)
    vec2 uvHigh = skyProj * 0.42 + vec2(uTime * 0.012, uTime * 0.005);
    float cHigh = smoothstep(0.46, 0.82, fbm(uvHigh));
    sky = mix(sky, vec3(0.46, 0.58, 0.74), cHigh * 0.42);

    // Strato medio (nuvole invernali soffici illuminate dalla luna)
    vec2 uvMid = skyProj * 0.75 + vec2(uTime * 0.022, -uTime * 0.008);
    float nMid = fbm(uvMid);
    float cMid = smoothstep(0.44, 0.78, nMid);
    float cMidLight = smoothstep(0.50, 0.85, fbm(uvMid + vec2(0.08, -0.06)));
    vec3 cloudMidCol = mix(vec3(0.32, 0.43, 0.58), vec3(0.76, 0.84, 0.93), 0.35 + 0.65 * cMidLight);
    sky = mix(sky, cloudMidCol, cMid * 0.74);

    // Strato basso (banchi di nebbia/nuvole vicini da cui nasce la neve!)
    vec2 uvLow = skyProj * 1.25 + vec2(uTime * 0.036, uTime * 0.011);
    float nLow = fbm(uvLow);
    float cLow = smoothstep(0.54, 0.86, nLow);
    vec3 cloudLowCol = mix(vec3(0.48, 0.58, 0.72), vec3(0.86, 0.91, 0.97), nLow);
    sky = mix(sky, cloudLowCol, cLow * 0.55);

    // Maschera bordi organica sfumata (apertura magica del soffitto, zero spigoli finti!)
    vec2 centered = (vUv - 0.5) * 2.0; // -1 .. +1
    // Distanza rettangolo stondato (squircle) + leggera nuvolosità organica sui bordi
    vec2 q = abs(centered);
    float boxDist = max(q.x, q.y);
    float cornerBlend = mix(boxDist, length(q) * 0.82, 0.25);
    float edgeNoise = (fbm(vUv * 5.5 + vec2(uTime * 0.04, -uTime * 0.02)) - 0.5) * 0.14;
    float radius = mix(0.0, 1.02, uOpen);
    float alpha = 1.0 - smoothstep(radius - 0.22, radius, cornerBlend + edgeNoise);

    // Sottile guida azzurra visibile SOLO mentre posizioni/ridimensioni il lucernario (sparisce col lucchetto!)
    if (uShowBorder > 0.01) {
      float borderBand = smoothstep(0.92, 0.96, boxDist) * (1.0 - smoothstep(0.985, 1.0, boxDist));
      sky = mix(sky, vec3(0.48, 0.84, 1.0), borderBand * 0.65 * uShowBorder);
      alpha = max(alpha, borderBand * 0.55 * uShowBorder * uOpen);
    }

    if (alpha < 0.005) discard;
    gl_FragColor = vec4(sky, alpha * smoothstep(0.0, 0.25, uOpen));
  }
`;

const SNOW_VERT = /* glsl */ `
  attribute float aSize;
  attribute float aAlpha;
  attribute float aRot;
  attribute float aSeed;
  varying float vAlpha;
  varying float vRot;
  varying float vSeed;
  void main() {
    vAlpha = aAlpha;
    vRot = aRot;
    vSeed = aSeed;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    float dist = max(0.25, -mvPos.z);
    gl_PointSize = clamp(aSize * (310.0 / dist), 1.8, 30.0);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const SNOW_FRAG = /* glsl */ `
  precision mediump float;
  varying float vAlpha;
  varying float vRot;
  varying float vSeed;
  void main() {
    if (vAlpha <= 0.01) discard;
    vec2 p = gl_PointCoord - 0.5;
    float c = cos(vRot);
    float s = sin(vRot);
    p = vec2(p.x * c - p.y * s, p.x * s + p.y * c);
    float r = length(p) * 2.0;
    if (r > 1.0) discard;

    // Mix naturale tra fiocco soffice cotonoso e cristallo a 6 punte delicato
    float ang = atan(p.y, p.x);
    float star = 0.5 + 0.5 * cos(ang * 6.0);
    float crystalMask = mix(1.0, 0.72 + 0.28 * pow(star, 2.0), step(0.45, vSeed));
    float soft = smoothstep(1.0, 0.08, r / crystalMask);
    float core = smoothstep(0.55, 0.0, r);
    float alpha = (pow(soft, 1.45) * 0.85 + core * 0.35) * vAlpha;
    if (alpha <= 0.01) discard;

    // Tono neve naturale: centro bianco caldo-puro, bordo leggermente freddo azzurrato
    vec3 col = mix(vec3(0.86, 0.93, 1.0), vec3(1.0, 1.0, 1.0), core);
    gl_FragColor = vec4(col, min(alpha, 0.96));
  }
`;

const ACCUM_VERT = /* glsl */ `
  attribute float aAccumAlpha;
  attribute float aAccumSeed;
  varying vec2 vUv;
  varying float vAlpha;
  varying float vSeed;
  varying vec3 vWorldPos;
  void main() {
    vUv = uv;
    vAlpha = aAccumAlpha;
    vSeed = aAccumSeed;
    vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const ACCUM_FRAG = /* glsl */ `
  precision mediump float;
  varying vec2 vUv;
  varying float vAlpha;
  varying float vSeed;
  varying vec3 vWorldPos;
  void main() {
    if (vAlpha <= 0.01) discard;
    vec2 p = (vUv - 0.5) * 2.0;
    float ang = atan(p.y, p.x);
    // Bordo organico irregolare per cumuli di neve naturali (mai cerchi perfetti finti!)
    float wobble = 0.88 + 0.08 * sin(ang * 3.0 + vSeed * 6.283) + 0.05 * cos(ang * 5.0 - vSeed * 12.5);
    float r = length(p) / wobble;
    if (r > 1.0) discard;

    // Profilo soffice a cupoletta (più denso al centro, sfumato sui bordi così si fonde coi vicini!)
    float mound = smoothstep(1.0, 0.05, r);
    float alpha = pow(mound, 1.35) * vAlpha;
    if (alpha <= 0.01) discard;

    // Leggera ombreggiatura soffice da volume + micro-luccichio cristalli alla vista Quest 3
    vec3 viewDir = normalize(cameraPosition - vWorldPos);
    float sparkleHash = fract(sin(dot(floor(vUv * 10.0) + vSeed * 37.0, vec2(12.9898, 78.233))) * 43758.5453);
    float glint = pow(max(0.0, sin(sparkleHash * 31.4 + viewDir.x * 14.0 + viewDir.z * 11.0)), 18.0);
    vec3 col = mix(vec3(0.84, 0.90, 0.98), vec3(0.98, 0.99, 1.0), smoothstep(0.9, 0.15, r));
    col += vec3(0.18, 0.22, 0.28) * glint * mound;

    gl_FragColor = vec4(col, min(alpha, 0.95));
  }
`;

function pointInPolygonXZ(px, pz, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x, zi = poly[i].z;
    const xj = poly[j].x, zj = poly[j].z;
    const intersect = ((zi > pz) !== (zj > pz)) &&
      (px < ((xj - xi) * (pz - zi)) / ((zj - zi) || 1e-7) + xi);
    if (intersect) inside = !inside;
  }
  return inside;
}

export function createSkylightAndSnow(scene) {
  const BASE_SIZE = 2.2; // 2.2m x 2.2m di default (scalabile fino a ~6.6m!)

  const group = new THREE.Group();
  group.position.set(0, 2.55, -0.75);
  group.visible = false;

  const skyMat = new THREE.ShaderMaterial({
    vertexShader: SKY_VERT,
    fragmentShader: SKY_FRAG,
    uniforms: {
      uTime: { value: 0 },
      uOpen: { value: 0 },
      uShowBorder: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  // Piano orizzontale rivolto verso il basso (visibile guardando il soffitto da dentro la stanza!)
  const skyGeo = new THREE.PlaneGeometry(BASE_SIZE, BASE_SIZE);
  const skyMesh = new THREE.Mesh(skyGeo, skyMat);
  skyMesh.rotation.x = Math.PI / 2;
  skyMesh.renderOrder = 1;
  group.add(skyMesh);

  // Hitbox leggera (12 triangoli) per puntare, afferrare o spostare il lucernario sul soffitto
  const hitMesh = new THREE.Mesh(
    new THREE.BoxGeometry(BASE_SIZE, 0.08, BASE_SIZE),
    new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0,
      depthWrite: false,
      colorWrite: false,
    })
  );
  hitMesh.userData = { action: "grabSkylight" };
  hitMesh.visible = false;
  group.add(hitMesh);

  scene.add(group);

  // ==========================================================================
  // Sistema Neve 3D Realistico:
  // 1) 720 fiocchi in caduta (1 draw call) con vento organico e cristalli
  // 2) 1400 cuscinetti di accumulo 3D orizzontali (1 draw call InstancedMesh)
  //    che restano depositati 1-2 minuti e crescono in spessore sui box viola/piani!
  // ==========================================================================
  const FLAKE_COUNT = 720;
  const positions = new Float32Array(FLAKE_COUNT * 3);
  const sizes = new Float32Array(FLAKE_COUNT);
  const alphas = new Float32Array(FLAKE_COUNT);
  const rots = new Float32Array(FLAKE_COUNT);
  const seeds = new Float32Array(FLAKE_COUNT);

  const flakes = new Array(FLAKE_COUNT);
  for (let i = 0; i < FLAKE_COUNT; i++) {
    const sz = 0.012 + Math.random() * 0.022; // mix fiocchi piccoli fluttuanti + grandi soffici
    flakes[i] = {
      state: 0,      // 0 = inactive, 1 = falling
      vy: 0.14 + (sz * 6.5) + Math.random() * 0.10, // grandi cadono un po' più veloci dei piccoli
      baseSize: sz,
      phase: Math.random() * Math.PI * 2,
      driftAmp: 0.05 + Math.random() * 0.11,
      driftFreq: 0.45 + Math.random() * 0.75,
      rotSpeed: (Math.random() - 0.5) * 2.2,
    };
    alphas[i] = 0;
    sizes[i] = sz;
    rots[i] = Math.random() * Math.PI * 2;
    seeds[i] = Math.random();
  }

  const snowGeo = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(positions, 3);
  const sizeAttr = new THREE.BufferAttribute(sizes, 1);
  const alphaAttr = new THREE.BufferAttribute(alphas, 1);
  const rotAttr = new THREE.BufferAttribute(rots, 1);
  const seedAttr = new THREE.BufferAttribute(seeds, 1);
  posAttr.setUsage(THREE.DynamicDrawUsage);
  sizeAttr.setUsage(THREE.DynamicDrawUsage);
  alphaAttr.setUsage(THREE.DynamicDrawUsage);
  rotAttr.setUsage(THREE.DynamicDrawUsage);
  snowGeo.setAttribute("position", posAttr);
  snowGeo.setAttribute("aSize", sizeAttr);
  snowGeo.setAttribute("aAlpha", alphaAttr);
  snowGeo.setAttribute("aRot", rotAttr);
  snowGeo.setAttribute("aSeed", seedAttr);

  const snowMat = new THREE.ShaderMaterial({
    vertexShader: SNOW_VERT,
    fragmentShader: SNOW_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
  });

  const snowPoints = new THREE.Points(snowGeo, snowMat);
  snowPoints.frustumCulled = false;
  snowPoints.visible = false;
  snowPoints.renderOrder = 3;
  scene.add(snowPoints);

  // --- Accumulo neve 3D sulle superfici (1 sola draw call InstancedMesh!) ---
  const ACCUM_COUNT = 1400;
  const accumGeo = new THREE.PlaneGeometry(1, 1);
  accumGeo.rotateX(-Math.PI / 2); // Sdraiato orizzontalmente sulla superficie!
  const accumAlphas = new Float32Array(ACCUM_COUNT);
  const accumSeeds = new Float32Array(ACCUM_COUNT);
  for (let i = 0; i < ACCUM_COUNT; i++) {
    accumAlphas[i] = 0;
    accumSeeds[i] = Math.random();
  }
  const accumAlphaAttr = new THREE.InstancedBufferAttribute(accumAlphas, 1);
  accumAlphaAttr.setUsage(THREE.DynamicDrawUsage);
  accumGeo.setAttribute("aAccumAlpha", accumAlphaAttr);
  accumGeo.setAttribute("aAccumSeed", new THREE.InstancedBufferAttribute(accumSeeds, 1));

  const accumMat = new THREE.ShaderMaterial({
    vertexShader: ACCUM_VERT,
    fragmentShader: ACCUM_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const accumMesh = new THREE.InstancedMesh(accumGeo, accumMat, ACCUM_COUNT);
  accumMesh.frustumCulled = false;
  accumMesh.visible = false;
  accumMesh.renderOrder = 2;
  const _dummy = new THREE.Object3D();
  for (let i = 0; i < ACCUM_COUNT; i++) {
    _dummy.position.set(0, -100, 0);
    _dummy.scale.set(0.001, 1, 0.001);
    _dummy.updateMatrix();
    accumMesh.setMatrixAt(i, _dummy.matrix);
  }
  accumMesh.instanceMatrix.needsUpdate = true;
  scene.add(accumMesh);

  const accumSlots = new Array(ACCUM_COUNT);
  for (let i = 0; i < ACCUM_COUNT; i++) {
    accumSlots[i] = { active: false, age: 0, maxAge: 95, targetAlpha: 0.85, cellKey: null };
  }
  let accumCursor = 0;
  const cellCounts = new Map(); // Griglia spaziale 10cm per far crescere lo spessore dell'accumulo!

  function depositSnow(x, y, z, flakeSize, sizeScale = 1.0) {
    // Trova il prossimo slot nel ring buffer (quando pieno, ricicla dolcemente il più vecchio!)
    const idx = accumCursor;
    accumCursor = (accumCursor + 1) % ACCUM_COUNT;
    const slot = accumSlots[idx];

    if (slot.active && slot.cellKey) {
      const prevC = cellCounts.get(slot.cellKey) || 0;
      if (prevC <= 1) cellCounts.delete(slot.cellKey);
      else cellCounts.set(slot.cellKey, prevC - 1);
    }

    const ck = `${Math.round(x * 10)}_${Math.round(y * 10)}_${Math.round(z * 10)}`;
    const cnt = (cellCounts.get(ck) || 0) + 1;
    cellCounts.set(ck, cnt);

    // Man mano che più fiocchi cadono nello stesso punto, il manto cresce leggermente in spessore e ampiezza!
    const stackH = Math.min(0.022 * sizeScale, (cnt - 1) * 0.0018 * sizeScale);
    const radius = (0.024 + flakeSize * 1.45 + Math.min(0.022, cnt * 0.0022)) * (0.85 + Math.random() * 0.35) * sizeScale;

    _dummy.position.set(x, y + 0.002 + stackH + (idx % 7) * 0.00018, z);
    _dummy.rotation.set(0, Math.random() * Math.PI * 2, 0);
    _dummy.scale.set(radius * 2.0, 1, radius * (1.75 + Math.random() * 0.5));
    _dummy.updateMatrix();
    accumMesh.setMatrixAt(idx, _dummy.matrix);
    accumMesh.instanceMatrix.needsUpdate = true;

    slot.active = true;
    slot.age = 0;
    slot.maxAge = 75 + Math.random() * 55; // Resta depositato 75-130 secondi (accumulo vero!)
    slot.targetAlpha = Math.min(0.92, 0.58 + cnt * 0.05 + Math.random() * 0.14);
    slot.cellKey = ck;
    accumAlphas[idx] = 0.08;
    accumMesh.visible = true;
  }

  let enabled = false;
  let openProgress = 0;
  let scaleFactor = 1.0;
  let hasManualPose = false;
  let autoSnappedCeiling = false;
  let elapsed = 0;

  const _local = new THREE.Vector3();
  const _world = new THREE.Vector3();
  const _upAxis = new THREE.Vector3(0, 1, 0);
  const _testPt = new THREE.Vector3();
  const _horizPlanes = [];

  function spawnFlake(i, prefillHeight = false) {
    const f = flakes[i];
    // Genera il fiocco dentro l'area sfumata del lucernario (82% dell'area così nasce dal cielo aperto!)
    const halfSpan = BASE_SIZE * 0.41;
    const lx = (Math.random() * 2 - 1) * halfSpan;
    const lz = (Math.random() * 2 - 1) * halfSpan;
    _local.set(lx, -0.02, lz);
    // Applica scala, rotazione e posizione mondo del lucernario
    _world.copy(_local).multiplyScalar(scaleFactor);
    _world.applyAxisAngle(_upAxis, group.rotation.y);
    _world.add(group.position);

    positions[i * 3] = _world.x;
    positions[i * 3 + 1] = prefillHeight
      ? Math.max(0.08, _world.y - Math.random() * Math.max(0.5, _world.y - 0.15))
      : _world.y;
    positions[i * 3 + 2] = _world.z;

    f.state = 1;
    f.vy = 0.14 + (f.baseSize * 6.5) + Math.random() * 0.10;
    sizes[i] = f.baseSize;
    alphas[i] = prefillHeight ? 0.85 : 0.05;
  }

  function setEnabled(on, roomPlanes = []) {
    enabled = Boolean(on);
    if (enabled) {
      group.visible = true;
      hitMesh.visible = true;
      snowPoints.visible = true;
      // Al primo avvio (se l'utente non lo ha mai spostato), aggancia in automatico al soffitto Quest 3!
      if (!hasManualPose && !autoSnappedCeiling && roomPlanes && roomPlanes.length) {
        let ceiling = roomPlanes.find((p) => p.semanticLabel === "ceiling");
        if (!ceiling) {
          const high = roomPlanes.filter((p) => p.orientation === "horizontal" && p.pos.y > 2.05);
          if (high.length) {
            high.sort((a, b) => b.pos.y - a.pos.y);
            ceiling = high[0];
          }
        }
        if (ceiling) {
          group.position.set(ceiling.pos.x, ceiling.pos.y - 0.015, ceiling.pos.z);
          autoSnappedCeiling = true;
        }
      }
      // Pre-inizializza delicatamente i fiocchi pronti a cadere
      for (let i = 0; i < FLAKE_COUNT; i++) {
        if (flakes[i].state === 0) {
          spawnFlake(i, false);
          // Sfalsa l'altezza iniziale sopra il lucernario così partono gradualmente
          positions[i * 3 + 1] = group.position.y - 0.02 + Math.random() * 1.8;
          alphas[i] = 0;
        }
      }
    } else {
      hitMesh.visible = false;
    }
  }

  function setScale(sf) {
    scaleFactor = Math.max(0.45, Math.min(3.2, sf));
    group.scale.set(scaleFactor, 1, scaleFactor);
  }

  function update(dt, roomPlanes, isSelected, isLocked, snowZones = []) {
    const safeDt = Math.min(dt, 0.05);
    elapsed += safeDt;

    // Apertura/chiusura fluida del lucernario (~2.8 secondi)
    const targetOpen = enabled ? 1.0 : 0.0;
    const rate = enabled ? 0.38 : 0.65;
    if (openProgress < targetOpen) openProgress = Math.min(targetOpen, openProgress + safeDt * rate);
    else if (openProgress > targetOpen) openProgress = Math.max(targetOpen, openProgress - safeDt * rate);

    skyMat.uniforms.uTime.value = elapsed;
    skyMat.uniforms.uOpen.value = openProgress;
    skyMat.uniforms.uShowBorder.value = (isSelected && !isLocked && enabled) ? 1.0 : 0.0;

    if (!enabled && openProgress <= 0.002) {
      group.visible = false;
      hitMesh.visible = false;
    }

    if (!snowPoints.visible && !accumMesh.visible) return;

    // Raccogli piani orizzontali reali Quest 3 su cui la neve può appoggiarsi (tavoli, mensole, divani, pavimento!)
    _horizPlanes.length = 0;
    const skyY = group.position.y;
    if (roomPlanes && roomPlanes.length) {
      for (let p = 0; p < roomPlanes.length; p++) {
        const pl = roomPlanes[p];
        if (pl.orientation !== "horizontal") continue;
        if (pl.semanticLabel === "ceiling") continue;
        if (pl.pos.y >= skyY - 0.25) continue;
        // Ignora superfici rivolte verso il basso (es. fondo di un tavolo)
        if (pl.normal && pl.normal.y < 0.5) continue;
        _horizPlanes.push(pl);
      }
      // Ordina dal più alto al più basso (così il tavolo blocca la neve prima del pavimento!)
      if (_horizPlanes.length > 1) {
        _horizPlanes.sort((a, b) => b.pos.y - a.pos.y);
      }
    }

    let anyAlive = false;
    const spawnAllowed = enabled && openProgress > 0.22;
    // Folata di vento dolce e naturale nella stanza
    const gustX = Math.sin(elapsed * 0.27) * 0.045 + Math.sin(elapsed * 0.71) * 0.02;
    const gustZ = Math.cos(elapsed * 0.23) * 0.035;

    for (let i = 0; i < FLAKE_COUNT; i++) {
      const f = flakes[i];
      if (f.state === 0) {
        if (spawnAllowed) {
          spawnFlake(i, false);
          anyAlive = true;
        }
        continue;
      }

      const idx = i * 3;
      let fx = positions[idx];
      let fy = positions[idx + 1];
      let fz = positions[idx + 2];

      // Caduta organica con vento, turbolenza leggera e rotazione del cristallo
      const prevY = fy;
      fy -= f.vy * safeDt;
      fx += (gustX + Math.sin(elapsed * f.driftFreq + f.phase) * f.driftAmp) * safeDt;
      fz += (gustZ + Math.cos(elapsed * f.driftFreq * 0.83 + f.phase) * f.driftAmp) * safeDt;
      rots[i] += f.rotSpeed * safeDt;

      // Solo quando scende sotto il soffitto diventa visibile
      if (fy > skyY - 0.01) {
        alphas[i] = 0;
      } else {
        const fadeIn = Math.min(1.0, (skyY - fy) / 0.25);
        alphas[i] = fadeIn * 0.94 * Math.max(0.25, openProgress);
      }

      // Controlla atterraggio sulle superfici viola "Posa Neve"
      // (Se il box ingloba un oggetto 3D usa la sua heightmap reale, altrimenti il tetto piatto!)
      let landed = false;
      let landY = fy;
      let landScale = 1.0;
      if (fy < skyY - 0.15 && snowZones && snowZones.length) {
        for (let s = 0; s < snowZones.length; s++) {
          const sz = snowZones[s];
          const w = sz.dims[0];
          const hBox = sz.dims[1];
          const d = sz.dims[2];
          if (sz.heightMap) {
            const minY = sz.pos.y - hBox * 0.5;
            const maxY = sz.pos.y + hBox * 0.5;
            if (prevY < minY - 0.04 || fy > maxY + 0.04) continue;
            const dx = fx - sz.pos.x;
            const dz = fz - sz.pos.z;
            const c = Math.cos(-sz.rotY);
            const sn = Math.sin(-sz.rotY);
            const lx = dx * c - dz * sn;
            const lz = dx * sn + dz * c;
            if (Math.abs(lx) <= w * 0.5 && Math.abs(lz) <= d * 0.5) {
              const g = sz.grid;
              const gx = Math.min(g - 1, Math.max(0, Math.floor((lx / w + 0.5) * g)));
              const gz = Math.min(g - 1, Math.max(0, Math.floor((lz / d + 0.5) * g)));
              const surfaceY = sz.heightMap[gx + gz * g];
              if (surfaceY > -1e5 && prevY >= surfaceY - 0.04 && fy <= surfaceY) {
                landY = surfaceY;
                landScale = 0.52;
                landed = true;
                break;
              }
            }
          } else {
            const topY = sz.pos.y + hBox * 0.5;
            if (prevY >= topY - 0.035 && fy <= topY) {
              const dx = fx - sz.pos.x;
              const dz = fz - sz.pos.z;
              const c = Math.cos(-sz.rotY);
              const sn = Math.sin(-sz.rotY);
              const lx = dx * c - dz * sn;
              const lz = dx * sn + dz * c;
              if (Math.abs(lx) <= w * 0.5 && Math.abs(lz) <= d * 0.5) {
                landY = topY;
                landed = true;
                break;
              }
            }
          }
        }
      }
      // Controlla atterraggio sulle superfici reali Quest 3 (tavolo, mensole, divano, pavimento!)
      if (!landed && fy < skyY - 0.15) {
        for (let p = 0; p < _horizPlanes.length; p++) {
          const pl = _horizPlanes[p];
          const py = pl.pos.y;
          if (prevY >= py - 0.025 && fy <= py) {
            let hitPlane = false;
            if (pl.polygon && pl.polygon.length >= 3 && pl.quatInv) {
              _testPt.set(fx - pl.pos.x, 0, fz - pl.pos.z).applyQuaternion(pl.quatInv);
              hitPlane = pointInPolygonXZ(_testPt.x, _testPt.z, pl.polygon);
            } else {
              const approxR = Math.sqrt(Math.max(0.2, pl.area || 1.0) / Math.PI);
              const dx = fx - pl.pos.x;
              const dz = fz - pl.pos.z;
              hitPlane = (dx * dx + dz * dz) <= approxR * approxR;
            }
            if (hitPlane) {
              landY = py;
              landed = true;
              break;
            }
          }
        }
        // Fallback pavimento base (y = 0.002) se fuori dai piani mappati o su tablet
        if (!landed && fy <= 0.002) {
          landY = 0.002;
          landed = true;
        }
      }

      if (landed) {
        // Deposita la neve nel manto accumulato e fai ripartire il fiocco dal cielo!
        depositSnow(fx, landY, fz, f.baseSize, landScale);
        if (spawnAllowed) {
          spawnFlake(i, false);
          anyAlive = true;
        } else {
          f.state = 0;
          alphas[i] = 0;
        }
      } else {
        positions[idx] = fx;
        positions[idx + 1] = fy;
        positions[idx + 2] = fz;
        anyAlive = true;
      }
    }

    // Aggiorna il manto di neve accumulato (fade-in morbido, sosta 75-130s, scioglimento dolce)
    let anyAccum = false;
    let accumDirty = false;
    for (let i = 0; i < ACCUM_COUNT; i++) {
      const slot = accumSlots[i];
      if (!slot.active) continue;
      // Quando spegni Cielo+Neve, il manto si scioglie gradualmente in ~7-9 secondi
      slot.age += enabled ? safeDt : safeDt * 12.0;
      const prevA = accumAlphas[i];
      if (slot.age >= slot.maxAge) {
        slot.active = false;
        accumAlphas[i] = 0;
        if (slot.cellKey) {
          const prevC = cellCounts.get(slot.cellKey) || 0;
          if (prevC <= 1) cellCounts.delete(slot.cellKey);
          else cellCounts.set(slot.cellKey, prevC - 1);
          slot.cellKey = null;
        }
      } else {
        const fadeIn = Math.min(1.0, slot.age / 0.8);
        const meltWindow = 10.0;
        const fadeOut = slot.age > slot.maxAge - meltWindow
          ? Math.max(0.0, (slot.maxAge - slot.age) / meltWindow)
          : 1.0;
        accumAlphas[i] = slot.targetAlpha * fadeIn * fadeOut;
        anyAccum = true;
      }
      if (Math.abs(accumAlphas[i] - prevA) > 0.003) accumDirty = true;
    }

    posAttr.needsUpdate = true;
    sizeAttr.needsUpdate = true;
    alphaAttr.needsUpdate = true;
    rotAttr.needsUpdate = true;
    if (accumDirty) accumAlphaAttr.needsUpdate = true;

    if (!enabled && !anyAlive && openProgress <= 0.002) {
      snowPoints.visible = false;
    }
    if (!enabled && !anyAccum && openProgress <= 0.002) {
      accumMesh.visible = false;
    }
  }

  return {
    group,
    hitMesh,
    isEnabled: () => enabled,
    setEnabled,
    getScale: () => scaleFactor,
    setScale,
    markManualPose: () => { hasManualPose = true; },
    resetPose: () => {
      hasManualPose = false;
      autoSnappedCeiling = false;
      group.position.set(0, 2.55, -0.75);
      group.rotation.set(0, 0, 0);
      setScale(1.0);
    },
    update,
  };
}

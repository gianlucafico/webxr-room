import * as THREE from "three";

// ============================================================================
// Effetto Notte Invernale (Velo Blu-Notte Passthrough + Luci Scena)
// + 85 Lucine LED Multicolor Scintillanti & Stella sull'Albero Koala!
// ============================================================================

const BULB_VERT = /* glsl */ `
  attribute vec3 aColor;
  attribute float aSize;
  attribute float aPhase;
  uniform float uTime;
  uniform float uIntensity;
  varying vec3 vColor;
  varying float vTwinkle;
  void main() {
    vColor = aColor;
    // Scintillio dolce e natalizio asincrono per ogni lucina
    float tw = 0.72 + 0.28 * sin(uTime * (2.2 + mod(aPhase, 2.3)) + aPhase * 6.2831);
    float sparkle = pow(max(0.0, sin(uTime * 1.45 + aPhase * 11.3)), 10.0) * 0.45;
    vTwinkle = (tw + sparkle) * uIntensity;

    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    float dist = max(0.25, -mvPos.z);
    gl_PointSize = clamp(aSize * (0.85 + 0.30 * tw) * (320.0 / dist), 3.0, 44.0);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const BULB_FRAG = /* glsl */ `
  precision mediump float;
  varying vec3 vColor;
  varying float vTwinkle;
  void main() {
    if (vTwinkle <= 0.01) discard;
    vec2 p = (gl_PointCoord - 0.5) * 2.0;
    float r = length(p);
    if (r > 1.0) discard;

    // Nucleo LED caldo luminosissimo + alone glow colorato morbido
    float core = smoothstep(0.42, 0.0, r);
    float halo = pow(smoothstep(1.0, 0.0, r), 2.1);
    vec3 col = mix(vColor, vec3(1.0, 0.98, 0.90), core * 0.85);
    float alpha = (halo * 0.85 + core * 0.55) * min(1.0, vTwinkle);
    gl_FragColor = vec4(col * (1.0 + core * 0.45), min(alpha, 0.98));
  }
`;

// Palette natalizia multicolor vibrante (rosso, oro, verde, blu, magenta, bianco caldo)
const FESTIVE_COLORS = [
  [1.00, 0.16, 0.22], // Rosso rubino
  [1.00, 0.78, 0.16], // Oro caldo
  [0.14, 0.92, 0.42], // Verde smeraldo
  [0.20, 0.62, 1.00], // Blu zaffiro
  [0.98, 0.30, 0.85], // Magenta festivo
  [1.00, 0.93, 0.72], // Bianco caldo
];

export function createNightAndTreeLights(scene, lights) {
  // 1) Velo Blu-Notte attorno alla camera (scurisce omogeneamente Passthrough + stanza)
  const nightMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(0x040818),
    transparent: true,
    opacity: 0,
    side: THREE.BackSide,
    depthTest: false,
    depthWrite: false,
  });
  const nightDome = new THREE.Mesh(new THREE.SphereGeometry(2.5, 16, 12), nightMat);
  nightDome.renderOrder = 2; // Sotto neve (renderOrder 4) e lucine albero (renderOrder 5)!
  nightDome.frustumCulled = false;
  nightDome.visible = false;
  scene.add(nightDome);

  // Salva colori e intensità originali delle luci di giorno della stanza
  const orig = {
    hemiIntensity: lights.hemi.intensity,
    hemiSky: lights.hemi.color.clone(),
    hemiGround: lights.hemi.groundColor.clone(),
    dirIntensity: lights.dirLight.intensity,
    dirColor: lights.dirLight.color.clone(),
    fillIntensity: lights.fillLight.intensity,
    rimIntensity: lights.rimLight.intensity,
  };
  const nightSkyCol = new THREE.Color(0x4b6cb7);
  const nightGroundCol = new THREE.Color(0x162038);
  const nightDirCol = new THREE.Color(0x7aa2f7);

  let nightLevel = 0;
  let elapsed = 0;
  const _camPos = new THREE.Vector3();

  // Stato lucine attaccate all'Albero Koala (inizializzate appena l'albero è in scena)
  let treeRig = null; // { parent, points, mat, lightMain, lightAccent, treeMats }
  const _v = new THREE.Vector3();
  const _n = new THREE.Vector3();
  const _localBox = new THREE.Box3();
  const _localSize = new THREE.Vector3();
  const _emissiveWarm = new THREE.Color(0x3b2610);
  const _emissiveZero = new THREE.Color(0x000000);

  function attachToTree(treeEntry) {
    if (!treeEntry?.group) return;
    if (treeRig && treeRig.parent === treeEntry.group) return;

    const root = treeEntry.variantRoots?.[0];
    if (!root) return;

    // Calcola bounds locali dell'albero nello spazio di treeEntry.group
    treeEntry.group.updateWorldMatrix(true, true);
    const invGroup = new THREE.Matrix4().copy(treeEntry.group.matrixWorld).invert();
    _localBox.makeEmpty();

    const candidates = [];
    const treeMats = [];
    const seenMats = new Set();

    root.traverse((obj) => {
      if (!obj.isMesh || !obj.visible) return;
      if (obj.material && obj.material.colorWrite === false) return;

      const matArr = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of matArr) {
        if (m && m.emissive && !seenMats.has(m)) {
          seenMats.add(m);
          treeMats.push({ mat: m, origEmissive: m.emissive.clone() });
        }
      }

      const geo = obj.geometry;
      const posAttr = geo?.attributes?.position;
      if (!posAttr) return;
      const nrmAttr = geo?.attributes?.normal;
      const toGroup = new THREE.Matrix4().multiplyMatrices(invGroup, obj.matrixWorld);
      const nrmMat = new THREE.Matrix3().getNormalMatrix(toGroup);

      // Campiona fino a ~2500 vertici per mesh (velocissimo, <2ms)
      const step = Math.max(1, Math.floor(posAttr.count / 2500));
      for (let i = 0; i < posAttr.count; i += step) {
        _v.fromBufferAttribute(posAttr, i).applyMatrix4(toGroup);
        _localBox.expandByPoint(_v);
        if (nrmAttr) {
          _n.fromBufferAttribute(nrmAttr, i).applyMatrix3(nrmMat).normalize();
        } else {
          _n.set(_v.x, 0.2, _v.z).normalize();
        }
        candidates.push({ x: _v.x, y: _v.y, z: _v.z, nx: _n.x, ny: _n.y, nz: _n.z });
      }
    });

    if (candidates.length === 0) return;
    _localBox.getSize(_localSize);
    const minY = _localBox.min.y;
    const maxY = _localBox.max.y;
    const treeH = Math.max(_localSize.y, 0.01);
    const cx = (_localBox.min.x + _localBox.max.x) * 0.5;
    const cz = (_localBox.min.z + _localBox.max.z) * 0.5;

    // 1) Trova la punta più alta per la Stella dorata!
    let topPt = candidates[0];
    for (let i = 1; i < candidates.length; i++) {
      if (candidates[i].y > topPt.y) topPt = candidates[i];
    }

    // 2) Filtra i punti sui rami (sopra il 14% inferiore del tronco, preferendo il guscio esterno)
    const branchPts = candidates.filter((p) => {
      const hFrac = (p.y - minY) / treeH;
      if (hFrac < 0.14 || hFrac > 0.94) return false;
      const rad = Math.hypot(p.x - cx, p.z - cz);
      const expectedR = _localSize.x * 0.45 * (1.0 - hFrac * 0.72);
      return rad >= expectedR * 0.38;
    });

    // Mescola deterministicamente (Fisher-Yates con LCG semplice così le lucine restano sempre uguali!)
    let seed = 1337;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = branchPts.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      const tmp = branchPts[i];
      branchPts[i] = branchPts[j];
      branchPts[j] = tmp;
    }

    // Seleziona ~85 punti ben distanziati tra loro sui rami + 1 stella in cima
    const picked = [];
    const minSpacing = treeH * 0.082;
    const minSpacingSq = minSpacing * minSpacing;
    const pushOut = treeH * 0.018;

    for (let i = 0; i < branchPts.length && picked.length < 85; i++) {
      const p = branchPts[i];
      const px = p.x + p.nx * pushOut;
      const py = p.y + p.ny * pushOut;
      const pz = p.z + p.nz * pushOut;
      let tooClose = false;
      for (let k = 0; k < picked.length; k++) {
        const dx = px - picked[k].x;
        const dy = py - picked[k].y;
        const dz = pz - picked[k].z;
        if (dx * dx + dy * dy + dz * dz < minSpacingSq) {
          tooClose = true;
          break;
        }
      }
      if (!tooClose) picked.push({ x: px, y: py, z: pz, isStar: false });
    }

    // Aggiungi la stella luminosa dorata in cima all'albero!
    picked.push({ x: topPt.x, y: topPt.y + treeH * 0.025, z: topPt.z, isStar: true });

    const count = picked.length;
    const posArr = new Float32Array(count * 3);
    const colArr = new Float32Array(count * 3);
    const sizeArr = new Float32Array(count);
    const phaseArr = new Float32Array(count);

    for (let i = 0; i < count; i++) {
      const p = picked[i];
      posArr[i * 3] = p.x;
      posArr[i * 3 + 1] = p.y;
      posArr[i * 3 + 2] = p.z;
      if (p.isStar) {
        colArr[i * 3] = 1.0;
        colArr[i * 3 + 1] = 0.88;
        colArr[i * 3 + 2] = 0.35;
        sizeArr[i] = 0.058;
        phaseArr[i] = 0.2;
      } else {
        const c = FESTIVE_COLORS[i % FESTIVE_COLORS.length];
        colArr[i * 3] = c[0];
        colArr[i * 3 + 1] = c[1];
        colArr[i * 3 + 2] = c[2];
        sizeArr[i] = 0.022 + rand() * 0.012;
        phaseArr[i] = rand() * 10.0;
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(posArr, 3));
    geo.setAttribute("aColor", new THREE.BufferAttribute(colArr, 3));
    geo.setAttribute("aSize", new THREE.BufferAttribute(sizeArr, 1));
    geo.setAttribute("aPhase", new THREE.BufferAttribute(phaseArr, 1));

    const mat = new THREE.ShaderMaterial({
      vertexShader: BULB_VERT,
      fragmentShader: BULB_FRAG,
      uniforms: {
        uTime: { value: 0 },
        uIntensity: { value: 0 },
      },
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
    });

    const points = new THREE.Points(geo, mat);
    points.renderOrder = 5; // Sopra il velo notte (2) e la neve (4)!
    points.visible = false;
    treeEntry.group.add(points);

    // 2 luci puntiformi calde sull'albero che illuminano i rami e i 7 koala nel buio!
    const lightMain = new THREE.PointLight(0xffcf75, 0, 2.6, 1.4);
    lightMain.position.set(cx, minY + treeH * 0.55, cz + _localSize.z * 0.75);
    treeEntry.group.add(lightMain);

    const lightAccent = new THREE.PointLight(0xff7799, 0, 1.9, 1.6);
    lightAccent.position.set(cx - _localSize.x * 0.35, minY + treeH * 0.38, cz + _localSize.z * 0.55);
    treeEntry.group.add(lightAccent);

    treeRig = { parent: treeEntry.group, points, mat, lightMain, lightAccent, treeMats };
  }

  function update(dt, active, camera, treeEntry) {
    const safeDt = Math.min(dt, 0.05);
    elapsed += safeDt;

    const target = active ? 1.0 : 0.0;
    const speed = active ? 0.45 : 0.55; // ~2 secondi di dissolvenza morbida da film
    if (nightLevel < target) nightLevel = Math.min(target, nightLevel + safeDt * speed);
    else if (nightLevel > target) nightLevel = Math.max(target, nightLevel - safeDt * speed);

    // Collega automaticamente le lucine appena l'Albero Koala è presente in stanza
    if (treeEntry) attachToTree(treeEntry);

    // 1) Velo Blu-Notte sulla stanza reale + abbassamento luci 3D della stanza
    const isNight = nightLevel > 0.002;
    nightDome.visible = isNight;
    if (isNight && camera) {
      camera.getWorldPosition(_camPos);
      nightDome.position.copy(_camPos);
      // Curva morbida smoothstep per entrata/uscita cinematografica
      const s = nightLevel * nightLevel * (3 - 2 * nightLevel);
      nightMat.opacity = s * 0.56;

      lights.hemi.intensity = THREE.MathUtils.lerp(orig.hemiIntensity, 0.30, s);
      lights.hemi.color.copy(orig.hemiSky).lerp(nightSkyCol, s * 0.85);
      lights.hemi.groundColor.copy(orig.hemiGround).lerp(nightGroundCol, s * 0.85);
      lights.dirLight.intensity = THREE.MathUtils.lerp(orig.dirIntensity, 0.20, s);
      lights.dirLight.color.copy(orig.dirColor).lerp(nightDirCol, s * 0.8);
      lights.fillLight.intensity = THREE.MathUtils.lerp(orig.fillIntensity, 0.12, s);
      lights.rimLight.intensity = THREE.MathUtils.lerp(orig.rimIntensity, 0.22, s);
    } else if (!isNight) {
      lights.hemi.intensity = orig.hemiIntensity;
      lights.hemi.color.copy(orig.hemiSky);
      lights.hemi.groundColor.copy(orig.hemiGround);
      lights.dirLight.intensity = orig.dirIntensity;
      lights.dirLight.color.copy(orig.dirColor);
      lights.fillLight.intensity = orig.fillIntensity;
      lights.rimLight.intensity = orig.rimIntensity;
    }

    // 2) Lucine Multicolor + Luce Calda sull'Albero Koala!
    if (treeRig) {
      const s = nightLevel * nightLevel * (3 - 2 * nightLevel);
      treeRig.points.visible = s > 0.005;
      treeRig.mat.uniforms.uTime.value = elapsed;
      treeRig.mat.uniforms.uIntensity.value = s;

      // Leggero respiro caldo delle luci puntiformi dell'albero
      const pulse = 0.92 + 0.08 * Math.sin(elapsed * 2.1);
      treeRig.lightMain.intensity = s * 2.8 * pulse;
      treeRig.lightAccent.intensity = s * 1.15 * (0.9 + 0.1 * Math.cos(elapsed * 1.7));

      // Leggero bagliore caldo sui rami e sui koala così emergono vivi dal buio!
      for (let i = 0; i < treeRig.treeMats.length; i++) {
        const tm = treeRig.treeMats[i];
        tm.mat.emissive.copy(tm.origEmissive).lerp(_emissiveWarm, s * 0.65);
      }
    }
  }

  return { update };
}

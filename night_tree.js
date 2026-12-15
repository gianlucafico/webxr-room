import * as THREE from "three";

// ============================================================================
// Opzione A: Atmosfera Sera Bilanciata (zero oggetti neri!)
// + Illuminazione Chirurgica SOLO sulla Stella in cima e sulle 12 Palline vere
//   dell'Albero Koala (zero luci casuali sui koala, zero emissive giallastro!).
// ============================================================================

const ORNAMENT_VERT = /* glsl */ `
  attribute vec3 aColor;
  attribute float aSize;
  attribute float aPhase;
  attribute float aIsStar;
  uniform float uTime;
  uniform float uIntensity;
  varying vec3 vColor;
  varying float vTwinkle;
  varying float vIsStar;
  void main() {
    vColor = aColor;
    vIsStar = aIsStar;
    // Respiro morbido e scintillio caldo natalizio
    float tw = 0.80 + 0.20 * sin(uTime * (1.8 + mod(aPhase, 1.6)) + aPhase * 6.2831);
    float glint = pow(max(0.0, sin(uTime * 1.2 + aPhase * 9.7)), 12.0) * 0.30;
    vTwinkle = (tw + glint) * uIntensity;

    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    float dist = max(0.25, -mvPos.z);
    float pulseScale = aIsStar > 0.5 ? (0.94 + 0.12 * sin(uTime * 2.2)) : (0.92 + 0.16 * tw);
    gl_PointSize = clamp(aSize * pulseScale * (340.0 / dist), 6.0, 96.0);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const ORNAMENT_FRAG = /* glsl */ `
  precision mediump float;
  varying vec3 vColor;
  varying float vTwinkle;
  varying float vIsStar;
  void main() {
    if (vTwinkle <= 0.01) discard;
    vec2 p = (gl_PointCoord - 0.5) * 2.0;
    float r = length(p);
    if (r > 1.0) discard;

    if (vIsStar > 0.5) {
      // Stella dorata in cima: cuore caldo brillante + raggi a croce/stella morbidi
      float core = smoothstep(0.42, 0.0, r);
      float halo = pow(smoothstep(1.0, 0.0, r), 2.0);
      float rayX = exp(-abs(p.y) * 9.5) * smoothstep(1.0, 0.1, abs(p.x));
      float rayY = exp(-abs(p.x) * 9.5) * smoothstep(1.0, 0.1, abs(p.y));
      vec2 d = vec2(p.x + p.y, p.x - p.y) * 0.7071;
      float diag = (exp(-abs(d.y) * 12.0) * smoothstep(0.85, 0.1, abs(d.x))
                  + exp(-abs(d.x) * 12.0) * smoothstep(0.85, 0.1, abs(d.y))) * 0.55;
      float rays = max(max(rayX, rayY), diag) * 0.65;
      vec3 col = mix(vColor, vec3(1.0, 0.99, 0.88), core * 0.9);
      float alpha = (halo * 0.75 + core * 0.65 + rays) * min(1.0, vTwinkle);
      gl_FragColor = vec4(col * 1.25, min(alpha, 0.98));
    } else {
      // Pallina di vetro accesa dall'interno: bagliore sferico caldo e pulito
      float core = smoothstep(0.48, 0.0, r);
      float halo = pow(smoothstep(1.0, 0.0, r), 2.3);
      vec3 col = mix(vColor, vec3(1.0, 0.97, 0.88), core * 0.72);
      float alpha = (halo * 0.78 + core * 0.52) * min(1.0, vTwinkle);
      gl_FragColor = vec4(col * (1.0 + core * 0.35), min(alpha, 0.95));
    }
  }
`;

// Coordinate normalizzate esatte della Stella e delle 12 Palline vere di albero_koala.jpg
// (u: 0=sinistra..1=destra, v: 0=base..1=cima)
const TREE_ORNAMENTS = [
  { u: 0.5157, v: 0.9355, kind: "star" }, // Stella dorata in cima
  { u: 0.6124, v: 0.7597, kind: "red"  }, // Pallina 1 in alto a destra
  { u: 0.3027, v: 0.6581, kind: "gold" }, // Pallina 2 medio-alta sinistra
  { u: 0.4125, v: 0.4986, kind: "red"  }, // Pallina 3 centro-sinistra
  { u: 0.7797, v: 0.4722, kind: "gold" }, // Pallina 4 centro-destra
  { u: 0.4765, v: 0.4051, kind: "gold" }, // Pallina 5 centro
  { u: 0.8242, v: 0.3422, kind: "red"  }, // Pallina 6 medio-bassa destra
  { u: 0.1864, v: 0.3137, kind: "red"  }, // Pallina 7 medio-bassa sinistra
  { u: 0.4465, v: 0.2822, kind: "red"  }, // Pallina 8 basso-centro
  { u: 0.8490, v: 0.2212, kind: "gold" }, // Pallina 9 bassa destra
  { u: 0.1459, v: 0.1837, kind: "gold" }, // Pallina 10 bassa sinistra
  { u: 0.0976, v: 0.0556, kind: "red"  }, // Pallina 11 angolo basso sinistra
  { u: 0.8843, v: 0.0475, kind: "red"  }, // Pallina 12 angolo basso destra
];

export function createNightAndTreeLights(scene, lights) {
  // 1) Velo Sera Bilanciato (~38% blu sera, uniforme su stanza reale e oggetti)
  const nightMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(0x070e24),
    transparent: true,
    opacity: 0,
    side: THREE.BackSide,
    depthTest: false,
    depthWrite: false,
  });
  const nightDome = new THREE.Mesh(new THREE.SphereGeometry(2.5, 16, 12), nightMat);
  nightDome.renderOrder = 2; // Sotto neve (renderOrder 4) e luci stella/palline (renderOrder 5)!
  nightDome.frustumCulled = false;
  nightDome.visible = false;
  scene.add(nightDome);

  // Salva colori e intensità originali di giorno
  const orig = {
    hemiIntensity: lights.hemi.intensity,
    hemiSky: lights.hemi.color.clone(),
    hemiGround: lights.hemi.groundColor.clone(),
    dirIntensity: lights.dirLight.intensity,
    dirColor: lights.dirLight.color.clone(),
    fillIntensity: lights.fillLight.intensity,
    rimIntensity: lights.rimLight.intensity,
  };
  const eveSkyCol = new THREE.Color(0xc8d8f8);
  const eveGroundCol = new THREE.Color(0x94a3c4);
  const eveDirCol = new THREE.Color(0xffe8c2);

  let nightLevel = 0;
  let elapsed = 0;
  const _camPos = new THREE.Vector3();

  let treeRig = null; // { parent, points, mat, starLight }
  const _v = new THREE.Vector3();
  const _localBox = new THREE.Box3();
  const _localSize = new THREE.Vector3();

  function attachToTree(treeEntry) {
    if (!treeEntry?.group) return;
    if (treeRig && treeRig.parent === treeEntry.group) return;

    const root = treeEntry.variantRoots?.[0];
    if (!root) return;

    treeEntry.group.updateWorldMatrix(true, true);
    const invGroup = new THREE.Matrix4().copy(treeEntry.group.matrixWorld).invert();
    _localBox.makeEmpty();

    // Campiona la superficie della mesh principale dell'albero (Mesh_0) per agganciare Z esatto
    const pts = [];
    let primaryMesh = null;
    root.traverse((obj) => {
      if (!obj.isMesh || !obj.visible) return;
      if (obj.material && obj.material.colorWrite === false) return;
      if (!primaryMesh || obj.name === "Mesh_0") primaryMesh = obj;
    });

    const scanObj = (obj) => {
      const posAttr = obj.geometry?.attributes?.position;
      if (!posAttr) return;
      const toGroup = new THREE.Matrix4().multiplyMatrices(invGroup, obj.matrixWorld);
      const step = Math.max(1, Math.floor(posAttr.count / 6000));
      for (let i = 0; i < posAttr.count; i += step) {
        _v.fromBufferAttribute(posAttr, i).applyMatrix4(toGroup);
        _localBox.expandByPoint(_v);
        pts.push({ x: _v.x, y: _v.y, z: _v.z });
      }
    };

    if (primaryMesh) scanObj(primaryMesh);
    else root.traverse((o) => { if (o.isMesh && o.visible) scanObj(o); });

    if (pts.length === 0) return;
    _localBox.getSize(_localSize);
    const minX = _localBox.min.x;
    const minY = _localBox.min.y;
    const w = Math.max(_localSize.x, 0.01);
    const h = Math.max(_localSize.y, 0.01);
    const frontFallbackZ = _localBox.max.z * 0.65;

    const count = TREE_ORNAMENTS.length;
    const posArr = new Float32Array(count * 3);
    const colArr = new Float32Array(count * 3);
    const sizeArr = new Float32Array(count);
    const phaseArr = new Float32Array(count);
    const isStarArr = new Float32Array(count);

    let starPos = new THREE.Vector3(minX + w * 0.515, minY + h * 0.935, frontFallbackZ);

    for (let i = 0; i < count; i++) {
      const orn = TREE_ORNAMENTS[i];
      const tx = minX + orn.u * w;
      const ty = minY + orn.v * h;

      // Trova il punto più frontale (max Z) reale dell'albero vicino a (tx, ty)
      let bestZ = -1e9;
      const searchR = Math.max(w, h) * 0.048;
      const searchRSq = searchR * searchR;
      for (let k = 0; k < pts.length; k++) {
        const dx = pts[k].x - tx;
        const dy = pts[k].y - ty;
        if (dx * dx + dy * dy <= searchRSq && pts[k].z > bestZ) {
          bestZ = pts[k].z;
        }
      }
      const tz = (bestZ > -1e8 ? bestZ : frontFallbackZ) + h * 0.018;

      posArr[i * 3] = tx;
      posArr[i * 3 + 1] = ty;
      posArr[i * 3 + 2] = tz;

      if (orn.kind === "star") {
        colArr[i * 3] = 1.00;
        colArr[i * 3 + 1] = 0.85;
        colArr[i * 3 + 2] = 0.28;
        sizeArr[i] = 0.095;
        phaseArr[i] = 0.0;
        isStarArr[i] = 1.0;
        starPos.set(tx, ty, tz + h * 0.04);
      } else if (orn.kind === "red") {
        colArr[i * 3] = 1.00;
        colArr[i * 3 + 1] = 0.22;
        colArr[i * 3 + 2] = 0.16;
        sizeArr[i] = 0.044;
        phaseArr[i] = i * 1.37;
        isStarArr[i] = 0.0;
      } else {
        // gold
        colArr[i * 3] = 1.00;
        colArr[i * 3 + 1] = 0.78;
        colArr[i * 3 + 2] = 0.20;
        sizeArr[i] = 0.042;
        phaseArr[i] = i * 1.73 + 0.5;
        isStarArr[i] = 0.0;
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(posArr, 3));
    geo.setAttribute("aColor", new THREE.BufferAttribute(colArr, 3));
    geo.setAttribute("aSize", new THREE.BufferAttribute(sizeArr, 1));
    geo.setAttribute("aPhase", new THREE.BufferAttribute(phaseArr, 1));
    geo.setAttribute("aIsStar", new THREE.BufferAttribute(isStarArr, 1));

    const mat = new THREE.ShaderMaterial({
      vertexShader: ORNAMENT_VERT,
      fragmentShader: ORNAMENT_FRAG,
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
    points.renderOrder = 5; // Sopra velo sera (2) e neve (4)!
    points.visible = false;
    treeEntry.group.add(points);

    // Luce calda morbida SOLO attorno alla stella in cima (senza sporcare i colori dei koala!)
    const starLight = new THREE.PointLight(0xffd778, 0, 1.8, 1.5);
    starLight.position.copy(starPos);
    treeEntry.group.add(starLight);

    treeRig = { parent: treeEntry.group, points, mat, starLight };
  }

  function update(dt, active, camera, treeEntry) {
    const safeDt = Math.min(dt, 0.05);
    elapsed += safeDt;

    const target = active ? 1.0 : 0.0;
    const speed = active ? 0.50 : 0.60;
    if (nightLevel < target) nightLevel = Math.min(target, nightLevel + safeDt * speed);
    else if (nightLevel > target) nightLevel = Math.max(target, nightLevel - safeDt * speed);

    if (treeEntry) attachToTree(treeEntry);

    // 1) Atmosfera Sera bilanciata:
    //    Velo sera dolce (~38%) + luci 3D mantenute alte (~88%) -> ZERO oggetti neri!
    const isNight = nightLevel > 0.002;
    nightDome.visible = isNight;
    if (isNight && camera) {
      camera.getWorldPosition(_camPos);
      nightDome.position.copy(_camPos);
      const s = nightLevel * nightLevel * (3 - 2 * nightLevel);
      nightMat.opacity = s * 0.38;

      lights.hemi.intensity = THREE.MathUtils.lerp(orig.hemiIntensity, orig.hemiIntensity * 0.88, s);
      lights.hemi.color.copy(orig.hemiSky).lerp(eveSkyCol, s * 0.45);
      lights.hemi.groundColor.copy(orig.hemiGround).lerp(eveGroundCol, s * 0.45);
      lights.dirLight.intensity = THREE.MathUtils.lerp(orig.dirIntensity, orig.dirIntensity * 0.88, s);
      lights.dirLight.color.copy(orig.dirColor).lerp(eveDirCol, s * 0.35);
      lights.fillLight.intensity = THREE.MathUtils.lerp(orig.fillIntensity, orig.fillIntensity * 0.86, s);
      lights.rimLight.intensity = THREE.MathUtils.lerp(orig.rimIntensity, orig.rimIntensity * 0.92, s);
    } else if (!isNight) {
      lights.hemi.intensity = orig.hemiIntensity;
      lights.hemi.color.copy(orig.hemiSky);
      lights.hemi.groundColor.copy(orig.hemiGround);
      lights.dirLight.intensity = orig.dirIntensity;
      lights.dirLight.color.copy(orig.dirColor);
      lights.fillLight.intensity = orig.fillIntensity;
      lights.rimLight.intensity = orig.rimIntensity;
    }

    // 2) Solo Stella dorata + 12 Palline vere illuminate sull'Albero Koala!
    if (treeRig) {
      const s = nightLevel * nightLevel * (3 - 2 * nightLevel);
      treeRig.points.visible = s > 0.005;
      treeRig.mat.uniforms.uTime.value = elapsed;
      treeRig.mat.uniforms.uIntensity.value = s;
      treeRig.starLight.intensity = s * 1.45 * (0.94 + 0.06 * Math.sin(elapsed * 2.2));
    }
  }

  return { update };
}

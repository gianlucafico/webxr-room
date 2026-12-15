import * as THREE from "three";

// ============================================================================
// Atmosfera Notte Compensata (velo 72% sul soggiorno luminoso)
// + Accensione 3D VOLUMETRICA (ShaderMaterial sferico/sfaccettato, mai piatto!):
//   - renderOrder 2: nightDome (velo blu-notte 72%)
//   - renderOrder 3: warmTreeOverlays (calda luce natalizia diffusa sui 7 Koala e rami)
//   - renderOrder 4: Neve bianca luminosa
//   - renderOrder 5: Star_3D (faccette 3D d'oro), Ornaments_Red_3D & Ornaments_Gold_3D
//                    (sfere di vetro 3D con shading sferico + riflesso cristallino!)
// ============================================================================

const ORNAMENT_3D_VERT = /* glsl */ `
  varying vec3 vNormalV;
  varying vec3 vViewPos;
  void main() {
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vViewPos = -mvPos.xyz;
    vNormalV = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const ORNAMENT_3D_FRAG = /* glsl */ `
  precision mediump float;
  uniform vec3 uColor;
  uniform vec3 uCoreColor;
  uniform float uIntensity;
  uniform float uIsStar;
  varying vec3 vNormalV;
  varying vec3 vViewPos;

  void main() {
    if (uIntensity <= 0.005) discard;
    vec3 N = normalize(vNormalV);
    vec3 V = normalize(vViewPos);
    vec3 L = normalize(vec3(0.38, 0.62, 0.72));
    vec3 H = normalize(L + V);

    float ndotv = clamp(dot(N, V), 0.0, 1.0);
    float ndotl = clamp(dot(N, L), 0.0, 1.0);

    if (uIsStar > 0.5) {
      // Stella 3D sfaccettata: contrasto netto tra le faccette + bordo dorato vivo
      float facet = 0.36 + 0.64 * ndotl;
      float spec = pow(clamp(dot(N, H), 0.0, 1.0), 28.0) * 0.45;
      vec3 col = uColor * facet + uCoreColor * spec;
      gl_FragColor = vec4(col * uIntensity, 1.0);
    } else {
      // Pallina di vetro 3D accesa dall'interno:
      // centro convesso luminoso -> bordi curvi più scuri e profondi -> riflesso vitreo nitido!
      float sphereGrad = pow(ndotv, 0.75) * (0.48 + 0.52 * ndotl);
      float innerGlow = pow(ndotv, 2.2) * 0.32;
      float glassSpec = pow(clamp(dot(N, H), 0.0, 1.0), 42.0) * 0.65;
      float rimGlass = pow(1.0 - ndotv, 3.2) * 0.22;

      vec3 col = uColor * (0.16 + 0.92 * sphereGrad)
               + uCoreColor * (innerGlow + glassSpec)
               + uColor * rimGlass;
      gl_FragColor = vec4(col * uIntensity, 1.0);
    }
  }
`;

export function createNightAndTreeLights(scene, lights) {
  const nightMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(0x040818),
    transparent: true,
    opacity: 0,
    side: THREE.BackSide,
    depthTest: false,
    depthWrite: false,
  });
  const nightDome = new THREE.Mesh(new THREE.SphereGeometry(2.5, 16, 12), nightMat);
  nightDome.renderOrder = 2;
  nightDome.frustumCulled = false;
  nightDome.visible = false;
  scene.add(nightDome);

  const orig = {
    hemiIntensity: lights.hemi.intensity,
    hemiSky: lights.hemi.color.clone(),
    hemiGround: lights.hemi.groundColor.clone(),
    dirIntensity: lights.dirLight.intensity,
    dirColor: lights.dirLight.color.clone(),
    fillIntensity: lights.fillLight.intensity,
    rimIntensity: lights.rimLight.intensity,
  };
  const nightTintSky = new THREE.Color(0xdbeafe);
  const nightTintDir = new THREE.Color(0xfff1d6);

  let nightLevel = 0;
  let elapsed = 0;
  const _camPos = new THREE.Vector3();

  let treeRig = null; // { root, warmItems, glowItems, starLight }

  function attachToTree(treeEntry) {
    const root = treeEntry?.variantRoots?.[0];
    if (!root) return;
    if (treeRig && treeRig.root === root) return;

    const warmItems = [];
    const glowItems = [];
    const meshes = [];

    root.traverse((obj) => {
      if (!obj.isMesh || !obj.visible) return;
      if (obj.material && obj.material.colorWrite === false) return;
      if (obj.userData?.isNightOverlay) return;
      meshes.push(obj);
    });

    for (const obj of meshes) {
      const name = obj.name || "";

      // Nuove mesh 3D perfette con ShaderMaterial VOLUMETRICO (mantiene al 100% la forma sferica/sfaccettata!)
      if (name === "Star_3D" || name === "Ornaments_Red_3D" || name === "Ornaments_Gold_3D") {
        const isStar = name === "Star_3D";
        const isRed = name === "Ornaments_Red_3D";
        const baseCol = isStar
          ? new THREE.Color(0xffc428)
          : (isRed ? new THREE.Color(0xee1612) : new THREE.Color(0xf6b21a));
        const coreCol = isStar
          ? new THREE.Color(0xfff4c2)
          : (isRed ? new THREE.Color(0xff9870) : new THREE.Color(0xfff0b5));
        const maxInt = isStar ? 0.92 : (isRed ? 1.05 : 0.98);

        const glowMat = new THREE.ShaderMaterial({
          vertexShader: ORNAMENT_3D_VERT,
          fragmentShader: ORNAMENT_3D_FRAG,
          uniforms: {
            uColor: { value: baseCol },
            uCoreColor: { value: coreCol },
            uIntensity: { value: 0 },
            uIsStar: { value: isStar ? 1.0 : 0.0 },
          },
          transparent: true,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          depthTest: true,
          polygonOffset: true,
          polygonOffsetFactor: -1.5,
          polygonOffsetUnits: -1.5,
          toneMapped: false,
        });
        const gm = new THREE.Mesh(obj.geometry, glowMat);
        gm.userData.isNightOverlay = true;
        gm.renderOrder = 5;
        gm.visible = false;
        obj.add(gm);
        glowItems.push({ mesh: gm, mat: glowMat, maxInt, phase: isStar ? 0.0 : (isRed ? 1.2 : 2.5) });
        continue;
      }

      if (name === "Ornaments_Caps_3D") continue;

      // Rami dell'albero (Mesh_0) e i 7 Koala: calda luce diffusa SOPRA il velo notte (renderOrder 3)
      const srcMat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
      if (!srcMat || !srcMat.map) continue;
      const isTreeBase = name === "Mesh_0";
      const warmMat = new THREE.MeshBasicMaterial({
        map: srcMat.map,
        color: new THREE.Color(isTreeBase ? 0xffcc90 : 0xffd9ad),
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        depthTest: true,
        polygonOffset: true,
        polygonOffsetFactor: -0.5,
        polygonOffsetUnits: -0.5,
        toneMapped: false,
      });
      const wm = new THREE.Mesh(obj.geometry, warmMat);
      wm.userData.isNightOverlay = true;
      wm.renderOrder = 3;
      wm.visible = false;
      obj.add(wm);
      warmItems.push({ mesh: wm, mat: warmMat, maxOp: isTreeBase ? 0.36 : 0.48 });
    }

    const starLight = new THREE.PointLight(0xffd26a, 0, 2.2, 1.4);
    starLight.position.set(0.003, 0.443, 0.16);
    root.add(starLight);

    treeRig = { root, warmItems, glowItems, starLight };
  }

  function update(dt, active, camera, treeEntry) {
    const safeDt = Math.min(dt, 0.05);
    elapsed += safeDt;

    const target = active ? 1.0 : 0.0;
    const speed = active ? 0.50 : 0.60;
    if (nightLevel < target) nightLevel = Math.min(target, nightLevel + safeDt * speed);
    else if (nightLevel > target) nightLevel = Math.max(target, nightLevel - safeDt * speed);

    if (treeEntry) attachToTree(treeEntry);

    const isNight = nightLevel > 0.002;
    nightDome.visible = isNight;
    if (isNight && camera) {
      camera.getWorldPosition(_camPos);
      nightDome.position.copy(_camPos);
      const s = nightLevel * nightLevel * (3 - 2 * nightLevel);
      nightMat.opacity = s * 0.72;

      lights.hemi.intensity = THREE.MathUtils.lerp(orig.hemiIntensity, orig.hemiIntensity * 1.30, s);
      lights.hemi.color.copy(orig.hemiSky).lerp(nightTintSky, s * 0.22);
      lights.hemi.groundColor.copy(orig.hemiGround);
      lights.dirLight.intensity = THREE.MathUtils.lerp(orig.dirIntensity, orig.dirIntensity * 1.26, s);
      lights.dirLight.color.copy(orig.dirColor).lerp(nightTintDir, s * 0.25);
      lights.fillLight.intensity = THREE.MathUtils.lerp(orig.fillIntensity, orig.fillIntensity * 1.28, s);
      lights.rimLight.intensity = THREE.MathUtils.lerp(orig.rimIntensity, orig.rimIntensity * 1.32, s);
    } else if (!isNight) {
      lights.hemi.intensity = orig.hemiIntensity;
      lights.hemi.color.copy(orig.hemiSky);
      lights.hemi.groundColor.copy(orig.hemiGround);
      lights.dirLight.intensity = orig.dirIntensity;
      lights.dirLight.color.copy(orig.dirColor);
      lights.fillLight.intensity = orig.fillIntensity;
      lights.rimLight.intensity = orig.rimIntensity;
    }

    if (treeRig) {
      const s = nightLevel * nightLevel * (3 - 2 * nightLevel);
      const vis = s > 0.005;
      const basePulse = 0.94 + 0.06 * Math.sin(elapsed * 2.0);

      for (let i = 0; i < treeRig.warmItems.length; i++) {
        const w = treeRig.warmItems[i];
        w.mesh.visible = vis;
        w.mat.opacity = s * w.maxOp * basePulse;
      }

      for (let i = 0; i < treeRig.glowItems.length; i++) {
        const g = treeRig.glowItems[i];
        g.mesh.visible = vis;
        const p = 0.91 + 0.09 * Math.sin(elapsed * 2.2 + g.phase);
        g.mat.uniforms.uIntensity.value = s * g.maxInt * p;
      }

      treeRig.starLight.intensity = s * 1.2 * basePulse;
    }
  }

  return { update };
}

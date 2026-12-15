import * as THREE from "three";

// ============================================================================
// Atmosfera Notte Compensata (velo 72% sul soggiorno luminoso)
// + Accensione 3D NATIVA sulle nuove mesh geometricamente perfette di albero_koala_v3.glb:
//   - renderOrder 2: nightDome (velo blu-notte 72%)
//   - renderOrder 3: warmTreeOverlays (calda luce natalizia diffusa sui 7 Koala e rami)
//   - renderOrder 4: Neve bianca luminosa
//   - renderOrder 5: Star_3D (oro caldo puro) + Ornaments_Red_3D (rosso rubino puro)
//                    + Ornaments_Gold_3D (oro caldo puro), tutti toneMapped: false!
// ============================================================================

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

      // Nuove mesh 3D perfette: Stella 3D, 15 Palline Rosse, 4 Palline Oro!
      if (name === "Star_3D" || name === "Ornaments_Red_3D" || name === "Ornaments_Gold_3D") {
        const isStar = name === "Star_3D";
        const isRed = name === "Ornaments_Red_3D";
        const colHex = isStar ? 0xffcb38 : (isRed ? 0xf51c16 : 0xffbe28);
        const maxOp = isStar ? 0.78 : (isRed ? 0.86 : 0.82);

        // Overlay luminoso puro SOPRA il velo notte (toneMapped: false -> zero rosa/sbiadito!)
        const glowMat = new THREE.MeshBasicMaterial({
          color: new THREE.Color(colHex),
          transparent: true,
          opacity: 0,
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
        glowItems.push({ mesh: gm, mat: glowMat, maxOp, phase: isStar ? 0.0 : (isRed ? 1.2 : 2.5) });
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
        g.mat.opacity = s * g.maxOp * p;
      }

      treeRig.starLight.intensity = s * 1.2 * basePulse;
    }
  }

  return { update };
}

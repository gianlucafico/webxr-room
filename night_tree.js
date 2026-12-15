import * as THREE from "three";

// ============================================================================
// Atmosfera Notte Compensata (velo 72% sul soggiorno luminoso)
// + Ordine di rendering WebGL perfetto SOPRA il velo notte (zero ingrigimento!):
//   - renderOrder 2: nightDome (velo blu-notte 72% su stanza reale + resto stanza)
//   - renderOrder 3: warmTreeOverlays (luce calda diffusa sui 7 Koala e rami, SOPRA il velo!)
//   - renderOrder 4: Neve bianca luminosa
//   - renderOrder 5: glowMesh (Stella oro puro + 19 Palline/Mele rosso rubino/oro, toneMapped: false!)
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
  nightDome.renderOrder = 2; // Sotto warmTreeOverlays (3), neve (4), stella/palline (5)!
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

  const texLoader = new THREE.TextureLoader();
  let emissiveTex = null;

  let nightLevel = 0;
  let elapsed = 0;
  const _camPos = new THREE.Vector3();

  let treeRig = null; // { root, glowMesh, glowMat, warmMeshes, warmMats, starLight }

  function attachToTree(treeEntry) {
    const root = treeEntry?.variantRoots?.[0];
    if (!root) return;
    if (treeRig && treeRig.root === root) return;

    let primaryMesh = null;
    const warmMeshes = [];
    const warmMats = [];
    const meshList = [];

    root.traverse((obj) => {
      if (!obj.isMesh || !obj.visible) return;
      if (obj.material && obj.material.colorWrite === false) return;
      if (obj.userData?.isNightOverlay) return;
      meshList.push(obj);
      if (!primaryMesh || obj.name === "Mesh_0") primaryMesh = obj;
    });
    if (!primaryMesh || !primaryMesh.geometry) return;

    // 1) Overlay caldo diffuso SOPRA nightDome (renderOrder 3) sui 7 koala e sui rami dell'albero:
    //    evita che il velo blu-notte (72%) ingrigisca i koala e dona loro il riflesso caldo di stella/palline!
    for (const obj of meshList) {
      const srcMat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
      if (!srcMat || !srcMat.map) continue;
      const isTreeBase = obj === primaryMesh;
      const warmMat = new THREE.MeshBasicMaterial({
        map: srcMat.map,
        color: new THREE.Color(isTreeBase ? 0xffc88a : 0xffd6a6),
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
      wm.renderOrder = 3; // Disegnato DOPO nightDome (2) -> i koala NON diventano mai grigi!
      wm.visible = false;
      obj.add(wm);
      warmMeshes.push(wm);
      warmMats.push({ mat: warmMat, maxOpacity: isTreeBase ? 0.34 : 0.46 });
    }

    // 2) Stella oro puro + 19 Palline/Mele rosso rubino/oro SOPRA tutto (renderOrder 5)!
    if (!emissiveTex) {
      emissiveTex = texLoader.load("./assets/albero_koala_emissive.png?v=2");
      emissiveTex.flipY = false;
      emissiveTex.colorSpace = THREE.SRGBColorSpace;
      emissiveTex.minFilter = THREE.LinearMipmapLinearFilter;
      emissiveTex.magFilter = THREE.LinearFilter;
    }

    const glowMat = new THREE.MeshBasicMaterial({
      map: emissiveTex,
      color: new THREE.Color(0xffffff),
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

    const glowMesh = new THREE.Mesh(primaryMesh.geometry, glowMat);
    glowMesh.userData.isNightOverlay = true;
    glowMesh.renderOrder = 5; // Sopra nightDome (2), koala warm (3) e neve (4)!
    glowMesh.visible = false;
    primaryMesh.add(glowMesh);

    const starLight = new THREE.PointLight(0xffd26a, 0, 2.0, 1.4);
    starLight.position.set(0.0020, 0.4346, 0.16);
    root.add(starLight);

    treeRig = { root, glowMesh, glowMat, warmMeshes, warmMats, starLight };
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
      const pulse = 0.93 + 0.07 * Math.sin(elapsed * 2.2);
      const vis = s > 0.005;

      // 1) Calda luce natalizia diffusa sui 7 Koala e sui rami (sopra il velo notte -> mai grigi!)
      for (let i = 0; i < treeRig.warmMeshes.length; i++) {
        treeRig.warmMeshes[i].visible = vis;
        treeRig.warmMats[i].mat.opacity = s * treeRig.warmMats[i].maxOpacity * pulse;
      }

      // 2) Stella oro puro + 19 Palline/Mele rosso rubino e oro vivo
      treeRig.glowMesh.visible = vis;
      treeRig.glowMat.opacity = s * 0.88 * pulse;
      treeRig.starLight.intensity = s * 1.15 * pulse;
    }
  }

  return { update };
}

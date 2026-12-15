import * as THREE from "three";

// ============================================================================
// Atmosfera Notte Compensata (velo 72% sul soggiorno luminoso + luci 3D a 130%)
// + Emissive Map 3D ESATTA sulla mesh dell'Albero Koala (Mesh_0):
//   si accendono DALL'INTERNO solo la Stella 3D vera e le 19 Palline/Mele 3D vere,
//   aderenti al 100% alla geometria da ogni angolazione (zero lucette galleggianti!).
// ============================================================================

export function createNightAndTreeLights(scene, lights) {
  // 1) Velo Blu-Notte (72% per scurire bene anche un soggiorno molto luminoso!)
  const nightMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(0x040818),
    transparent: true,
    opacity: 0,
    side: THREE.BackSide,
    depthTest: false,
    depthWrite: false,
  });
  const nightDome = new THREE.Mesh(new THREE.SphereGeometry(2.5, 16, 12), nightMat);
  nightDome.renderOrder = 2; // Sotto la neve (renderOrder 4)!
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

  let treeRig = null; // { root, treeMat, starLight }

  function attachToTree(treeEntry) {
    const root = treeEntry?.variantRoots?.[0];
    if (!root) return;
    if (treeRig && treeRig.root === root) return;

    // Trova la mesh principale dell'albero (Mesh_0, che contiene stella e tutte le palline/mele!)
    let primaryMesh = null;
    root.traverse((obj) => {
      if (!obj.isMesh || !obj.visible) return;
      if (obj.material && obj.material.colorWrite === false) return;
      if (!primaryMesh || obj.name === "Mesh_0") primaryMesh = obj;
    });
    if (!primaryMesh || !primaryMesh.material) return;

    if (!emissiveTex) {
      emissiveTex = texLoader.load("./assets/albero_koala_emissive.png?v=1");
      // Fondamentale per glTF: le UV della mesh usano flipY = false!
      emissiveTex.flipY = false;
      emissiveTex.colorSpace = THREE.SRGBColorSpace;
      emissiveTex.minFilter = THREE.LinearMipmapLinearFilter;
      emissiveTex.magFilter = THREE.LinearFilter;
    }

    const treeMat = primaryMesh.material;
    treeMat.emissive = new THREE.Color(0xffffff);
    treeMat.emissiveMap = emissiveTex;
    treeMat.emissiveIntensity = 0;
    treeMat.needsUpdate = true;

    // Morbida luce calda localizzata vicino alla stella in cima
    const starLight = new THREE.PointLight(0xffd778, 0, 1.8, 1.5);
    starLight.position.set(0.0020, 0.4346, 0.08);
    root.add(starLight);

    treeRig = { root, treeMat, starLight };
  }

  function update(dt, active, camera, treeEntry) {
    const safeDt = Math.min(dt, 0.05);
    elapsed += safeDt;

    const target = active ? 1.0 : 0.0;
    const speed = active ? 0.50 : 0.60;
    if (nightLevel < target) nightLevel = Math.min(target, nightLevel + safeDt * speed);
    else if (nightLevel > target) nightLevel = Math.max(target, nightLevel - safeDt * speed);

    if (treeEntry) attachToTree(treeEntry);

    // 1) Soggiorno più buio (velo 72%) + compensazione luci 3D a ~130% così gli oggetti virtuali restano leggibili!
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

    // 2) Accensione DALL'INTERNO della Stella 3D e delle 19 Palline/Mele 3D vere!
    if (treeRig) {
      const s = nightLevel * nightLevel * (3 - 2 * nightLevel);
      const pulse = 0.90 + 0.10 * Math.sin(elapsed * 2.3);
      treeRig.treeMat.emissiveIntensity = s * 3.6 * pulse;
      treeRig.starLight.intensity = s * 0.85 * pulse;
    }
  }

  return { update };
}

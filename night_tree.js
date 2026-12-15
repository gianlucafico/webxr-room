import * as THREE from "three";

// ============================================================================
// Atmosfera Notte Compensata (velo 72% sul soggiorno luminoso + luci 3D a 130%)
// + Mesh Additive Overlay ESATTA su Mesh_0 dell'Albero Koala (renderOrder 5,
//   sopra il velo blu-notte, toneMapped: false -> ZERO viraggio al rosa,
//   ZERO sbiadimento, rosso rubino e oro caldo puri incollati al 100% sulla mesh 3D!).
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
  nightDome.renderOrder = 2; // Sotto la neve (4) e sotto le luci dell'albero (5)!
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

  let treeRig = null; // { root, glowMesh, glowMat, starLight, midWarmLight, koalaMats }

  function attachToTree(treeEntry) {
    const root = treeEntry?.variantRoots?.[0];
    if (!root) return;
    if (treeRig && treeRig.root === root) return;

    let primaryMesh = null;
    const koalaMats = [];
    const seenMats = new Set();
    root.traverse((obj) => {
      if (!obj.isMesh || !obj.visible) return;
      if (obj.material && obj.material.colorWrite === false) return;
      if (!primaryMesh || obj.name === "Mesh_0") primaryMesh = obj;
      const matArr = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of matArr) {
        if (m && m.map && !seenMats.has(m)) {
          seenMats.add(m);
          // Usa la propria texture (m.map) come emissiveMap calda per schiarire naturalmente
          // koala e rami con la luce diffusa di stella/palline (mantenendo neri gli occhietti e le ombre!)
          m.emissive = new THREE.Color(0xffcfa0);
          m.emissiveMap = m.map;
          m.emissiveIntensity = 0;
          m.needsUpdate = true;
          koalaMats.push(m);
        }
      }
    });
    if (!primaryMesh || !primaryMesh.geometry) return;

    if (!emissiveTex) {
      emissiveTex = texLoader.load("./assets/albero_koala_emissive.png?v=2");
      emissiveTex.flipY = false;
      emissiveTex.colorSpace = THREE.SRGBColorSpace;
      emissiveTex.minFilter = THREE.LinearMipmapLinearFilter;
      emissiveTex.magFilter = THREE.LinearFilter;
    }

    // Clone esatto della geometria di Mesh_0 con AdditiveBlending + renderOrder 5 (SOPRA il velo notte!)
    // + toneMapped: false -> i colori rosso rubino e oro restano VIVI e PURI al 100%, mai rosa/sbiaditi!
    const glowMat = new THREE.MeshBasicMaterial({
      map: emissiveTex,
      color: new THREE.Color(0xffffff),
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: true,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
      toneMapped: false,
    });

    const glowMesh = new THREE.Mesh(primaryMesh.geometry, glowMat);
    glowMesh.renderOrder = 5; // Sopra nightDome (2) e neve (4)!
    glowMesh.visible = false;
    primaryMesh.add(glowMesh);

    // 2 luci calde diffuse sull'albero: oro caldo dalla stella + ambra-rosso caldo dalle palline sui koala!
    const starLight = new THREE.PointLight(0xffd26a, 0, 2.2, 1.4);
    starLight.position.set(0.0020, 0.4346, 0.16);
    root.add(starLight);

    const midWarmLight = new THREE.PointLight(0xffaa6e, 0, 2.4, 1.4);
    midWarmLight.position.set(0.0, -0.06, 0.34);
    root.add(midWarmLight);

    treeRig = { root, glowMesh, glowMat, starLight, midWarmLight, koalaMats };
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
      const pulse = 0.92 + 0.08 * Math.sin(elapsed * 2.2);
      treeRig.glowMesh.visible = s > 0.005;
      // Opacità calibrata (0.85) senza tone-mapping -> rosso rubino vivo e oro caldo puro (ZERO rosa/sbiadito!)
      treeRig.glowMat.opacity = s * 0.85 * pulse;
      treeRig.starLight.intensity = s * 1.55 * pulse;
      treeRig.midWarmLight.intensity = s * 2.15 * (0.94 + 0.06 * Math.cos(elapsed * 1.8));
      // Luce calda diffusa naturale sui 7 koala e sui rami (mantenendo intatti i contrasti e i neri!)
      for (let i = 0; i < treeRig.koalaMats.length; i++) {
        treeRig.koalaMats[i].emissiveIntensity = s * 0.52 * pulse;
      }
    }
  }

  return { update };
}

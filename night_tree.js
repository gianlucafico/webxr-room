import * as THREE from "three";

// ============================================================================
// Atmosfera Notte Compensata (velo 72% sul soggiorno luminoso)
// + Accensione 3D VOLUMETRICA sull'Albero Koala (Stella + 19 Palline + 7 Koala)
// + Freccia 3D Magica Dorata con scia di stelline che 3s dopo l'accensione
//   esce dall'Albero Koala e vola dolcemente fino al Segnaposto Regalo!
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
      float facet = 0.36 + 0.64 * ndotl;
      float spec = pow(clamp(dot(N, H), 0.0, 1.0), 28.0) * 0.45;
      vec3 col = uColor * facet + uCoreColor * spec;
      gl_FragColor = vec4(col * uIntensity, 1.0);
    } else {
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

const ARROW_VERT = /* glsl */ `
  varying vec3 vNormalV;
  varying vec3 vViewPos;
  void main() {
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vViewPos = -mvPos.xyz;
    vNormalV = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const ARROW_FRAG = /* glsl */ `
  precision mediump float;
  uniform float uAlpha;
  uniform float uTime;
  varying vec3 vNormalV;
  varying vec3 vViewPos;
  void main() {
    if (uAlpha <= 0.005) discard;
    vec3 N = normalize(vNormalV);
    vec3 V = normalize(vViewPos);
    vec3 L = normalize(vec3(0.4, 0.7, 0.75));
    vec3 H = normalize(L + V);

    float ndotv = clamp(dot(N, V), 0.0, 1.0);
    float ndotl = clamp(dot(N, L), 0.0, 1.0);
    float spec = pow(clamp(dot(N, H), 0.0, 1.0), 32.0);
    float rim = pow(1.0 - ndotv, 2.2);
    float pulse = 0.92 + 0.08 * sin(uTime * 3.2);

    vec3 goldDark = vec3(0.72, 0.36, 0.04);
    vec3 goldBright = vec3(1.00, 0.80, 0.22);
    vec3 cream = vec3(1.00, 0.97, 0.82);

    vec3 col = mix(goldDark, goldBright, 0.35 + 0.65 * ndotl) * pulse;
    col += cream * spec * 0.65 + goldBright * rim * 0.35;
    gl_FragColor = vec4(col, uAlpha);
  }
`;

const TRAIL_VERT = /* glsl */ `
  attribute float aSize;
  attribute float aAlpha;
  varying float vAlpha;
  void main() {
    vAlpha = aAlpha;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    float dist = max(0.25, -mvPos.z);
    gl_PointSize = clamp(aSize * (320.0 / dist), 2.0, 32.0);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const TRAIL_FRAG = /* glsl */ `
  precision mediump float;
  varying float vAlpha;
  void main() {
    if (vAlpha <= 0.01) discard;
    vec2 p = (gl_PointCoord - 0.5) * 2.0;
    float r = length(p);
    if (r > 1.0) discard;
    float core = smoothstep(0.45, 0.0, r);
    float star = max(
      exp(-abs(p.y) * 9.0) * smoothstep(1.0, 0.1, abs(p.x)),
      exp(-abs(p.x) * 9.0) * smoothstep(1.0, 0.1, abs(p.y))
    ) * 0.7;
    float glow = pow(smoothstep(1.0, 0.0, r), 1.9);
    vec3 col = mix(vec3(1.0, 0.76, 0.22), vec3(1.0, 0.98, 0.86), core);
    gl_FragColor = vec4(col, min((glow * 0.75 + core * 0.5 + star) * vAlpha, 0.96));
  }
`;

/**
 * Builds a sleek 3D golden arrow oriented along +Z (so lookAt points the tip!)
 */
function createMagicArrowRig(scene) {
  const arrowGroup = new THREE.Group();
  arrowGroup.visible = false;

  const arrowMat = new THREE.ShaderMaterial({
    vertexShader: ARROW_VERT,
    fragmentShader: ARROW_FRAG,
    uniforms: {
      uAlpha: { value: 0 },
      uTime: { value: 0 },
    },
    transparent: true,
    depthWrite: true,
    depthTest: true,
    toneMapped: false,
  });

  // Shaft along Z (-0.11 .. +0.02), pointing +Z
  const shaftGeo = new THREE.CylinderGeometry(0.016, 0.010, 0.13, 18);
  shaftGeo.rotateX(Math.PI / 2);
  const shaft = new THREE.Mesh(shaftGeo, arrowMat);
  shaft.position.set(0, 0, -0.045);
  shaft.renderOrder = 6;

  // Decorative collar ring at neck of arrowhead
  const ringGeo = new THREE.TorusGeometry(0.022, 0.005, 12, 24);
  const ring = new THREE.Mesh(ringGeo, arrowMat);
  ring.position.set(0, 0, 0.02);
  ring.renderOrder = 6;

  // Sleek conical arrowhead pointing +Z (+0.02 .. +0.12)
  const headGeo = new THREE.ConeGeometry(0.042, 0.105, 20);
  headGeo.rotateX(Math.PI / 2);
  const head = new THREE.Mesh(headGeo, arrowMat);
  head.position.set(0, 0, 0.072);
  head.renderOrder = 6;

  // Small tail finial sphere
  const tailGeo = new THREE.SphereGeometry(0.013, 14, 10);
  const tail = new THREE.Mesh(tailGeo, arrowMat);
  tail.position.set(0, 0, -0.112);
  tail.renderOrder = 6;

  arrowGroup.add(shaft, ring, head, tail);
  scene.add(arrowGroup);

  // Sparkle trail (55 golden magic sparkles!)
  const TRAIL_N = 55;
  const tPos = new Float32Array(TRAIL_N * 3);
  const tSize = new Float32Array(TRAIL_N);
  const tAlpha = new Float32Array(TRAIL_N);
  const particles = Array.from({ length: TRAIL_N }, () => ({
    active: false, age: 0, maxAge: 1.0, vx: 0, vy: 0, vz: 0, baseSize: 0.02,
  }));
  let cursor = 0;
  let emitAccum = 0;

  const trailGeo = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(tPos, 3);
  const sizeAttr = new THREE.BufferAttribute(tSize, 1);
  const alphaAttr = new THREE.BufferAttribute(tAlpha, 1);
  posAttr.setUsage(THREE.DynamicDrawUsage);
  sizeAttr.setUsage(THREE.DynamicDrawUsage);
  alphaAttr.setUsage(THREE.DynamicDrawUsage);
  trailGeo.setAttribute("position", posAttr);
  trailGeo.setAttribute("aSize", sizeAttr);
  trailGeo.setAttribute("aAlpha", alphaAttr);

  const trailMat = new THREE.ShaderMaterial({
    vertexShader: TRAIL_VERT,
    fragmentShader: TRAIL_FRAG,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
  const trailPoints = new THREE.Points(trailGeo, trailMat);
  trailPoints.frustumCulled = false;
  trailPoints.renderOrder = 6;
  trailPoints.visible = false;
  scene.add(trailPoints);

  function spawnSparkle(origin, spread = 0.04) {
    const idx = cursor;
    cursor = (cursor + 1) % TRAIL_N;
    const p = particles[idx];
    p.active = true;
    p.age = 0;
    p.maxAge = 0.75 + Math.random() * 0.7;
    p.baseSize = 0.015 + Math.random() * 0.022;
    p.vx = (Math.random() - 0.5) * 0.05;
    p.vy = -0.015 + Math.random() * 0.045;
    p.vz = (Math.random() - 0.5) * 0.05;
    tPos[idx * 3] = origin.x + (Math.random() - 0.5) * spread;
    tPos[idx * 3 + 1] = origin.y + (Math.random() - 0.5) * spread;
    tPos[idx * 3 + 2] = origin.z + (Math.random() - 0.5) * spread;
    tSize[idx] = p.baseSize;
    tAlpha[idx] = 0.95;
    trailPoints.visible = true;
  }

  let activeTimer = 0;
  let arrowAlpha = 0;
  let spinAngle = 0;
  let startedFlight = false;
  const startPos = new THREE.Vector3();
  const ctrlPos = new THREE.Vector3();
  const hoverPos = new THREE.Vector3();
  const curPos = new THREE.Vector3();
  const nextPos = new THREE.Vector3();
  const _tailWorld = new THREE.Vector3();
  const _lookQuat = new THREE.Quaternion();
  const _downQuat = new THREE.Quaternion();
  const _spinQuat = new THREE.Quaternion();
  const _tmpMat = new THREE.Matrix4();
  const _up = new THREE.Vector3(0, 1, 0);
  const _downTarget = new THREE.Vector3();
  const _localZ = new THREE.Vector3(0, 0, 1);

  const DELAY_SEC = 25.0;    // Esce 25 secondi dopo che si accende l'albero/notte!
  const FLIGHT_SEC = 13.0;   // Volo lento ed emozionante di 13 secondi fino al regalo!

  function evalBezier(t, out) {
    const u = 1.0 - t;
    out.set(
      u * u * startPos.x + 2 * u * t * ctrlPos.x + t * t * hoverPos.x,
      u * u * startPos.y + 2 * u * t * ctrlPos.y + t * t * hoverPos.y,
      u * u * startPos.z + 2 * u * t * ctrlPos.z + t * t * hoverPos.z
    );
    return out;
  }

  function update(dt, elapsed, isNightActive, treeEntry, giftEntry) {
    arrowMat.uniforms.uTime.value = elapsed;

    if (isNightActive && giftEntry?.group) {
      activeTimer += dt;
      if (activeTimer >= DELAY_SEC) {
        if (!startedFlight) {
          startedFlight = true;
          if (treeEntry?.group) {
            treeEntry.group.getWorldPosition(startPos);
            startPos.y += 0.12;
          } else {
            giftEntry.group.getWorldPosition(startPos);
            startPos.y += 0.9;
          }
          giftEntry.group.getWorldPosition(hoverPos);
          hoverPos.y += 0.25; // Fluttua 25 cm sopra il segnaposto del regalo!

          // Punto di controllo ad arco morbido in alto
          ctrlPos.lerpVectors(startPos, hoverPos, 0.5);
          ctrlPos.y = Math.max(startPos.y, hoverPos.y) + 0.38;
        } else {
          // Segue sempre la posizione del segnaposto anche se lo sposti mentre provi!
          giftEntry.group.getWorldPosition(hoverPos);
          hoverPos.y += 0.25;
        }

        const flightT = Math.min(1.0, (activeTimer - DELAY_SEC) / FLIGHT_SEC);
        // Smoothstep morbido (parte piano, scorre dolce, rallenta arrivando sul regalo!)
        const eased = flightT * flightT * (3.0 - 2.0 * flightT);

        arrowAlpha = Math.min(1.0, arrowAlpha + dt * 2.2);
        arrowGroup.visible = true;
        arrowMat.uniforms.uAlpha.value = arrowAlpha;
        const sc = 0.25 + 0.75 * Math.min(1.0, (activeTimer - DELAY_SEC) / 0.55);
        arrowGroup.scale.setScalar(sc);

        if (flightT < 1.0) {
          evalBezier(eased, curPos);
          evalBezier(Math.min(1.0, eased + 0.025), nextPos);
          arrowGroup.position.copy(curPos);

          // Orienta la punta (+Z) lungo la traiettoria di volo!
          if (curPos.distanceToSquared(nextPos) > 1e-6) {
            _tmpMat.lookAt(nextPos, curPos, _up);
            _lookQuat.setFromRotationMatrix(_tmpMat);
            arrowGroup.quaternion.slerp(_lookQuat, Math.min(1.0, dt * 8.0));
          }
        } else {
          // Arrivata sul regalo: fluttua dolcemente su/giù puntando DRITTO VERSO IL BASSO!
          const bob = Math.sin(elapsed * 3.0) * 0.035;
          arrowGroup.position.set(hoverPos.x, hoverPos.y + bob, hoverPos.z);

          _downTarget.set(hoverPos.x, hoverPos.y - 1.0, hoverPos.z);
          _tmpMat.lookAt(_downTarget, arrowGroup.position, new THREE.Vector3(0, 0, 1));
          _downQuat.setFromRotationMatrix(_tmpMat);
          spinAngle += dt * 1.4;
          _spinQuat.setFromAxisAngle(_localZ, spinAngle);
          _downQuat.multiply(_spinQuat);
          arrowGroup.quaternion.slerp(_downQuat, Math.min(1.0, dt * 5.0));
        }

        // Emetti stelline dorate dalla coda della freccia
        emitAccum += dt * (flightT < 1.0 ? 28.0 : 12.0);
        while (emitAccum >= 1.0) {
          emitAccum -= 1.0;
          _tailWorld.set(0, 0, flightT < 1.0 ? -0.11 : 0.04).applyMatrix4(arrowGroup.matrixWorld);
          spawnSparkle(_tailWorld, flightT < 1.0 ? 0.04 : 0.14);
        }
      }
    } else {
      activeTimer = 0;
      startedFlight = false;
      if (arrowAlpha > 0) {
        arrowAlpha = Math.max(0, arrowAlpha - dt * 1.8);
        arrowMat.uniforms.uAlpha.value = arrowAlpha;
        if (arrowAlpha <= 0.005) arrowGroup.visible = false;
      }
    }

    // Aggiorna le stelline della scia
    let anySpark = false;
    for (let i = 0; i < TRAIL_N; i++) {
      const p = particles[i];
      if (!p.active) continue;
      p.age += dt;
      if (p.age >= p.maxAge) {
        p.active = false;
        tAlpha[i] = 0;
      } else {
        tPos[i * 3] += p.vx * dt;
        tPos[i * 3 + 1] += p.vy * dt;
        tPos[i * 3 + 2] += p.vz * dt;
        const life = 1.0 - p.age / p.maxAge;
        tAlpha[i] = life * 0.92;
        tSize[i] = p.baseSize * (0.4 + 0.6 * life);
        anySpark = true;
      }
    }
    if (trailPoints.visible) {
      posAttr.needsUpdate = true;
      sizeAttr.needsUpdate = true;
      alphaAttr.needsUpdate = true;
      if (!anySpark && !arrowGroup.visible) trailPoints.visible = false;
    }
  }

  return { update };
}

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
  const magicArrow = createMagicArrowRig(scene);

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

  function update(dt, active, camera, treeEntry, giftEntry = null) {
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

    // Freccia 3D magica verso il Segnaposto Regalo (parte 3s dopo l'accensione dell'albero!)
    magicArrow.update(safeDt, elapsed, active, treeEntry, giftEntry);
  }

  return { update };
}

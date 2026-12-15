import * as THREE from "three";

// ============================================================================
// Neve 3D Continua dalle Plafoniere (1 sola draw call THREE.Points!)
// - Pool A (1.400 fiocchi): cadono SEMPRE in flusso continuo (zero buchi / zero ondate!)
// - Pool B (1.200 fiocchi): singoli fiocchi nitidi posati sulle superfici (zero chiazze!)
// - Collisione ESATTA (rotazione corretta!) sui box viola + heightmap 3D + pavimento
// ============================================================================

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
    gl_PointSize = clamp(aSize * (295.0 / dist), 1.6, 26.0);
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

    // Mix naturale tra fiocco soffice delicato e cristallo a 6 punte
    float ang = atan(p.y, p.x);
    float star = 0.5 + 0.5 * cos(ang * 6.0);
    float crystalMask = mix(1.0, 0.74 + 0.26 * pow(star, 2.0), step(0.42, vSeed));
    float soft = smoothstep(1.0, 0.12, r / crystalMask);
    float core = smoothstep(0.55, 0.0, r);
    float alpha = (pow(soft, 1.55) * 0.82 + core * 0.35) * vAlpha;
    if (alpha <= 0.01) discard;

    vec3 col = mix(vec3(0.88, 0.94, 1.0), vec3(1.0, 1.0, 1.0), core);
    gl_FragColor = vec4(col, min(alpha, 0.95));
  }
`;

export function createSkylightAndSnow(scene) {
  const group = new THREE.Group();
  group.position.set(0, 2.45, -0.75);
  group.visible = false;

  const hitMesh = new THREE.Mesh(
    new THREE.BoxGeometry(0.1, 0.05, 0.1),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, colorWrite: false })
  );
  hitMesh.visible = false;
  group.add(hitMesh);
  scene.add(group);

  // Pool A = 1.400 fiocchi sempre in caduta continua
  // Pool B = 1.200 fiocchi posati nitidi (ring buffer, zero chiazze)
  const FALL_COUNT = 1400;
  const LAND_COUNT = 1200;
  const TOTAL_COUNT = FALL_COUNT + LAND_COUNT;

  const positions = new Float32Array(TOTAL_COUNT * 3);
  const sizes = new Float32Array(TOTAL_COUNT);
  const alphas = new Float32Array(TOTAL_COUNT);
  const rots = new Float32Array(TOTAL_COUNT);
  const seeds = new Float32Array(TOTAL_COUNT);

  const falling = new Array(FALL_COUNT);
  for (let i = 0; i < FALL_COUNT; i++) {
    const sz = 0.011 + Math.random() * 0.019;
    falling[i] = {
      active: false,
      vy: 0.19 + sz * 5.8 + Math.random() * 0.12,
      baseSize: sz,
      phase: Math.random() * Math.PI * 2,
      driftAmp: 0.05 + Math.random() * 0.085,
      driftFreq: 0.5 + Math.random() * 0.75,
      rotSpeed: (Math.random() - 0.5) * 2.2,
      spreadVx: 0,
      spreadVz: 0,
      spawnY: 2.45,
      age: 0,
    };
    alphas[i] = 0;
    sizes[i] = sz;
    rots[i] = Math.random() * Math.PI * 2;
    seeds[i] = Math.random();
  }

  const landedSlots = new Array(LAND_COUNT);
  for (let j = 0; j < LAND_COUNT; j++) {
    const idx = FALL_COUNT + j;
    landedSlots[j] = { active: false, age: 0, maxAge: 14, baseSize: 0.015 };
    alphas[idx] = 0;
    sizes[idx] = 0.015;
    rots[idx] = Math.random() * Math.PI * 2;
    seeds[idx] = Math.random();
  }
  let landCursor = 0;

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
  snowPoints.renderOrder = 4;
  scene.add(snowPoints);

  let enabled = false;
  let scaleFactor = 1.0;
  let hasManualPose = false;
  let elapsed = 0;

  function placeLandedFlake(x, y, z, baseSize, rot, seed) {
    const slotIdx = landCursor;
    landCursor = (landCursor + 1) % LAND_COUNT;
    const pIdx = FALL_COUNT + slotIdx;
    const slot = landedSlots[slotIdx];

    positions[pIdx * 3] = x;
    positions[pIdx * 3 + 1] = y;
    positions[pIdx * 3 + 2] = z;
    sizes[pIdx] = baseSize * 0.90;
    alphas[pIdx] = 0.88;
    rots[pIdx] = rot;
    seeds[pIdx] = seed;

    slot.active = true;
    slot.age = 0;
    slot.maxAge = 10 + Math.random() * 8; // 10-18s posato pulito, poi svanisce
    slot.baseSize = baseSize * 0.90;
  }

  function spawnFlake(i, emitters = [], staggerDist = 0) {
    const f = falling[i];
    let sx, sy, sz;

    if (emitters && emitters.length > 0) {
      const em = emitters[i % emitters.length];
      const w = em.dims[0];
      const h = em.dims[1];
      const d = em.dims[2];
      const lx = (Math.random() - 0.5) * w;
      const lz = (Math.random() - 0.5) * d;
      // Local -> World rotation around Y in Three.js: x' = x*c + z*s, z' = -x*s + z*c
      const c = Math.cos(em.rotY);
      const s = Math.sin(em.rotY);
      sx = em.pos.x + lx * c + lz * s;
      sz = em.pos.z - lx * s + lz * c;
      sy = em.pos.y - h * 0.5;

      const outAng = Math.random() * Math.PI * 2;
      const outSpd = Math.pow(Math.random(), 0.65) * 0.42;
      f.spreadVx = Math.cos(outAng) * outSpd;
      f.spreadVz = Math.sin(outAng) * outSpd;
    } else {
      const span = 1.6 * scaleFactor;
      sx = group.position.x + (Math.random() - 0.5) * span;
      sy = group.position.y;
      sz = group.position.z + (Math.random() - 0.5) * span;
      const outAng = Math.random() * Math.PI * 2;
      const outSpd = Math.random() * 0.25;
      f.spreadVx = Math.cos(outAng) * outSpd;
      f.spreadVz = Math.sin(outAng) * outSpd;
    }

    f.spawnY = sy;
    f.age = 0;
    f.active = true;
    f.vy = 0.19 + f.baseSize * 5.8 + Math.random() * 0.12;

    positions[i * 3] = sx;
    // All'accensione distribuisce la partenza in modo uniforme su tutta la colonna (flusso subito continuo!)
    positions[i * 3 + 1] = staggerDist > 0 ? sy + Math.random() * staggerDist : sy;
    positions[i * 3 + 2] = sz;
    sizes[i] = f.baseSize;
    alphas[i] = 0;
  }

  function setEnabled(on, roomPlanes = [], emitters = []) {
    enabled = Boolean(on);
    if (enabled) {
      snowPoints.visible = true;
      for (let i = 0; i < FALL_COUNT; i++) {
        if (!falling[i].active) {
          // Stagger uniforme su 2.4m così i 1.400 fiocchi formano subito una colonna continua senza buchi!
          spawnFlake(i, emitters, 2.4);
        }
      }
    }
  }

  function setScale(sf) {
    scaleFactor = Math.max(0.45, Math.min(3.2, sf));
  }

  function update(dt, roomPlanes, isSelected, isLocked, snowZones = [], emitters = []) {
    const safeDt = Math.min(dt, 0.05);
    elapsed += safeDt;

    if (!snowPoints.visible) return;

    let floorY = 0.005;
    if (roomPlanes && roomPlanes.length) {
      const floorPl = roomPlanes.find((p) => p.semanticLabel === "floor");
      if (floorPl) floorY = floorPl.pos.y + 0.004;
    }

    let anyAlive = false;
    const gustX = Math.sin(elapsed * 0.25) * 0.035;
    const gustZ = Math.cos(elapsed * 0.21) * 0.028;

    // 1) Pool A: fiocchi in caduta continua (appena atterrano depositano in Pool B e ripartono subito!)
    for (let i = 0; i < FALL_COUNT; i++) {
      const f = falling[i];
      if (!f.active) {
        if (enabled) {
          spawnFlake(i, emitters, 0);
          anyAlive = true;
        }
        continue;
      }

      const idx = i * 3;
      let fx = positions[idx];
      let fy = positions[idx + 1];
      let fz = positions[idx + 2];

      const prevY = fy;
      fy -= f.vy * safeDt;

      // In attesa sopra la plafoniera per distribuzione uniforme del flusso iniziale
      if (fy > f.spawnY) {
        if (!enabled) {
          f.active = false;
          alphas[i] = 0;
        } else {
          positions[idx + 1] = fy;
          alphas[i] = 0;
          anyAlive = true;
        }
        continue;
      }

      f.age += safeDt;
      const spreadDecay = Math.exp(-f.age * 0.28);
      fx += (f.spreadVx * spreadDecay + gustX + Math.sin(elapsed * f.driftFreq + f.phase) * f.driftAmp) * safeDt;
      fz += (f.spreadVz * spreadDecay + gustZ + Math.cos(elapsed * f.driftFreq * 0.83 + f.phase) * f.driftAmp) * safeDt;
      rots[i] += f.rotSpeed * safeDt;

      const fadeIn = Math.min(1.0, (f.spawnY - fy) / 0.22);
      alphas[i] = fadeIn * 0.92;

      // Controlla atterraggio SOLO sui box viola (con trasformazione World->Local ESATTA!) + pavimento
      let landed = false;
      let landY = fy;
      if (fy < f.spawnY - 0.10 && snowZones && snowZones.length) {
        for (let s = 0; s < snowZones.length; s++) {
          const sz = snowZones[s];
          const w = sz.dims[0];
          const hBox = sz.dims[1];
          const d = sz.dims[2];
          // World -> Local inverse of Three.js rotationY(rotY):
          // lx = dx*cos(rotY) - dz*sin(rotY), lz = dx*sin(rotY) + dz*cos(rotY)
          const c = Math.cos(sz.rotY);
          const sn = Math.sin(sz.rotY);

          if (sz.heightMap) {
            const minY = sz.pos.y - hBox * 0.5;
            const maxY = sz.pos.y + hBox * 0.5;
            if (prevY < minY - 0.04 || fy > maxY + 0.04) continue;
            const dx = fx - sz.pos.x;
            const dz = fz - sz.pos.z;
            const lx = dx * c - dz * sn;
            const lz = dx * sn + dz * c;
            if (Math.abs(lx) <= w * 0.5 && Math.abs(lz) <= d * 0.5) {
              const g = sz.grid;
              const gx = Math.min(g - 1, Math.max(0, Math.floor((lx / w + 0.5) * g)));
              const gz = Math.min(g - 1, Math.max(0, Math.floor((lz / d + 0.5) * g)));
              const surfaceY = sz.heightMap[gx + gz * g];
              if (surfaceY > -1e5 && prevY >= surfaceY - 0.045 && fy <= surfaceY) {
                landY = surfaceY + 0.004;
                landed = true;
                break;
              }
            }
          } else {
            const topY = sz.pos.y + hBox * 0.5 + 0.004;
            if (prevY >= topY - 0.045 && fy <= topY) {
              const dx = fx - sz.pos.x;
              const dz = fz - sz.pos.z;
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

      if (!landed && fy <= floorY) {
        landY = floorY;
        landed = true;
      }

      if (landed) {
        // Deposita nel Pool B (fiocco fermo nitido) e fai RIPARTIRE SUBITO il fiocco dalla plafoniera!
        placeLandedFlake(fx, landY, fz, f.baseSize, rots[i], seeds[i]);
        if (enabled) {
          spawnFlake(i, emitters, 0);
          anyAlive = true;
        } else {
          f.active = false;
          alphas[i] = 0;
        }
      } else {
        positions[idx] = fx;
        positions[idx + 1] = fy;
        positions[idx + 2] = fz;
        anyAlive = true;
      }
    }

    // 2) Pool B: aggiornamento dolce dei fiocchi posati
    for (let j = 0; j < LAND_COUNT; j++) {
      const slot = landedSlots[j];
      if (!slot.active) continue;
      const pIdx = FALL_COUNT + j;
      slot.age += enabled ? safeDt : safeDt * 4.5;
      if (slot.age >= slot.maxAge) {
        slot.active = false;
        alphas[pIdx] = 0;
      } else {
        const meltWindow = 2.5;
        if (slot.age > slot.maxAge - meltWindow) {
          const t = (slot.maxAge - slot.age) / meltWindow;
          alphas[pIdx] = 0.88 * t;
          sizes[pIdx] = slot.baseSize * (0.45 + 0.55 * t);
        } else {
          alphas[pIdx] = 0.88;
        }
        anyAlive = true;
      }
    }

    posAttr.needsUpdate = true;
    sizeAttr.needsUpdate = true;
    alphaAttr.needsUpdate = true;
    rotAttr.needsUpdate = true;
    seedAttr.needsUpdate = true;

    if (!enabled && !anyAlive) {
      snowPoints.visible = false;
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
      group.position.set(0, 2.45, -0.75);
      group.rotation.set(0, 0, 0);
      setScale(1.0);
    },
    update,
  };
}

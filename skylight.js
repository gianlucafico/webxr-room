import * as THREE from "three";

// ============================================================================
// Neve 3D Realistica dalle Plafoniere (senza cielo, senza chiazze!)
// - 1.100 fiocchi cristallini/soffici in 1 sola draw call (THREE.Points)
// - Nascono dai rettangoli Plafoniera (azzurri) e si diffondono a cono su tutto il soggiorno
// - Si posano puliti come singoli fiocchi su box viola (e heightmap 3D oggetti!), piani Quest 3 e pavimento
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
  // Gruppo anchor compatibile con salvataggio/layout esistenti (nessun cielo visibile!)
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

  // ==========================================================================
  // 1.100 fiocchi singoli in 1 sola draw call: cadono dalle plafoniere, si diffondono
  // nel soggiorno e si posano puliti sugli oggetti (zero chiazze!)
  // ==========================================================================
  const FLAKE_COUNT = 1100;
  const positions = new Float32Array(FLAKE_COUNT * 3);
  const sizes = new Float32Array(FLAKE_COUNT);
  const alphas = new Float32Array(FLAKE_COUNT);
  const rots = new Float32Array(FLAKE_COUNT);
  const seeds = new Float32Array(FLAKE_COUNT);

  const flakes = new Array(FLAKE_COUNT);
  for (let i = 0; i < FLAKE_COUNT; i++) {
    const sz = 0.011 + Math.random() * 0.018;
    flakes[i] = {
      state: 0,       // 0 = inactive, 1 = falling, 2 = landed cleanly, 3 = melting
      vy: 0.16 + sz * 5.5 + Math.random() * 0.11,
      baseSize: sz,
      phase: Math.random() * Math.PI * 2,
      driftAmp: 0.045 + Math.random() * 0.08,
      driftFreq: 0.5 + Math.random() * 0.75,
      rotSpeed: (Math.random() - 0.5) * 2.0,
      spreadVx: 0,
      spreadVz: 0,
      spawnY: 2.45,
      age: 0,
      landTimer: 0,
      maxLand: 12 + Math.random() * 11, // Resta posato 12-23s come singolo fiocco nitido
      meltT: 0,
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

  let enabled = false;
  let scaleFactor = 1.0;
  let hasManualPose = false;
  let elapsed = 0;

  const _testPt = new THREE.Vector3();
  const _horizPlanes = [];

  function spawnFlake(i, emitters = [], staggerAbove = false) {
    const f = flakes[i];
    let sx, sy, sz;

    if (emitters && emitters.length > 0) {
      // Distribuisce equamente i fiocchi tra le plafoniere piazzate dall'utente
      const em = emitters[i % emitters.length];
      const w = em.dims[0];
      const h = em.dims[1];
      const d = em.dims[2];
      // Posizione locale casuale sulla superficie della plafoniera
      const lx = (Math.random() - 0.5) * w;
      const lz = (Math.random() - 0.5) * d;
      const c = Math.cos(em.rotY);
      const sn = Math.sin(em.rotY);
      sx = em.pos.x + lx * c + lz * sn;
      sz = em.pos.z - lx * sn + lz * c;
      sy = em.pos.y - h * 0.5;

      // Diffusione ampia a cono morbido verso l'esterno così copre tutto il soggiorno!
      const outAng = Math.random() * Math.PI * 2;
      const outSpd = Math.pow(Math.random(), 0.65) * 0.42; // raggio diffusione ~1.2-2.2m scendendo!
      f.spreadVx = Math.cos(outAng) * outSpd;
      f.spreadVz = Math.sin(outAng) * outSpd;
    } else {
      // Fallback se non ci sono ancora plafoniere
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
    f.state = 1;
    f.landTimer = 0;
    f.meltT = 0;
    f.vy = 0.16 + f.baseSize * 5.5 + Math.random() * 0.11;

    positions[i * 3] = sx;
    positions[i * 3 + 1] = staggerAbove ? sy + Math.random() * 1.9 : sy;
    positions[i * 3 + 2] = sz;
    sizes[i] = f.baseSize;
    alphas[i] = 0;
  }

  function setEnabled(on, roomPlanes = [], emitters = []) {
    enabled = Boolean(on);
    if (enabled) {
      snowPoints.visible = true;
      for (let i = 0; i < FLAKE_COUNT; i++) {
        if (flakes[i].state === 0) {
          spawnFlake(i, emitters, true);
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

    // Piani orizzontali Quest 3 (escluso soffitto)
    _horizPlanes.length = 0;
    const maxEmitterY = (emitters && emitters.length)
      ? Math.max(...emitters.map((e) => e.pos.y))
      : group.position.y;

    if (roomPlanes && roomPlanes.length) {
      for (let p = 0; p < roomPlanes.length; p++) {
        const pl = roomPlanes[p];
        if (pl.orientation !== "horizontal") continue;
        if (pl.semanticLabel === "ceiling") continue;
        if (pl.pos.y >= maxEmitterY - 0.25) continue;
        if (pl.normal && pl.normal.y < 0.5) continue;
        _horizPlanes.push(pl);
      }
      if (_horizPlanes.length > 1) {
        _horizPlanes.sort((a, b) => b.pos.y - a.pos.y);
      }
    }

    let anyAlive = false;
    const gustX = Math.sin(elapsed * 0.25) * 0.035;
    const gustZ = Math.cos(elapsed * 0.21) * 0.028;

    for (let i = 0; i < FLAKE_COUNT; i++) {
      const f = flakes[i];
      if (f.state === 0) {
        if (enabled) {
          spawnFlake(i, emitters, false);
          anyAlive = true;
        }
        continue;
      }

      const idx = i * 3;
      let fx = positions[idx];
      let fy = positions[idx + 1];
      let fz = positions[idx + 2];

      if (f.state === 1) {
        const prevY = fy;
        fy -= f.vy * safeDt;

        // Finché è ancora in attesa sopra la plafoniera (partenza sfalsata), resta invisibile
        if (fy > f.spawnY) {
          positions[idx + 1] = fy;
          alphas[i] = 0;
          anyAlive = true;
          continue;
        }

        f.age += safeDt;
        // La spinta di diffusione laterale è più viva appena esce dalla plafoniera e poi si addolcisce!
        const spreadDecay = Math.exp(-f.age * 0.28);
        fx += (f.spreadVx * spreadDecay + gustX + Math.sin(elapsed * f.driftFreq + f.phase) * f.driftAmp) * safeDt;
        fz += (f.spreadVz * spreadDecay + gustZ + Math.cos(elapsed * f.driftFreq * 0.83 + f.phase) * f.driftAmp) * safeDt;
        rots[i] += f.rotSpeed * safeDt;

        const fadeIn = Math.min(1.0, (f.spawnY - fy) / 0.22);
        alphas[i] = fadeIn * 0.92;

        // Controlla atterraggio sui box viola "Posa Neve" (inclusa heightmap 3D su oggetti!)
        let landed = false;
        let landY = fy;
        if (fy < f.spawnY - 0.12 && snowZones && snowZones.length) {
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
                  landY = surfaceY + 0.004;
                  landed = true;
                  break;
                }
              }
            } else {
              const topY = sz.pos.y + hBox * 0.5 + 0.004;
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

        // Controlla atterraggio sui piani reali Quest 3 e sul pavimento
        if (!landed && fy < f.spawnY - 0.12) {
          for (let p = 0; p < _horizPlanes.length; p++) {
            const pl = _horizPlanes[p];
            const py = pl.pos.y + 0.004;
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
          if (!landed && fy <= 0.005) {
            landY = 0.005;
            landed = true;
          }
        }

        if (landed) {
          fy = landY;
          f.state = 2;
          f.landTimer = 0;
          alphas[i] = 0.88;
          sizes[i] = f.baseSize * 0.92;
        }

        positions[idx] = fx;
        positions[idx + 1] = fy;
        positions[idx + 2] = fz;
        anyAlive = true;
      } else if (f.state === 2) {
        // Posato pulito come singolo fiocco sulla superficie / oggetto!
        f.landTimer += safeDt;
        if (f.landTimer >= f.maxLand || !enabled) {
          f.state = 3;
          f.meltT = 0;
        }
        anyAlive = true;
      } else if (f.state === 3) {
        // Scioglimento leggero
        f.meltT += safeDt * 0.6;
        if (f.meltT >= 1.0) {
          if (enabled) {
            spawnFlake(i, emitters, false);
            anyAlive = true;
          } else {
            f.state = 0;
            alphas[i] = 0;
          }
        } else {
          alphas[i] = (1.0 - f.meltT) * 0.85;
          sizes[i] = f.baseSize * (1.0 - f.meltT * 0.55);
          anyAlive = true;
        }
      }
    }

    posAttr.needsUpdate = true;
    sizeAttr.needsUpdate = true;
    alphaAttr.needsUpdate = true;
    rotAttr.needsUpdate = true;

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

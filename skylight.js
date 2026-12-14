import * as THREE from "three";

// ============================================================================
// Lucernario Magico 3D (Cielo con Parallasse Stereoscopica) + Neve sulle Superfici Quest 3
// ============================================================================

const SKY_VERT = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorldPos;
  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const SKY_FRAG = /* glsl */ `
  precision highp float;
  uniform float uTime;
  uniform float uOpen;
  uniform float uShowBorder;
  varying vec2 vUv;
  varying vec3 vWorldPos;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.52;
    mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
    for (int i = 0; i < 4; i++) {
      v += a * noise(p);
      p = rot * p * 2.03 + vec2(17.1, 31.7);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    if (uOpen <= 0.002) discard;

    // Direzione raggio 3D reale da ciascun occhio Quest 3 verso il cielo -> vera profondità stereoscopica!
    vec3 ray = normalize(vWorldPos - cameraPosition);
    float upY = max(ray.y, 0.14);
    vec2 skyProj = ray.xz / upY;

    // Gradiente cielo invernale crepuscolare profondo e accogliente
    float zenith = clamp(ray.y, 0.0, 1.0);
    vec3 colHorizon = vec3(0.20, 0.36, 0.56);
    vec3 colMid     = vec3(0.09, 0.19, 0.36);
    vec3 colZenith  = vec3(0.04, 0.09, 0.21);
    vec3 sky = mix(colHorizon, colMid, smoothstep(0.05, 0.48, zenith));
    sky = mix(sky, colZenith, smoothstep(0.42, 0.96, zenith));

    // Alone morbido lunare invernale in alto
    vec3 moonDir = normalize(vec3(0.28, 0.88, -0.36));
    float moonDot = max(dot(ray, moonDir), 0.0);
    sky += vec3(0.55, 0.68, 0.88) * pow(moonDot, 12.0) * 0.38;
    sky += vec3(0.92, 0.96, 1.00) * smoothstep(0.9965, 0.9992, moonDot) * 0.85;

    // Stelle delicate scintillanti nello strato infinito
    vec2 starGrid = skyProj * 18.0;
    vec2 sid = floor(starGrid);
    vec2 sf = fract(starGrid) - 0.5;
    float sh = hash21(sid);
    if (sh > 0.92) {
      float dist = length(sf - (vec2(fract(sh * 31.7), fract(sh * 83.3)) - 0.5) * 0.55);
      float twinkle = 0.62 + 0.38 * sin(uTime * (2.2 + sh * 4.0) + sh * 40.0);
      float star = smoothstep(0.09, 0.0, dist) * twinkle * smoothstep(0.25, 0.75, zenith);
      sky += vec3(0.86, 0.93, 1.0) * star * 0.85;
    }

    // 3 strati di nuvole invernali a quote diverse (vera parallasse 3D camminando sotto!)
    // Strato alto (velature morbide)
    vec2 uvHigh = skyProj * 0.42 + vec2(uTime * 0.012, uTime * 0.005);
    float cHigh = smoothstep(0.46, 0.82, fbm(uvHigh));
    sky = mix(sky, vec3(0.46, 0.58, 0.74), cHigh * 0.42);

    // Strato medio (nuvole invernali soffici illuminate dalla luna)
    vec2 uvMid = skyProj * 0.75 + vec2(uTime * 0.022, -uTime * 0.008);
    float nMid = fbm(uvMid);
    float cMid = smoothstep(0.44, 0.78, nMid);
    float cMidLight = smoothstep(0.50, 0.85, fbm(uvMid + vec2(0.08, -0.06)));
    vec3 cloudMidCol = mix(vec3(0.32, 0.43, 0.58), vec3(0.76, 0.84, 0.93), 0.35 + 0.65 * cMidLight);
    sky = mix(sky, cloudMidCol, cMid * 0.74);

    // Strato basso (banchi di nebbia/nuvole vicini da cui nasce la neve!)
    vec2 uvLow = skyProj * 1.25 + vec2(uTime * 0.036, uTime * 0.011);
    float nLow = fbm(uvLow);
    float cLow = smoothstep(0.54, 0.86, nLow);
    vec3 cloudLowCol = mix(vec3(0.48, 0.58, 0.72), vec3(0.86, 0.91, 0.97), nLow);
    sky = mix(sky, cloudLowCol, cLow * 0.55);

    // Maschera bordi organica sfumata (apertura magica del soffitto, zero spigoli finti!)
    vec2 centered = (vUv - 0.5) * 2.0; // -1 .. +1
    // Distanza rettangolo stondato (squircle) + leggera nuvolosità organica sui bordi
    vec2 q = abs(centered);
    float boxDist = max(q.x, q.y);
    float cornerBlend = mix(boxDist, length(q) * 0.82, 0.25);
    float edgeNoise = (fbm(vUv * 5.5 + vec2(uTime * 0.04, -uTime * 0.02)) - 0.5) * 0.14;
    float radius = mix(0.0, 1.02, uOpen);
    float alpha = 1.0 - smoothstep(radius - 0.22, radius, cornerBlend + edgeNoise);

    // Sottile guida azzurra visibile SOLO mentre posizioni/ridimensioni il lucernario (sparisce col lucchetto!)
    if (uShowBorder > 0.01) {
      float borderBand = smoothstep(0.92, 0.96, boxDist) * (1.0 - smoothstep(0.985, 1.0, boxDist));
      sky = mix(sky, vec3(0.48, 0.84, 1.0), borderBand * 0.65 * uShowBorder);
      alpha = max(alpha, borderBand * 0.55 * uShowBorder * uOpen);
    }

    if (alpha < 0.005) discard;
    gl_FragColor = vec4(sky, alpha * smoothstep(0.0, 0.25, uOpen));
  }
`;

const SNOW_VERT = /* glsl */ `
  attribute float aSize;
  attribute float aAlpha;
  varying float vAlpha;
  void main() {
    vAlpha = aAlpha;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    float dist = max(0.25, -mvPos.z);
    gl_PointSize = clamp(aSize * (290.0 / dist), 1.5, 28.0);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const SNOW_FRAG = /* glsl */ `
  precision mediump float;
  varying float vAlpha;
  void main() {
    if (vAlpha <= 0.01) discard;
    vec2 p = gl_PointCoord - 0.5;
    float r = length(p) * 2.0;
    if (r > 1.0) discard;
    // Fiocco soffice con centro brillante e alone morbido
    float core = smoothstep(1.0, 0.15, r);
    float glow = pow(core, 1.65);
    gl_FragColor = vec4(0.95, 0.98, 1.0, glow * vAlpha);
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
  const BASE_SIZE = 2.2; // 2.2m x 2.2m di default (scalabile fino a ~6.6m!)

  const group = new THREE.Group();
  group.position.set(0, 2.55, -0.75);
  group.visible = false;

  const skyMat = new THREE.ShaderMaterial({
    vertexShader: SKY_VERT,
    fragmentShader: SKY_FRAG,
    uniforms: {
      uTime: { value: 0 },
      uOpen: { value: 0 },
      uShowBorder: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  // Piano orizzontale rivolto verso il basso (visibile guardando il soffitto da dentro la stanza!)
  const skyGeo = new THREE.PlaneGeometry(BASE_SIZE, BASE_SIZE);
  const skyMesh = new THREE.Mesh(skyGeo, skyMat);
  skyMesh.rotation.x = Math.PI / 2;
  skyMesh.renderOrder = 1;
  group.add(skyMesh);

  // Hitbox leggera (12 triangoli) per puntare, afferrare o spostare il lucernario sul soffitto
  const hitMesh = new THREE.Mesh(
    new THREE.BoxGeometry(BASE_SIZE, 0.08, BASE_SIZE),
    new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0,
      depthWrite: false,
      colorWrite: false,
    })
  );
  hitMesh.userData = { action: "grabSkylight" };
  hitMesh.visible = false;
  group.add(hitMesh);

  scene.add(group);

  // ==========================================================================
  // Sistema Neve 3D (550 fiocchi leggeri in 1 draw call con collisione piani Quest 3!)
  // ==========================================================================
  const FLAKE_COUNT = 550;
  const positions = new Float32Array(FLAKE_COUNT * 3);
  const sizes = new Float32Array(FLAKE_COUNT);
  const alphas = new Float32Array(FLAKE_COUNT);

  const flakes = new Array(FLAKE_COUNT);
  for (let i = 0; i < FLAKE_COUNT; i++) {
    flakes[i] = {
      state: 0,      // 0 = inactive/respawn, 1 = falling, 2 = landed on real surface, 3 = melting
      vy: 0.24 + Math.random() * 0.20,
      baseSize: 0.016 + Math.random() * 0.018,
      phase: Math.random() * Math.PI * 2,
      driftAmp: 0.06 + Math.random() * 0.09,
      driftFreq: 0.6 + Math.random() * 0.8,
      landTimer: 0,
      maxLand: 7 + Math.random() * 7,
      meltT: 0,
    };
    alphas[i] = 0;
    sizes[i] = flakes[i].baseSize;
  }

  const snowGeo = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(positions, 3);
  const sizeAttr = new THREE.BufferAttribute(sizes, 1);
  const alphaAttr = new THREE.BufferAttribute(alphas, 1);
  posAttr.setUsage(THREE.DynamicDrawUsage);
  sizeAttr.setUsage(THREE.DynamicDrawUsage);
  alphaAttr.setUsage(THREE.DynamicDrawUsage);
  snowGeo.setAttribute("position", posAttr);
  snowGeo.setAttribute("aSize", sizeAttr);
  snowGeo.setAttribute("aAlpha", alphaAttr);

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
  snowPoints.renderOrder = 2;
  scene.add(snowPoints);

  let enabled = false;
  let openProgress = 0;
  let scaleFactor = 1.0;
  let hasManualPose = false;
  let autoSnappedCeiling = false;
  let elapsed = 0;

  const _local = new THREE.Vector3();
  const _world = new THREE.Vector3();
  const _testPt = new THREE.Vector3();
  const _horizPlanes = [];

  function spawnFlake(i, prefillHeight = false) {
    const f = flakes[i];
    // Genera il fiocco dentro l'area sfumata del lucernario (82% dell'area così nasce dal cielo aperto!)
    const halfSpan = BASE_SIZE * 0.41;
    const lx = (Math.random() * 2 - 1) * halfSpan;
    const lz = (Math.random() * 2 - 1) * halfSpan;
    _local.set(lx, -0.02, lz);
    // Applica scala, rotazione e posizione mondo del lucernario
    _world.copy(_local).multiplyScalar(scaleFactor);
    _world.applyAxisAngle(new THREE.Vector3(0, 1, 0), group.rotation.y);
    _world.add(group.position);

    positions[i * 3] = _world.x;
    positions[i * 3 + 1] = prefillHeight
      ? Math.max(0.08, _world.y - Math.random() * Math.max(0.5, _world.y - 0.15))
      : _world.y;
    positions[i * 3 + 2] = _world.z;

    f.state = 1;
    f.landTimer = 0;
    f.meltT = 0;
    f.vy = 0.22 + Math.random() * 0.19;
    sizes[i] = f.baseSize;
    alphas[i] = prefillHeight ? 0.85 : 0.05;
  }

  function setEnabled(on, roomPlanes = []) {
    enabled = Boolean(on);
    if (enabled) {
      group.visible = true;
      hitMesh.visible = true;
      snowPoints.visible = true;
      // Al primo avvio (se l'utente non lo ha mai spostato), aggancia in automatico al soffitto Quest 3!
      if (!hasManualPose && !autoSnappedCeiling && roomPlanes && roomPlanes.length) {
        let ceiling = roomPlanes.find((p) => p.semanticLabel === "ceiling");
        if (!ceiling) {
          const high = roomPlanes.filter((p) => p.orientation === "horizontal" && p.pos.y > 2.05);
          if (high.length) {
            high.sort((a, b) => b.pos.y - a.pos.y);
            ceiling = high[0];
          }
        }
        if (ceiling) {
          group.position.set(ceiling.pos.x, ceiling.pos.y - 0.015, ceiling.pos.z);
          autoSnappedCeiling = true;
        }
      }
      // Pre-inizializza delicatamente i fiocchi pronti a cadere
      for (let i = 0; i < FLAKE_COUNT; i++) {
        if (flakes[i].state === 0) {
          spawnFlake(i, false);
          // Sfalsa l'altezza iniziale sopra il lucernario così partono gradualmente
          positions[i * 3 + 1] = group.position.y - 0.02 + Math.random() * 1.8;
          alphas[i] = 0;
        }
      }
    } else {
      hitMesh.visible = false;
    }
  }

  function setScale(sf) {
    scaleFactor = Math.max(0.45, Math.min(3.2, sf));
    group.scale.set(scaleFactor, 1, scaleFactor);
  }

  function update(dt, roomPlanes, isSelected, isLocked, snowZones = []) {
    const safeDt = Math.min(dt, 0.05);
    elapsed += safeDt;

    // Apertura/chiusura fluida del lucernario (~2.8 secondi)
    const targetOpen = enabled ? 1.0 : 0.0;
    const rate = enabled ? 0.38 : 0.65;
    if (openProgress < targetOpen) openProgress = Math.min(targetOpen, openProgress + safeDt * rate);
    else if (openProgress > targetOpen) openProgress = Math.max(targetOpen, openProgress - safeDt * rate);

    skyMat.uniforms.uTime.value = elapsed;
    skyMat.uniforms.uOpen.value = openProgress;
    skyMat.uniforms.uShowBorder.value = (isSelected && !isLocked && enabled) ? 1.0 : 0.0;

    if (!enabled && openProgress <= 0.002) {
      group.visible = false;
      hitMesh.visible = false;
    }

    if (!snowPoints.visible) return;

    // Raccogli piani orizzontali reali Quest 3 su cui la neve può appoggiarsi (tavoli, mensole, divani, pavimento!)
    _horizPlanes.length = 0;
    const skyY = group.position.y;
    if (roomPlanes && roomPlanes.length) {
      for (let p = 0; p < roomPlanes.length; p++) {
        const pl = roomPlanes[p];
        if (pl.orientation !== "horizontal") continue;
        if (pl.semanticLabel === "ceiling") continue;
        if (pl.pos.y >= skyY - 0.25) continue;
        // Ignora superfici rivolte verso il basso (es. fondo di un tavolo)
        if (pl.normal && pl.normal.y < 0.5) continue;
        _horizPlanes.push(pl);
      }
      // Ordina dal più alto al più basso (così il tavolo blocca la neve prima del pavimento!)
      if (_horizPlanes.length > 1) {
        _horizPlanes.sort((a, b) => b.pos.y - a.pos.y);
      }
    }

    let anyAlive = false;
    const spawnAllowed = enabled && openProgress > 0.22;

    for (let i = 0; i < FLAKE_COUNT; i++) {
      const f = flakes[i];
      if (f.state === 0) {
        if (spawnAllowed) {
          spawnFlake(i, false);
          anyAlive = true;
        }
        continue;
      }

      const idx = i * 3;
      let fx = positions[idx];
      let fy = positions[idx + 1];
      let fz = positions[idx + 2];

      if (f.state === 1) {
        // Caduta morbida con ondeggio naturale del vento
        const prevY = fy;
        fy -= f.vy * safeDt;
        fx += Math.sin(elapsed * f.driftFreq + f.phase) * f.driftAmp * safeDt;
        fz += Math.cos(elapsed * f.driftFreq * 0.83 + f.phase) * f.driftAmp * safeDt;

        // Solo quando scende sotto il soffitto diventa visibile
        if (fy > skyY - 0.01) {
          alphas[i] = 0;
        } else {
          const fadeIn = Math.min(1.0, (skyY - fy) / 0.25);
          alphas[i] = fadeIn * 0.92 * Math.max(0.25, openProgress);
        }

        // Controlla atterraggio sulle superfici viola "Posa Neve" (divani, tavoli, mensole custom)
        let landed = false;
        if (fy < skyY - 0.15 && snowZones && snowZones.length) {
          for (let s = 0; s < snowZones.length; s++) {
            const sz = snowZones[s];
            const topY = sz.pos.y + sz.dims[1] * 0.5 + 0.005;
            if (prevY >= topY - 0.03 && fy <= topY) {
              const dx = fx - sz.pos.x;
              const dz = fz - sz.pos.z;
              const c = Math.cos(-sz.rotY);
              const sn = Math.sin(-sz.rotY);
              const lx = dx * c - dz * sn;
              const lz = dx * sn + dz * c;
              if (Math.abs(lx) <= sz.dims[0] * 0.5 && Math.abs(lz) <= sz.dims[2] * 0.5) {
                fy = topY;
                f.state = 2;
                f.landTimer = 0;
                alphas[i] = 0.92;
                sizes[i] = f.baseSize * 0.95;
                landed = true;
                break;
              }
            }
          }
        }
        // Controlla atterraggio sulle superfici reali Quest 3 (tavolo, mensole, divano, pavimento!)
        if (!landed && fy < skyY - 0.15) {
          for (let p = 0; p < _horizPlanes.length; p++) {
            const pl = _horizPlanes[p];
            const py = pl.pos.y + 0.005;
            if (prevY >= py - 0.02 && fy <= py) {
              // Controlla se (fx, fz) cade dentro il poligono reale del piano!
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
                fy = py;
                f.state = 2;
                f.landTimer = 0;
                alphas[i] = 0.90;
                sizes[i] = f.baseSize * 0.95;
                landed = true;
                break;
              }
            }
          }
          // Fallback pavimento base (y = 0.006) se fuori dai piani mappati o su tablet
          if (!landed && fy <= 0.006) {
            fy = 0.006;
            f.state = 2;
            f.landTimer = 0;
            alphas[i] = 0.85;
            sizes[i] = f.baseSize * 0.9;
          }
        }

        positions[idx] = fx;
        positions[idx + 1] = fy;
        positions[idx + 2] = fz;
        anyAlive = true;
      } else if (f.state === 2) {
        // Appoggiato fermo sulla superficie reale (tavolo/mensola/pavimento)!
        f.landTimer += safeDt;
        if (f.landTimer >= f.maxLand || !enabled) {
          f.state = 3;
          f.meltT = 0;
        }
        anyAlive = true;
      } else if (f.state === 3) {
        // Scioglimento dolce sul tavolo/pavimento
        f.meltT += safeDt * 0.65;
        if (f.meltT >= 1.0) {
          if (spawnAllowed) {
            spawnFlake(i, false);
            anyAlive = true;
          } else {
            f.state = 0;
            alphas[i] = 0;
          }
        } else {
          alphas[i] = (1.0 - f.meltT) * 0.85;
          sizes[i] = f.baseSize * (1.0 - f.meltT * 0.6);
          anyAlive = true;
        }
      }
    }

    posAttr.needsUpdate = true;
    sizeAttr.needsUpdate = true;
    alphaAttr.needsUpdate = true;

    if (!enabled && !anyAlive && openProgress <= 0.002) {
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
      autoSnappedCeiling = false;
      group.position.set(0, 2.55, -0.75);
      group.rotation.set(0, 0, 0);
      setScale(1.0);
    },
    update,
  };
}

import * as THREE from "three";

// ============================================================================
// Atmosfera Notte Compensata (velo 62% sul soggiorno luminoso + luci 3D a 110%
// così gli oggetti virtuali restano visibili e mai neri!)
// + Illuminazione CHIRURGICA su Stella + tutte le 19 Palline/Mele reali di albero_koala_v3.glb
//   agganciate direttamente alle coordinate 3D native (x, y, z) di Mesh_0!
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
    float tw = 0.80 + 0.20 * sin(uTime * (1.8 + mod(aPhase, 1.6)) + aPhase * 6.2831);
    float glint = pow(max(0.0, sin(uTime * 1.25 + aPhase * 9.3)), 10.0) * 0.35;
    vTwinkle = (tw + glint) * uIntensity;

    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    float dist = max(0.25, -mvPos.z);
    float pulseScale = aIsStar > 0.5 ? (0.94 + 0.12 * sin(uTime * 2.2)) : (0.92 + 0.16 * tw);
    gl_PointSize = clamp(aSize * pulseScale * (350.0 / dist), 7.0, 96.0);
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
      // Stella dorata in cima: oro caldo morbido (non sparato sul bianco!)
      float core = smoothstep(0.38, 0.0, r);
      float halo = pow(smoothstep(1.0, 0.0, r), 2.1);
      float rayX = exp(-abs(p.y) * 10.0) * smoothstep(0.95, 0.1, abs(p.x));
      float rayY = exp(-abs(p.x) * 10.0) * smoothstep(0.95, 0.1, abs(p.y));
      vec2 d = vec2(p.x + p.y, p.x - p.y) * 0.7071;
      float diag = (exp(-abs(d.y) * 12.5) * smoothstep(0.80, 0.1, abs(d.x))
                  + exp(-abs(d.x) * 12.5) * smoothstep(0.80, 0.1, abs(d.y))) * 0.50;
      float rays = max(max(rayX, rayY), diag) * 0.50;
      vec3 col = mix(vColor, vec3(1.0, 0.96, 0.78), core * 0.65);
      float alpha = (halo * 0.62 + core * 0.45 + rays) * min(1.0, vTwinkle);
      gl_FragColor = vec4(col * 0.95, min(alpha, 0.88));
    } else {
      // Pallina/mela accesa PIENA su tutta la sfera (glow ricco e avvolgente!)
      float body = smoothstep(0.92, 0.18, r);
      float core = smoothstep(0.55, 0.0, r);
      float halo = pow(smoothstep(1.0, 0.0, r), 1.45);
      vec3 col = mix(vColor * 1.20, vec3(1.0, 0.94, 0.76), core * 0.45);
      float alpha = (body * 0.65 + halo * 0.55 + core * 0.30) * min(1.0, vTwinkle);
      gl_FragColor = vec4(col, min(alpha, 0.94));
    }
  }
`;

// Coordinate 3D NATIVE esatte (x, y, z) estratte direttamente dai vertici di Mesh_0 di albero_koala_v3.glb!
// Agganciate direttamente a root -> 0.0 mm di errore in X, Y e Z!
const EXACT_TREE_LIGHTS = [
  // Stella dorata in cima (esattamente sul centro della stella, z = 0.011 + 0.005!)
  { x:  0.0020, y:  0.4346, z: 0.016, kind: "star" },

  // Le 15 Palline / Mele ROSSE vere rilevate sulla mesh 3D
  { x:  0.0970, y:  0.2517, z: 0.020, kind: "red" },
  { x: -0.1662, y:  0.1047, z: 0.025, kind: "red" },
  { x: -0.1138, y:  0.0977, z: 0.018, kind: "red" },
  { x: -0.1112, y: -0.0696, z: 0.021, kind: "red" },
  { x: -0.1595, y: -0.0728, z: 0.018, kind: "red" },
  { x: -0.2610, y: -0.1100, z: 0.018, kind: "red" },
  { x:  0.1694, y: -0.1415, z: 0.014, kind: "red" },
  { x:  0.2211, y: -0.1670, z: 0.015, kind: "red" },
  { x: -0.2651, y: -0.2013, z: 0.029, kind: "red" },
  { x: -0.1530, y: -0.1987, z: 0.026, kind: "red" },
  { x:  0.2850, y: -0.2326, z: 0.018, kind: "red" },
  { x:  0.1291, y: -0.2693, z: 0.016, kind: "red" },
  { x: -0.2972, y: -0.3415, z: 0.021, kind: "red" },
  { x: -0.3279, y: -0.4683, z: 0.028, kind: "red" },
  { x:  0.3154, y: -0.4479, z: 0.029, kind: "red" },

  // Le 4 Palline ORO / GIALLE vere rilevate sulla mesh 3D
  { x:  0.1673, y:  0.1314, z: 0.022, kind: "gold" },
  { x:  0.2219, y: -0.2955, z: 0.021, kind: "gold" },
  { x:  0.2880, y: -0.3231, z: 0.020, kind: "gold" },
  { x: -0.2962, y: -0.4150, z: 0.016, kind: "gold" },
];

export function createNightAndTreeLights(scene, lights) {
  // 1) Velo Notte profondo (62% blu-notte per scurire bene anche un soggiorno luminoso!)
  const nightMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(0x04091a),
    transparent: true,
    opacity: 0,
    side: THREE.BackSide,
    depthTest: false,
    depthWrite: false,
  });
  const nightDome = new THREE.Mesh(new THREE.SphereGeometry(2.5, 16, 12), nightMat);
  nightDome.renderOrder = 2; // Sotto neve (renderOrder 4) e stella/palline (renderOrder 5)!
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

  let treeRig = null; // { root, points, mat, starLight }

  function attachToTree(treeEntry) {
    const root = treeEntry?.variantRoots?.[0];
    if (!root) return;
    if (treeRig && treeRig.root === root) return;

    const count = EXACT_TREE_LIGHTS.length;
    const posArr = new Float32Array(count * 3);
    const colArr = new Float32Array(count * 3);
    const sizeArr = new Float32Array(count);
    const phaseArr = new Float32Array(count);
    const isStarArr = new Float32Array(count);

    for (let i = 0; i < count; i++) {
      const it = EXACT_TREE_LIGHTS[i];
      posArr[i * 3] = it.x;
      posArr[i * 3 + 1] = it.y;
      // Palline posizionate esattamente a filo frontale (+0.008) così il glow copre tutta la sfera senza venire tagliato!
      posArr[i * 3 + 2] = it.kind === "star" ? it.z : (it.z + 0.008);

      if (it.kind === "star") {
        colArr[i * 3] = 1.00;
        colArr[i * 3 + 1] = 0.82;
        colArr[i * 3 + 2] = 0.24;
        sizeArr[i] = 0.068;
        phaseArr[i] = 0.0;
        isStarArr[i] = 1.0;
      } else if (it.kind === "red") {
        colArr[i * 3] = 1.00;
        colArr[i * 3 + 1] = 0.18;
        colArr[i * 3 + 2] = 0.12;
        sizeArr[i] = 0.078;
        phaseArr[i] = i * 1.37;
        isStarArr[i] = 0.0;
      } else {
        colArr[i * 3] = 1.00;
        colArr[i * 3 + 1] = 0.76;
        colArr[i * 3 + 2] = 0.18;
        sizeArr[i] = 0.074;
        phaseArr[i] = i * 1.73 + 0.4;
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
    points.renderOrder = 5; // Sopra velo notte (2) e neve (4)!
    points.visible = false;
    root.add(points);

    // Luce calda morbida centrata esattamente sulla stella
    const starLight = new THREE.PointLight(0xffd778, 0, 1.9, 1.4);
    starLight.position.set(0.0020, 0.4346, 0.055);
    root.add(starLight);

    treeRig = { root, points, mat, starLight };
  }

  function update(dt, active, camera, treeEntry) {
    const safeDt = Math.min(dt, 0.05);
    elapsed += safeDt;

    const target = active ? 1.0 : 0.0;
    const speed = active ? 0.50 : 0.60;
    if (nightLevel < target) nightLevel = Math.min(target, nightLevel + safeDt * speed);
    else if (nightLevel > target) nightLevel = Math.max(target, nightLevel - safeDt * speed);

    if (treeEntry) attachToTree(treeEntry);

    // 1) Soggiorno leggermente più buio (velo 70%) + compensazione luci 3D a ~126% così gli oggetti virtuali NON diventano mai neri!
    const isNight = nightLevel > 0.002;
    nightDome.visible = isNight;
    if (isNight && camera) {
      camera.getWorldPosition(_camPos);
      nightDome.position.copy(_camPos);
      const s = nightLevel * nightLevel * (3 - 2 * nightLevel);
      nightMat.opacity = s * 0.70;

      lights.hemi.intensity = THREE.MathUtils.lerp(orig.hemiIntensity, orig.hemiIntensity * 1.26, s);
      lights.hemi.color.copy(orig.hemiSky).lerp(nightTintSky, s * 0.25);
      lights.hemi.groundColor.copy(orig.hemiGround);
      lights.dirLight.intensity = THREE.MathUtils.lerp(orig.dirIntensity, orig.dirIntensity * 1.22, s);
      lights.dirLight.color.copy(orig.dirColor).lerp(nightTintDir, s * 0.25);
      lights.fillLight.intensity = THREE.MathUtils.lerp(orig.fillIntensity, orig.fillIntensity * 1.25, s);
      lights.rimLight.intensity = THREE.MathUtils.lerp(orig.rimIntensity, orig.rimIntensity * 1.30, s);
    } else if (!isNight) {
      lights.hemi.intensity = orig.hemiIntensity;
      lights.hemi.color.copy(orig.hemiSky);
      lights.hemi.groundColor.copy(orig.hemiGround);
      lights.dirLight.intensity = orig.dirIntensity;
      lights.dirLight.color.copy(orig.dirColor);
      lights.fillLight.intensity = orig.fillIntensity;
      lights.rimLight.intensity = orig.rimIntensity;
    }

    // 2) Stella (calda morbida) + tutte le 19 Palline/Mele piene dell'Albero Koala
    if (treeRig) {
      const s = nightLevel * nightLevel * (3 - 2 * nightLevel);
      treeRig.points.visible = s > 0.005;
      treeRig.mat.uniforms.uTime.value = elapsed;
      treeRig.mat.uniforms.uIntensity.value = s;
      treeRig.starLight.intensity = s * 0.95 * (0.94 + 0.06 * Math.sin(elapsed * 2.2));
    }
  }

  return { update };
}

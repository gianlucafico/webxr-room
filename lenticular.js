import * as THREE from "three";

const VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vLocalPos;
  varying vec3 vLocalCam;

  void main() {
    vUv = uv;
    vLocalPos = position;
    // Per-eye camera position in local space -> used for TRUE stereo 3D depth parallax!
    vLocalCam = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform sampler2D uTex0;
  uniform sampler2D uTex1;
  uniform sampler2D uTex2;
  uniform sampler2D uTex3;

  uniform sampler2D uDepth0;
  uniform sampler2D uDepth1;
  uniform sampler2D uDepth2;
  uniform sampler2D uDepth3;

  uniform vec3 uHeadLocal;
  uniform float uHasHead;
  uniform float uParallax;
  uniform float uMaxAngle;
  uniform float uMetallic;
  uniform float uTime;

  varying vec2 vUv;
  varying vec3 vLocalPos;
  varying vec3 vLocalCam;

  vec4 sampleColor(int idx, vec2 uv) {
    if (idx == 0) return texture2D(uTex0, uv);
    if (idx == 1) return texture2D(uTex1, uv);
    if (idx == 2) return texture2D(uTex2, uv);
    return texture2D(uTex3, uv);
  }

  float rawDepth(int idx, vec2 uv) {
    if (idx == 0) return texture2D(uDepth0, uv).r;
    if (idx == 1) return texture2D(uDepth1, uv).r;
    if (idx == 2) return texture2D(uDepth2, uv).r;
    return texture2D(uDepth3, uv).r;
  }

  // Smooth 5-tap depth filter for silky-smooth 3D relief with zero harsh edges
  float smoothDepth(int idx, vec2 uv) {
    vec2 o = vec2(0.008, 0.006);
    float d = rawDepth(idx, uv) * 0.40;
    d += rawDepth(idx, clamp(uv + vec2( o.x, 0.0), 0.003, 0.997)) * 0.15;
    d += rawDepth(idx, clamp(uv + vec2(-o.x, 0.0), 0.003, 0.997)) * 0.15;
    d += rawDepth(idx, clamp(uv + vec2(0.0,  o.y), 0.003, 0.997)) * 0.15;
    d += rawDepth(idx, clamp(uv + vec2(0.0, -o.y), 0.003, 0.997)) * 0.15;
    return d;
  }

  // Per-eye stereo 3D parallax (uses per-pixel vLocalCam - vLocalPos!)
  vec3 sampleWithParallax(int idx, vec2 uv, vec3 eyeViewDir) {
    vec2 viewXY = clamp(eyeViewDir.xy / max(abs(eyeViewDir.z), 0.50), vec2(-1.15), vec2(1.15));
    vec2 shiftScale = viewXY * uParallax;

    vec2 pUV = uv;
    for (int i = 0; i < 4; i++) {
      float d = smoothDepth(idx, clamp(pUV, 0.004, 0.996));
      pUV = uv - shiftScale * (d - 0.45);
    }

    return sampleColor(idx, clamp(pUV, 0.004, 0.996)).rgb;
  }

  void main() {
    // 1) Per-eye view direction to this pixel -> drives TRUE 3D stereo depth parallax
    vec3 eyeViewDir = normalize(vLocalCam - vLocalPos);

    // 2) Head-center direction to the CENTER of the frame (0,0,0) -> drives photo selection!
    // Constant across the entire canvas AND identical for left & right eye ->
    // ZERO vertical stripes, ZERO slicing in the middle of the photo, ZERO binocular rivalry!
    vec3 headPos = uHasHead > 0.5 ? uHeadLocal : vLocalCam;
    vec3 centerDir = normalize(headPos);
    float angle = clamp(centerDir.x / max(uMaxAngle, 0.1), -1.0, 1.0);
    float u = angle * 0.5 + 0.5;

    // 4 spacious equal zones with crisp, narrow transition only at the 3 boundaries:
    // [0.00..0.25] = Foto 1 | [0.25..0.50] = Foto 2 | [0.50..0.75] = Foto 3 | [0.75..1.00] = Foto 4
    float trans = 0.042;
    float w1 = smoothstep(0.25 - trans, 0.25 + trans, u);
    float w2 = smoothstep(0.50 - trans, 0.50 + trans, u);
    float w3 = smoothstep(0.75 - trans, 0.75 + trans, u);

    vec3 baseCol;
    if (u < 0.25 - trans) {
      baseCol = sampleWithParallax(0, vUv, eyeViewDir);
    } else if (u < 0.25 + trans) {
      baseCol = mix(sampleWithParallax(0, vUv, eyeViewDir), sampleWithParallax(1, vUv, eyeViewDir), w1);
    } else if (u < 0.50 - trans) {
      baseCol = sampleWithParallax(1, vUv, eyeViewDir);
    } else if (u < 0.50 + trans) {
      baseCol = mix(sampleWithParallax(1, vUv, eyeViewDir), sampleWithParallax(2, vUv, eyeViewDir), w2);
    } else if (u < 0.75 - trans) {
      baseCol = sampleWithParallax(2, vUv, eyeViewDir);
    } else if (u < 0.75 + trans) {
      baseCol = mix(sampleWithParallax(2, vUv, eyeViewDir), sampleWithParallax(3, vUv, eyeViewDir), w3);
    } else {
      baseCol = sampleWithParallax(3, vUv, eyeViewDir);
    }

    // Smooth metallic HD-print sheen (zero ridges/stripes, crystal clear in VR!)
    vec3 normal = vec3(0.0, 0.0, 1.0);
    vec3 lightDir = normalize(vec3(0.35, 0.55, 0.90));
    vec3 halfVec = normalize(lightDir + eyeViewDir);
    float smoothSpec = pow(max(dot(normal, halfVec), 0.0), 22.0);
    float fresnel = pow(1.0 - max(dot(normal, eyeViewDir), 0.0), 2.8);

    vec3 outCol = baseCol;
    outCol += vec3(0.95, 0.97, 1.0) * smoothSpec * 0.09 * uMetallic;
    outCol += vec3(0.85, 0.90, 0.98) * fresnel * 0.07 * uMetallic;

    // Subtle soft shadow near inner frame edge
    vec2 edge = smoothstep(vec2(0.0), vec2(0.020), vUv) * smoothstep(vec2(1.0), vec2(0.980), vUv);
    outCol *= mix(0.82, 1.0, edge.x * edge.y);

    gl_FragColor = vec4(outCol, 1.0);
  }
`;

/**
 * Builds a metallic-framed 3D lenticular picture with 4 wide, uniform viewing zones
 * (selected by head angle to frame center -> zero vertical bands/steps) and per-eye 3D depth parallax.
 */
export function createLenticularFrame(cfg) {
  const root = new THREE.Group();
  const texLoader = new THREE.TextureLoader();

  const W = 0.75;   // 3:4 portrait inner canvas
  const H = 1.0;
  const BORDER = 0.036;
  const DEPTH = 0.028;

  // Brushed metallic frame materials
  const metalOuter = new THREE.MeshStandardMaterial({
    color: 0xc2c8d1,
    metalness: 0.92,
    roughness: 0.22,
  });
  const metalInner = new THREE.MeshStandardMaterial({
    color: 0xe6ebf2,
    metalness: 0.96,
    roughness: 0.14,
  });
  const backMat = new THREE.MeshStandardMaterial({
    color: 0x181b20,
    metalness: 0.4,
    roughness: 0.7,
  });

  // 4 frame bars (top, bottom, left, right)
  const topBar = new THREE.Mesh(new THREE.BoxGeometry(W + BORDER * 2, BORDER, DEPTH), metalOuter);
  topBar.position.set(0, H * 0.5 + BORDER * 0.5, 0);
  const botBar = new THREE.Mesh(new THREE.BoxGeometry(W + BORDER * 2, BORDER, DEPTH), metalOuter);
  botBar.position.set(0, -H * 0.5 - BORDER * 0.5, 0);
  const leftBar = new THREE.Mesh(new THREE.BoxGeometry(BORDER, H, DEPTH), metalOuter);
  leftBar.position.set(-W * 0.5 - BORDER * 0.5, 0, 0);
  const rightBar = new THREE.Mesh(new THREE.BoxGeometry(BORDER, H, DEPTH), metalOuter);
  rightBar.position.set(W * 0.5 + BORDER * 0.5, 0, 0);

  // Inner polished chrome lip
  const lipT = 0.008;
  const lipD = DEPTH + 0.003;
  const lipTop = new THREE.Mesh(new THREE.BoxGeometry(W + lipT * 2, lipT, lipD), metalInner);
  lipTop.position.set(0, H * 0.5 + lipT * 0.5, 0.001);
  const lipBot = new THREE.Mesh(new THREE.BoxGeometry(W + lipT * 2, lipT, lipD), metalInner);
  lipBot.position.set(0, -H * 0.5 - lipT * 0.5, 0.001);
  const lipLeft = new THREE.Mesh(new THREE.BoxGeometry(lipT, H, lipD), metalInner);
  lipLeft.position.set(-W * 0.5 - lipT * 0.5, 0, 0.001);
  const lipRight = new THREE.Mesh(new THREE.BoxGeometry(lipT, H, lipD), metalInner);
  lipRight.position.set(W * 0.5 + lipT * 0.5, 0, 0.001);

  // Back plate
  const backPlate = new THREE.Mesh(new THREE.BoxGeometry(W + BORDER * 1.6, H + BORDER * 1.6, 0.008), backMat);
  backPlate.position.set(0, 0, -DEPTH * 0.42);

  root.add(topBar, botBar, leftBar, rightBar, lipTop, lipBot, lipLeft, lipRight, backPlate);

  // Load 4 color textures & 4 depth maps
  const loadTex = (url, isColor) => {
    const t = texLoader.load(url);
    t.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.wrapS = THREE.ClampToEdgeWrapping;
    t.wrapT = THREE.ClampToEdgeWrapping;
    return t;
  };

  const images = cfg.images || [];
  const depths = cfg.depths || [];

  const uniforms = {
    uTex0: { value: loadTex(images[0], true) },
    uTex1: { value: loadTex(images[1] || images[0], true) },
    uTex2: { value: loadTex(images[2] || images[0], true) },
    uTex3: { value: loadTex(images[3] || images[0], true) },
    uDepth0: { value: loadTex(depths[0], false) },
    uDepth1: { value: loadTex(depths[1] || depths[0], false) },
    uDepth2: { value: loadTex(depths[2] || depths[0], false) },
    uDepth3: { value: loadTex(depths[3] || depths[0], false) },
    uHeadLocal: { value: new THREE.Vector3(0, 0, 1) },
    uHasHead: { value: 0.0 },
    uParallax: { value: cfg.parallax ?? 0.058 },
    uMaxAngle: { value: cfg.maxAngle ?? 0.68 },
    uMetallic: { value: cfg.metallic ?? 0.85 },
    uTime: { value: 0 },
  };

  const artMat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: VERTEX_SHADER,
    fragmentShader: FRAGMENT_SHADER,
  });

  const artPlane = new THREE.Mesh(new THREE.PlaneGeometry(W, H), artMat);
  artPlane.position.set(0, 0, DEPTH * 0.25);
  root.add(artPlane);

  const _camWorld = new THREE.Vector3();

  return {
    root,
    uniforms,
    update(dt, camera = null) {
      uniforms.uTime.value += dt || 0.016;
      if (camera) {
        camera.getWorldPosition(_camWorld);
        artPlane.worldToLocal(_camWorld);
        uniforms.uHeadLocal.value.copy(_camWorld);
        uniforms.uHasHead.value = 1.0;
      }
    },
  };
}

import * as THREE from "three";

const VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vLocalPos;
  varying vec3 vLocalCam;

  void main() {
    vUv = uv;
    vLocalPos = position;
    // Transform world-space cameraPosition (per-eye in WebXR!) into local space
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

  uniform float uLensCount;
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

  float sampleDepth(int idx, vec2 uv) {
    if (idx == 0) return texture2D(uDepth0, uv).r;
    if (idx == 1) return texture2D(uDepth1, uv).r;
    if (idx == 2) return texture2D(uDepth2, uv).r;
    return texture2D(uDepth3, uv).r;
  }

  // 6-step parallax relief mapping in local space
  vec3 sampleWithParallax(int idx, vec2 uv, vec3 viewDir) {
    float steps = 6.0;
    float layerDepth = 1.0 / steps;
    vec2 P = (viewDir.xy / max(abs(viewDir.z), 0.35)) * uParallax;
    vec2 deltaUV = P / steps;

    vec2 curUV = uv;
    float curDepthMap = 1.0 - sampleDepth(idx, clamp(curUV, 0.002, 0.998));
    float curLayer = 0.0;

    for (int i = 0; i < 6; i++) {
      if (curLayer >= curDepthMap) break;
      curUV -= deltaUV;
      curDepthMap = 1.0 - sampleDepth(idx, clamp(curUV, 0.002, 0.998));
      curLayer += layerDepth;
    }

    // Smooth interpolation between last two steps
    vec2 prevUV = curUV + deltaUV;
    float afterDepth = curDepthMap - curLayer;
    float beforeDepth = (1.0 - sampleDepth(idx, clamp(prevUV, 0.002, 0.998))) - curLayer + layerDepth;
    float w = clamp(afterDepth / min(afterDepth - beforeDepth, -0.0001), 0.0, 1.0);
    vec2 finalUV = mix(curUV, prevUV, w);

    return sampleColor(idx, clamp(finalUV, 0.002, 0.998)).rgb;
  }

  void main() {
    vec3 viewDir = normalize(vLocalCam - vLocalPos);

    // Horizontal viewing angle in [-1, 1]
    float angle = clamp(viewDir.x / max(uMaxAngle, 0.1), -1.0, 1.0);

    // Map angle [-1, 1] across 4 photos [0, 3]
    float t = (angle * 0.5 + 0.5) * 3.0;
    int idxA = int(floor(clamp(t, 0.0, 2.999)));
    int idxB = min(idxA + 1, 3);
    float fracT = t - float(idxA);

    // Lenticular micro-rib pattern (vertical cylindrical lenses)
    float lensPhase = fract(vUv.x * uLensCount);
    // Crisp lenticular strip transition + subtle cross-blend so it feels alive
    float ribMask = smoothstep(fracT - 0.14, fracT + 0.14, lensPhase);
    float blend = mix(smoothstep(0.18, 0.82, fracT), 1.0 - ribMask, 0.65);

    vec3 colA = sampleWithParallax(idxA, vUv, viewDir);
    vec3 colB = sampleWithParallax(idxB, vUv, viewDir);
    vec3 baseCol = mix(colA, colB, blend);

    // Metallic foil + cylindrical lens specular sheen (like Marilyn metallic lenticular art)
    float lensCurve = (lensPhase - 0.5) * 1.55;
    vec3 lensNormal = normalize(vec3(sin(lensCurve), 0.04 * viewDir.y, cos(lensCurve)));

    // Dual virtual studio lights for rich metallic reflection as you walk past
    vec3 lightDir1 = normalize(vec3(0.45, 0.55, 0.85));
    vec3 lightDir2 = normalize(vec3(-0.55, 0.30, 0.80));
    vec3 half1 = normalize(lightDir1 + viewDir);
    vec3 half2 = normalize(lightDir2 + viewDir);

    float spec1 = pow(max(dot(lensNormal, half1), 0.0), 26.0);
    float spec2 = pow(max(dot(lensNormal, half2), 0.0), 18.0);

    // Brushed metallic rib micro-texture + fresnel sheen
    float luma = dot(baseCol, vec3(0.299, 0.587, 0.114));
    float fresnel = pow(1.0 - max(dot(vec3(0.0, 0.0, 1.0), viewDir), 0.0), 2.4);
    float ribGroove = 0.94 + 0.06 * cos(lensPhase * 6.2831853);

    // Metallic contrast & silver-pearl foil reflection
    vec3 foilCol = mix(baseCol, baseCol * (0.92 + 0.25 * luma), uMetallic * 0.45);
    foilCol *= ribGroove;
    foilCol += vec3(0.95, 0.97, 1.0) * (spec1 * 0.24 + spec2 * 0.14) * uMetallic;
    foilCol += vec3(0.85, 0.90, 0.98) * fresnel * 0.12 * uMetallic;

    // Subtle vignette near inner frame edge
    vec2 edge = smoothstep(vec2(0.0), vec2(0.025), vUv) * smoothstep(vec2(1.0), vec2(0.975), vUv);
    foilCol *= mix(0.75, 1.0, edge.x * edge.y);

    gl_FragColor = vec4(foilCol, 1.0);
  }
`;

/**
 * Builds a metallic-framed 3D lenticular picture that switches between 4 photos
 * with cylindrical micro-ribs, metallic foil sheen, and per-eye 3D depth parallax.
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
    uLensCount: { value: cfg.lensCount ?? 150.0 },
    uParallax: { value: cfg.parallax ?? 0.032 },
    uMaxAngle: { value: cfg.maxAngle ?? 0.52 },
    uMetallic: { value: cfg.metallic ?? 1.0 },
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

  return {
    root,
    uniforms,
    update(dt) {
      uniforms.uTime.value += dt || 0.016;
    },
  };
}

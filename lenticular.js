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

  // High-precision 12-step Parallax Occlusion Mapping + binary refinement
  // Centered around depth ~0.42 so background recedes INTO the frame while the subject pops OUT!
  vec3 sampleWithParallax(int idx, vec2 uv, vec3 viewDir) {
    const float STEPS = 12.0;
    float layerStep = 1.0 / STEPS;

    // Limit extreme grazing angles so edges never tear
    vec2 viewXY = clamp(viewDir.xy / max(abs(viewDir.z), 0.42), vec2(-1.4), vec2(1.4));
    vec2 totalShift = viewXY * uParallax;

    // Start shifted forward slightly (pop-out plane at depth=1.0 -> +0.42 offset)
    vec2 startUV = uv + totalShift * 0.42;
    vec2 deltaUV = totalShift / STEPS;

    vec2 curUV = startUV;
    float curLayer = 0.0;
    float curMap = 1.0 - sampleDepth(idx, clamp(curUV, 0.003, 0.997));

    for (int i = 0; i < 12; i++) {
      if (curLayer >= curMap) break;
      curUV -= deltaUV;
      curLayer += layerStep;
      curMap = 1.0 - sampleDepth(idx, clamp(curUV, 0.003, 0.997));
    }

    // 4-step binary search between curUV and previous step for razor-sharp 3D silhouettes
    vec2 loUV = curUV + deltaUV;
    vec2 hiUV = curUV;
    float loLayer = curLayer - layerStep;
    float hiLayer = curLayer;

    for (int j = 0; j < 4; j++) {
      vec2 midUV = 0.5 * (loUV + hiUV);
      float midLayer = 0.5 * (loLayer + hiLayer);
      float midMap = 1.0 - sampleDepth(idx, clamp(midUV, 0.003, 0.997));
      if (midLayer < midMap) {
        loUV = midUV;
        loLayer = midLayer;
      } else {
        hiUV = midUV;
        hiLayer = midLayer;
      }
    }

    vec2 finalUV = clamp(0.5 * (loUV + hiUV), 0.003, 0.997);
    return sampleColor(idx, finalUV).rgb;
  }

  void main() {
    vec3 viewDir = normalize(vLocalCam - vLocalPos);

    // Horizontal viewing angle in [-1, 1]
    float angle = clamp(viewDir.x / max(uMaxAngle, 0.1), -1.0, 1.0);

    // Map angle [-1, 1] across 4 photos [0, 3] with clean plateau per photo (zero ribbed moire!)
    float t = (angle * 0.5 + 0.5) * 3.0;
    int idxA = int(floor(clamp(t, 0.0, 2.999)));
    int idxB = min(idxA + 1, 3);
    float fracT = t - float(idxA);

    // Clean smooth transition (crisp single image in the middle of each zone, smooth glide between poses)
    float blend = smoothstep(0.24, 0.76, fracT);

    vec3 colA = sampleWithParallax(idxA, vUv, viewDir);
    vec3 colB = sampleWithParallax(idxB, vUv, viewDir);
    vec3 baseCol = mix(colA, colB, blend);

    // Smooth metallic HD-print sheen (no ridges/stripes, crystal clear in VR!)
    vec3 normal = vec3(0.0, 0.0, 1.0);
    vec3 lightDir = normalize(vec3(0.35, 0.55, 0.90));
    vec3 halfVec = normalize(lightDir + viewDir);
    float smoothSpec = pow(max(dot(normal, halfVec), 0.0), 22.0);
    float fresnel = pow(1.0 - max(dot(normal, viewDir), 0.0), 2.8);

    vec3 outCol = baseCol;
    outCol += vec3(0.95, 0.97, 1.0) * smoothSpec * 0.10 * uMetallic;
    outCol += vec3(0.85, 0.90, 0.98) * fresnel * 0.08 * uMetallic;

    // Subtle soft shadow near inner frame edge
    vec2 edge = smoothstep(vec2(0.0), vec2(0.022), vUv) * smoothstep(vec2(1.0), vec2(0.978), vUv);
    outCol *= mix(0.80, 1.0, edge.x * edge.y);

    gl_FragColor = vec4(outCol, 1.0);
  }
`;

/**
 * Builds a metallic-framed 3D lenticular picture that switches smoothly between 4 photos
 * with deep per-eye stereo 3D parallax and zero aliasing/ribbing.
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
    uParallax: { value: cfg.parallax ?? 0.068 },
    uMaxAngle: { value: cfg.maxAngle ?? 0.52 },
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

  return {
    root,
    uniforms,
    update(dt) {
      uniforms.uTime.value += dt || 0.016;
    },
  };
}

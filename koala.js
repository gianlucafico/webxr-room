import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

const KOALA_GLB_URL = "./assets/baby_koala_animated.glb";

// Materiali reali del koala da tenere (escludiamo scritte 'Text' e pavimenti 'Material_32' / 'material')
const KEEP_MAT_NAMES = new Set(["koala", "koalaears", "koalafur"]);

// Quaternion di posa verticale/abbraccio calibrati dallo scheletro Bip001 del GLB
const Q_BIP_UPRIGHT = new THREE.Quaternion(0.5, 0.5, 0.5, -0.5).normalize();
const Q_CLIMB_L_CLAV = new THREE.Quaternion(0.719, 0.269, 0.634, 0.094).normalize();
const Q_CLIMB_R_CLAV = new THREE.Quaternion(-0.573, -0.287, 0.743, 0.192).normalize();
const Q_CLIMB_L_ARM = new THREE.Quaternion(-0.731, 0.174, -0.314, 0.581).normalize();
const Q_CLIMB_R_ARM = new THREE.Quaternion(0.697, -0.084, -0.318, 0.637).normalize();
const Q_CLIMB_L_HAND = new THREE.Quaternion(-0.691, 0.113, 0.096, 0.708).normalize();
const Q_CLIMB_R_HAND = new THREE.Quaternion(0.817, 0.04, 0.051, 0.573).normalize();
const Q_CLIMB_L_THIGH = new THREE.Quaternion(0.878, 0.428, 0.119, 0.176).normalize();
const Q_CLIMB_R_THIGH = new THREE.Quaternion(0.851, 0.501, -0.1, -0.125).normalize();
const Q_CLIMB_L_CALF = new THREE.Quaternion(0.0, 0.0, -0.78, 0.626).normalize();
const Q_CLIMB_R_CALF = new THREE.Quaternion(0.0, 0.0, -0.686, 0.728).normalize();

/**
 * Carica il modello reale `baby_koala_animated.glb` (riggato Bip001 con occhi,
 * palpebre, orecchie e pelliccia) e aggiunge:
 *  - Pulizia automatica di scritte e pavimenti showcase
 *  - Clip Idle nativa estratta dalla timeline con root-pinning stabile sul tavolo
 *  - Animazione Reaching (quando ti avvicini si alza/sporge e apre le braccine)
 *  - Animazione Hugged (abbraccio avvolgente con braccia/gomiti/dita/zampe,
 *    testolina appoggiata di lato, occhietti socchiusi beati, respiro lento,
 *    fisica secondaria elastica e cuoricini 3D delicati)
 */
export function createKoala() {
  const group = new THREE.Group();
  const modelHolder = new THREE.Group();
  group.add(modelHolder);

  // Hit-box aderente al corpo del koala (niente box giganti che intercettano tocchi lontani!)
  const hitMesh = new THREE.Mesh(
    new THREE.BoxGeometry(0.20, 0.26, 0.20),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  hitMesh.position.set(0, 0.14, 0);
  hitMesh.userData = { action: "koala" };
  group.add(hitMesh);

  // Cuoricini 3D delicati e soffusi (visibili solo durante l'abbraccio)
  const heartShape = new THREE.Shape();
  heartShape.moveTo(0, 0.0075);
  heartShape.bezierCurveTo(0, 0.011, -0.0075, 0.014, -0.011, 0.0075);
  heartShape.bezierCurveTo(-0.015, 0.001, -0.0075, -0.0065, 0, -0.013);
  heartShape.bezierCurveTo(0.0075, -0.0065, 0.015, 0.001, 0.011, 0.0075);
  heartShape.bezierCurveTo(0.0075, 0.014, 0, 0.011, 0, 0.0075);

  const heartGeo = new THREE.ExtrudeGeometry(heartShape, {
    depth: 0.003,
    bevelEnabled: true,
    bevelThickness: 0.001,
    bevelSize: 0.001,
    bevelSegments: 2,
  });

  const hearts = [];
  for (let i = 0; i < 5; i++) {
    const hMat = new THREE.MeshPhysicalMaterial({
      color: i % 2 === 0 ? 0xf43f5e : 0xfda4af,
      emissive: 0x9f1239,
      emissiveIntensity: 0.25,
      transparent: true,
      opacity: 0,
      roughness: 0.25,
      clearcoat: 0.6,
    });
    const h = new THREE.Mesh(heartGeo, hMat);
    h.visible = false;
    group.add(h);
    hearts.push({
      mesh: h,
      phase: (i / 5) * Math.PI * 2,
      life: i / 5,
      xOff: (i - 2) * 0.042,
    });
  }

  // Stato interno del modello GLB e dello scheletro Bip001
  let ready = false;
  let mixer = null;
  let idleAction = null;
  let uprightAction = null;
  let activeClipMode = "idle";

  const bones = {
    bipRoot: null,
    pelvis: null,
    spines: [],
    neck: null,
    neck1: null,
    head: null,
    earL: null,
    earR: null,
    eyeLidUpL: null,
    eyeLidDownL: null,
    eyeLidUpR: null,
    eyeLidDownR: null,
    lClav: null,
    lUpperArm: null,
    lForearm: null,
    lHand: null,
    rClav: null,
    rUpperArm: null,
    rForearm: null,
    rHand: null,
    lThigh: null,
    lCalf: null,
    lFoot: null,
    rThigh: null,
    rCalf: null,
    rFoot: null,
    fingers: [],
  };
  const bindQuats = new Map(); // bone -> Quaternion di riposo (previene QUALSIASI accumulo rotazione!)

  // Caricamento asincrono del Baby Koala GLB reale
  const loader = new GLTFLoader();
  loader.load(
    KOALA_GLB_URL,
    (gltf) => {
      const root = gltf.scene;

      // 1. Nascondi tutte le mesh demo (scritte walk/run/climb/Idle e pavimenti floor01..06)
      root.traverse((obj) => {
        if (obj.isMesh) {
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          const matNames = mats.map((m) => (m?.name || "").toLowerCase());
          const isRealKoala = matNames.some((mn) => KEEP_MAT_NAMES.has(mn));

          if (!isRealKoala) {
            obj.visible = false;
            return;
          }

          obj.frustumCulled = false; // evita sparizioni con skinning quando ruotato in braccio
          const isFurOrEar = matNames.some((mn) => mn === "koalafur" || mn === "koalaears");
          obj.castShadow = !isFurOrEar;
          obj.receiveShadow = true;

          for (const m of mats) {
            if (!m) continue;
            const mn = (m.name || "").toLowerCase();
            if (mn === "koalafur" || mn === "koalaears") {
              m.side = THREE.DoubleSide;
              if (m.transparent) {
                m.alphaTest = 0.08;
                m.depthWrite = false;
              }
            }
          }
        }

        // Indicizza le ossa dello scheletro Bip001 (resiliente alla sanitizzazione spazi di Three.js!)
        const k = (obj.name || "").toLowerCase().replace(/[^a-z0-9]/g, "");
        if (k) {
          if (k === "bip00101") bones.bipRoot = obj;
          else if (k === "bip001pelvis02") bones.pelvis = obj;
          else if (/^bip001spine\d*0\d+$/.test(k)) bones.spines.push(obj);
          else if (k === "bip001neck07") bones.neck = obj;
          else if (k === "bip001neck108") bones.neck1 = obj;
          else if (k === "bip001head09") bones.head = obj;
          else if (k === "earboneleft015") bones.earL = obj;
          else if (k === "earboneright022") bones.earR = obj;
          else if (k === "eyelidupleft017") bones.eyeLidUpL = obj;
          else if (k === "eyeliddownleft018") bones.eyeLidDownL = obj;
          else if (k === "eyeliddownright020") bones.eyeLidDownR = obj;
          else if (k === "eyelidupright021") bones.eyeLidUpR = obj;
          else if (k === "bip001lclavicle023") bones.lClav = obj;
          else if (k === "bip001lupperarm024") bones.lUpperArm = obj;
          else if (k === "bip001lforearm025") bones.lForearm = obj;
          else if (k === "bip001lhand026") bones.lHand = obj;
          else if (k === "bip001rclavicle043") bones.rClav = obj;
          else if (k === "bip001rupperarm044") bones.rUpperArm = obj;
          else if (k === "bip001rforearm045") bones.rForearm = obj;
          else if (k === "bip001rhand046") bones.rHand = obj;
          else if (k === "bip001lthigh064") bones.lThigh = obj;
          else if (k === "bip001lcalf065") bones.lCalf = obj;
          else if (k === "bip001lfoot066") bones.lFoot = obj;
          else if (k === "bip001rthigh074") bones.rThigh = obj;
          else if (k === "bip001rcalf075") bones.rCalf = obj;
          else if (k === "bip001rfoot076") bones.rFoot = obj;
          else if (/^bip001[lr]finger\d/.test(k) && !k.includes("nub")) {
            bones.fingers.push(obj);
          }
        }
      });

      // Salva la rotazione di riposo di tutte le ossa modificabili (zero accumulo tra frame!)
      const allTrackedBones = [
        bones.bipRoot, bones.pelvis, ...bones.spines,
        bones.neck, bones.neck1, bones.head,
        bones.earL, bones.earR,
        bones.eyeLidUpL, bones.eyeLidDownL, bones.eyeLidUpR, bones.eyeLidDownR,
        bones.lClav, bones.lUpperArm, bones.lForearm, bones.lHand,
        bones.rClav, bones.rUpperArm, bones.rForearm, bones.rHand,
        bones.lThigh, bones.lCalf, bones.rThigh, bones.rCalf,
        ...bones.fingers,
      ].filter(Boolean);
      for (const b of allTrackedBones) {
        bindQuats.set(b, b.quaternion.clone());
      }

      // 2. Scala a dimensione naturale da cucciolo di koala (~34 cm alto)
      // Sketchfab_model ha già scala 0.0029035 (~23 cm nativi) -> 1.48x ≈ 34 cm!
      const SCALE = 1.48;
      root.scale.setScalar(SCALE);
      modelHolder.add(root);

      // 3. Setup AnimationMixer con subclip pulite dalla timeline principale
      if (gltf.animations && gltf.animations.length > 0) {
        const fullClip = gltf.animations[0];
        mixer = new THREE.AnimationMixer(root);

        // Clip Idle (5.80s .. 8.55s a 30fps -> 174..256): calma sul tavolo/divano
        const idleClip = THREE.AnimationUtils.subclip(fullClip, "KoalaIdle", 174, 256, 30);
        // Clip Upright/EyeTest (0.10s .. 4.60s -> 3..138): posa eretta verticale per reaching & hug
        const uprightClip = THREE.AnimationUtils.subclip(fullClip, "KoalaUpright", 3, 138, 30);

        idleAction = mixer.clipAction(idleClip);
        idleAction.setLoop(THREE.LoopPingPong, Infinity);
        idleAction.timeScale = 0.85;
        idleAction.play();

        uprightAction = mixer.clipAction(uprightClip);
        uprightAction.setLoop(THREE.LoopPingPong, Infinity);
        uprightAction.timeScale = 0.65;
        uprightAction.play();
        uprightAction.setEffectiveWeight(0);
      }

      ready = true;
    },
    undefined,
    (err) => {
      console.error("Errore caricamento baby_koala_animated.glb:", err);
    }
  );

  // ==========================================================================
  // Parametri Animazione & Fisica Secondaria (Spring-Damper)
  // ==========================================================================
  let elapsed = 0;
  let reachBlend = 0; // 0..1 transizione fluida verso reaching
  let hugBlend = 0;   // 0..1 transizione fluida verso abbraccio completo

  let blinkTimer = 2.4;
  let doubleBlinkQueued = false;
  let blinkVal = 0;
  let earTwitchL = 2.1;
  let earTwitchR = 3.7;

  const prevWorldPos = new THREE.Vector3();
  const curWorldPos = new THREE.Vector3();
  const localVel = new THREE.Vector3();
  let hasPrevPos = false;
  const springPos = new THREE.Vector3();
  const springVel = new THREE.Vector3();

  // Temp objects (zero allocazioni nel loop!)
  const tmpTarget = new THREE.Vector3();
  const tmpPelvis = new THREE.Vector3();
  const tmpFootL = new THREE.Vector3();
  const tmpFootR = new THREE.Vector3();
  const tmpHandL = new THREE.Vector3();
  const tmpHandR = new THREE.Vector3();
  let hasCenteredOnce = false;
  const tmpInvQ = new THREE.Quaternion();
  const tmpQ = new THREE.Quaternion();
  const tmpEuler = new THREE.Euler();
  const axisX = new THREE.Vector3(1, 0, 0);
  const axisY = new THREE.Vector3(0, 1, 0);
  const axisZ = new THREE.Vector3(0, 0, 1);

  function mulLocalAxis(bone, axis, angle) {
    if (!bone || Math.abs(angle) < 1e-5) return;
    tmpQ.setFromAxisAngle(axis, angle);
    bone.quaternion.multiply(tmpQ);
  }

  function update(dt, state = "idle", userWorldPos = null) {
    const safeDt = Math.min(dt, 0.05);
    elapsed += safeDt;

    // 1. Inerzia elastica quando viene cullato o spostato
    group.getWorldPosition(curWorldPos);
    if (hasPrevPos && safeDt > 0.0005) {
      localVel.copy(curWorldPos).sub(prevWorldPos).divideScalar(safeDt);
      tmpInvQ.copy(group.quaternion).invert();
      localVel.applyQuaternion(tmpInvQ);
      localVel.clampLength(0, 2.4);
    } else {
      localVel.set(0, 0, 0);
      hasPrevPos = true;
    }
    prevWorldPos.copy(curWorldPos);

    const stiffness = 62;
    const damping = 9.0;
    springVel.x += (-stiffness * (springPos.x - localVel.x * 0.14) - damping * springVel.x) * safeDt;
    springVel.y += (-stiffness * (springPos.y - localVel.y * 0.14) - damping * springVel.y) * safeDt;
    springVel.z += (-stiffness * (springPos.z - localVel.z * 0.14) - damping * springVel.z) * safeDt;
    springPos.addScaledVector(springVel, safeDt);

    // 2. Transizioni fluide tra stati (Idle <-> Reaching <-> Hugged)
    const targetHug = state === "hugged" ? 1 : 0;
    const targetReach = state === "reaching" ? 1 : 0;
    hugBlend = THREE.MathUtils.lerp(hugBlend, targetHug, Math.min(1, safeDt * 5.2));
    reachBlend = THREE.MathUtils.lerp(reachBlend, targetReach, Math.min(1, safeDt * 4.8));
    const uprightWeight = Math.min(1, hugBlend + reachBlend * 0.92);

    // 3. Aggiornamento AnimationMixer nativo
    if (ready && mixer) {
      // Ripristina le rotazioni base prima di mixer.update: così le ossa senza track
      // in una subclip (es. EarBoneRight in EyeTest) NON accumulano MAI rotazioni!
      for (const [b, q0] of bindQuats.entries()) {
        b.quaternion.copy(q0);
      }
      if (idleAction && uprightAction) {
        idleAction.setEffectiveWeight(1 - uprightWeight);
        uprightAction.setEffectiveWeight(uprightWeight);
        activeClipMode = uprightWeight > 0.5 ? "upright" : "idle";
      }
      mixer.update(safeDt);

      // 4. Assicura orientamento verticale pulito e stabile durante reaching/abbraccio
      if (bones.bipRoot && uprightWeight > 0.01) {
        bones.bipRoot.quaternion.slerp(Q_BIP_UPRIGHT, uprightWeight);
      }

      // 5. Battito di palpebre organico & micro-scatti orecchie
      blinkTimer -= safeDt;
      if (blinkTimer <= 0) {
        if (doubleBlinkQueued) {
          doubleBlinkQueued = false;
          blinkTimer = 2.8 + Math.random() * 3.0;
        } else {
          doubleBlinkQueued = Math.random() < 0.28;
          blinkTimer = doubleBlinkQueued ? 0.22 : 2.5 + Math.random() * 3.2;
        }
        blinkVal = 1.0;
      }
      blinkVal = Math.max(0, blinkVal - safeDt * 7.2);

      earTwitchL -= safeDt;
      if (earTwitchL < -0.22) earTwitchL = 2.3 + Math.random() * 3.6;
      earTwitchR -= safeDt;
      if (earTwitchR < -0.22) earTwitchR = 2.9 + Math.random() * 4.0;
      const twitchL = earTwitchL < 0 ? Math.sin((earTwitchL / -0.22) * Math.PI) * 0.16 : 0;
      const twitchR = earTwitchR < 0 ? Math.sin((earTwitchR / -0.22) * Math.PI) * 0.16 : 0;

      // 6. Layer procedurale ABBRACCIO & REACHING direttamente sulle ossa Bip001 reali!
      const cuddlePulse = Math.sin(elapsed * 2.1);
      const reachWave = Math.sin(elapsed * 4.2);

      // Colonna vertebrale: si sporge leggermente verso di te in reaching, si accoccola in hug
      for (let i = 0; i < bones.spines.length; i++) {
        const sp = bones.spines[i];
        const breathAngle = Math.sin(elapsed * (hugBlend > 0.5 ? 1.8 : 2.3)) * 0.018;
        const hugCurl = hugBlend * (0.07 + cuddlePulse * 0.012);
        const reachLean = reachBlend * 0.045;
        mulLocalAxis(sp, axisZ, breathAngle - hugCurl - reachLean);
        if (hugBlend > 0.01) {
          mulLocalAxis(sp, axisX, hugBlend * Math.sin(elapsed * 1.45) * 0.03 - springPos.x * 0.18);
        }
      }

      // BRACCIA (Spalle, Gomiti, Polsi, Dita)
      if (reachBlend > 0.01) {
        // Apre e protende le braccia verso di te per farsi prendere!
        mulLocalAxis(bones.lUpperArm, axisZ, reachBlend * (0.28 + reachWave * 0.06));
        mulLocalAxis(bones.rUpperArm, axisZ, reachBlend * (0.28 + reachWave * 0.06));
        mulLocalAxis(bones.lUpperArm, axisY, reachBlend * -0.22);
        mulLocalAxis(bones.rUpperArm, axisY, reachBlend * 0.22);
        // Stende leggermente i gomiti verso di te (+Z sul Forearm)
        mulLocalAxis(bones.lForearm, axisZ, reachBlend * (0.36 + reachWave * 0.08));
        mulLocalAxis(bones.rForearm, axisZ, reachBlend * (0.36 + reachWave * 0.08));
      }

      if (hugBlend > 0.01) {
        // Slerp verso la posa naturale di presa (Climb) + stretta avvolgente dell'abbraccio!
        if (bones.lClav) bones.lClav.quaternion.slerp(Q_CLIMB_L_CLAV, hugBlend * 0.75);
        if (bones.rClav) bones.rClav.quaternion.slerp(Q_CLIMB_R_CLAV, hugBlend * 0.75);
        if (bones.lUpperArm) bones.lUpperArm.quaternion.slerp(Q_CLIMB_L_ARM, hugBlend * 0.88);
        if (bones.rUpperArm) bones.rUpperArm.quaternion.slerp(Q_CLIMB_R_ARM, hugBlend * 0.88);

        // Chiude dolcemente le braccia verso l'interno del petto con leggera stretta ritmica
        const squeeze = 0.26 + cuddlePulse * 0.055;
        mulLocalAxis(bones.lUpperArm, axisY, hugBlend * squeeze);
        mulLocalAxis(bones.rUpperArm, axisY, -hugBlend * squeeze);
        mulLocalAxis(bones.lUpperArm, axisZ, -hugBlend * 0.22);
        mulLocalAxis(bones.rUpperArm, axisZ, -hugBlend * 0.22);

        // Piega i gomiti verso l'interno (-Z) per avvolgere le tue braccia/petto!
        const elbowCurl = -0.58 - cuddlePulse * 0.08;
        mulLocalAxis(bones.lForearm, axisZ, hugBlend * elbowCurl);
        mulLocalAxis(bones.rForearm, axisZ, hugBlend * elbowCurl);

        // Ruota i polsi in posizione di abbraccio
        if (bones.lHand) bones.lHand.quaternion.slerp(Q_CLIMB_L_HAND, hugBlend * 0.85);
        if (bones.rHand) bones.rHand.quaternion.slerp(Q_CLIMB_R_HAND, hugBlend * 0.85);

        // Stringe dolcemente le 10 dita prensili!
        const fingerGrip = -hugBlend * (0.55 + cuddlePulse * 0.08);
        for (const f of bones.fingers) {
          mulLocalAxis(f, axisZ, fingerGrip);
        }

        // Zampette posteriori piegate e avvolgenti come un cucciolo aggrappato!
        if (bones.lThigh) bones.lThigh.quaternion.slerp(Q_CLIMB_L_THIGH, hugBlend * 0.82);
        if (bones.rThigh) bones.rThigh.quaternion.slerp(Q_CLIMB_R_THIGH, hugBlend * 0.82);
        if (bones.lCalf) bones.lCalf.quaternion.slerp(Q_CLIMB_L_CALF, hugBlend * 0.82);
        if (bones.rCalf) bones.rCalf.quaternion.slerp(Q_CLIMB_R_CALF, hugBlend * 0.82);
        mulLocalAxis(bones.lCalf, axisZ, hugBlend * Math.sin(elapsed * 2.0) * 0.06);
        mulLocalAxis(bones.rCalf, axisZ, -hugBlend * Math.sin(elapsed * 2.0) * 0.06);
      }

      // TESTA & COLLO (sguardo verso l'utente o testolina accoccolata di lato in abbraccio!)
      if (bones.head) {
        if (hugBlend > 0.25) {
          // Testolina dolcemente reclinata di lato + movimento di coccola (nuzzle) + inerzia!
          const nuzzleYaw = Math.sin(elapsed * 1.15) * 0.14;
          const nuzzleRoll = 0.28 + Math.sin(elapsed * 1.45) * 0.07;
          const nuzzlePitch = 0.14 + Math.sin(elapsed * 1.8) * 0.04;
          mulLocalAxis(bones.head, axisX, hugBlend * nuzzleRoll - springPos.x * 0.55);
          mulLocalAxis(bones.head, axisY, hugBlend * nuzzleYaw);
          mulLocalAxis(bones.head, axisZ, -hugBlend * nuzzlePitch - springPos.y * 0.45);
        } else if (userWorldPos) {
          tmpTarget.copy(userWorldPos);
          group.worldToLocal(tmpTarget);
          const yaw = THREE.MathUtils.clamp(Math.atan2(tmpTarget.x, Math.max(0.18, tmpTarget.z)) * 0.55, -0.45, 0.45);
          const pitch = THREE.MathUtils.clamp((0.28 - tmpTarget.y) * 0.35, -0.25, 0.22);
          const curiousTilt = reachBlend * 0.14 * Math.sin(elapsed * 1.6);
          mulLocalAxis(bones.head, axisY, yaw * (1 - hugBlend));
          mulLocalAxis(bones.head, axisZ, -pitch * (1 - hugBlend));
          mulLocalAxis(bones.head, axisX, curiousTilt - springPos.x * 0.4);
        }
      }

      // ORECCHIE pelose reali (scatti naturali + inerzia morbida)
      mulLocalAxis(bones.earL, axisZ, twitchL + Math.sin(elapsed * 2.1) * 0.03 + springPos.y * 0.7 - hugBlend * 0.12);
      mulLocalAxis(bones.earR, axisZ, -twitchR - Math.sin(elapsed * 2.1 + 0.5) * 0.03 - springPos.y * 0.7 + hugBlend * 0.12);

      // PALPEBRE REALI (assi Y esatti verificati dallo scheletro GLB!)
      // In abbraccio gli occhietti si socchiudono beati (~82%), altrimenti battito naturale!
      const closeAmount = Math.min(1, Math.max(hugBlend * 0.84, blinkVal));
      if (closeAmount > 0.01) {
        mulLocalAxis(bones.eyeLidUpL, axisY, -closeAmount * 0.52);
        mulLocalAxis(bones.eyeLidUpR, axisY, closeAmount * 0.52);
        mulLocalAxis(bones.eyeLidDownL, axisY, closeAmount * 0.24);
        mulLocalAxis(bones.eyeLidDownR, axisY, -closeAmount * 0.24);
      }

      // 7. Auto-centraggio preciso su pelvis + appoggio piedini a y=0 (zero salti tra Idle e Hug!)
      if (bones.pelvis && bones.lFoot && bones.rFoot) {
        modelHolder.updateMatrixWorld(true);
        bones.pelvis.getWorldPosition(tmpPelvis);
        bones.lFoot.getWorldPosition(tmpFootL);
        bones.rFoot.getWorldPosition(tmpFootR);
        group.worldToLocal(tmpPelvis);
        group.worldToLocal(tmpFootL);
        group.worldToLocal(tmpFootR);

        let lowestY = Math.min(tmpFootL.y, tmpFootR.y);
        if (uprightWeight < 0.4 && bones.lHand && bones.rHand) {
          bones.lHand.getWorldPosition(tmpHandL);
          bones.rHand.getWorldPosition(tmpHandR);
          group.worldToLocal(tmpHandL);
          group.worldToLocal(tmpHandR);
          lowestY = Math.min(lowestY, tmpHandL.y, tmpHandR.y);
        }

        const swayX = hugBlend * Math.sin(elapsed * 1.45) * 0.012;
        const targetOffX = modelHolder.position.x - tmpPelvis.x + swayX;
        const targetOffZ = modelHolder.position.z - tmpPelvis.z;
        // In idle/reaching poggia sul tavolo (lowestY -> 0.025); in hug centra il busto in braccio (y ~ 0.16)
        const targetOffY =
          hugBlend > 0.5
            ? modelHolder.position.y - tmpPelvis.y + 0.15
            : modelHolder.position.y - lowestY + 0.024;

        const lerpK = hasCenteredOnce ? Math.min(1, safeDt * 12) : 1;
        modelHolder.position.x = THREE.MathUtils.lerp(modelHolder.position.x, targetOffX, lerpK);
        modelHolder.position.y = THREE.MathUtils.lerp(modelHolder.position.y, targetOffY, lerpK);
        modelHolder.position.z = THREE.MathUtils.lerp(modelHolder.position.z, targetOffZ, lerpK);
        hitMesh.position.set(0, hugBlend > 0.5 ? 0.16 : 0.13, 0);
        hasCenteredOnce = true;
      }
    }

    // 7. Cuoricini 3D delicati durante l'abbraccio
    for (const h of hearts) {
      if (hugBlend > 0.35) {
        h.life += safeDt * 0.42;
        if (h.life > 1) h.life -= 1;
        h.mesh.visible = true;
        h.mesh.position.set(
          h.xOff + Math.sin(elapsed * 2.0 + h.phase) * 0.03,
          0.34 + h.life * 0.24,
          0.05 + Math.cos(elapsed * 1.7 + h.phase) * 0.025
        );
        h.mesh.rotation.y = elapsed * 1.4 + h.phase;
        h.mesh.material.opacity = Math.sin(h.life * Math.PI) * 0.65 * hugBlend;
      } else {
        h.mesh.visible = false;
      }
    }
  }

  return { group, hitMesh, update };
}

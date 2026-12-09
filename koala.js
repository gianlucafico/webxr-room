import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

const KOALA_GLB_URL = "./assets/baby_koala_animated.glb";

// Materiali reali del koala da tenere (escludiamo scritte 'Text' e pavimenti 'Material_32' / 'material')
const KEEP_MAT_NAMES = new Set(["koala", "koalaears", "koalafur"]);

// Quaternion delle mani/zampe posteriori calibrate dal GLB (teniamo le braccia aperte in avanti, MAI davanti agli occhi!)
const Q_CLIMB_L_HAND = new THREE.Quaternion(-0.691, 0.113, 0.096, 0.708).normalize();
const Q_CLIMB_R_HAND = new THREE.Quaternion(0.817, 0.04, 0.051, 0.573).normalize();
const Q_CLIMB_L_THIGH = new THREE.Quaternion(0.878, 0.428, 0.119, 0.176).normalize();
const Q_CLIMB_R_THIGH = new THREE.Quaternion(0.851, 0.501, -0.1, -0.125).normalize();
const Q_CLIMB_L_CALF = new THREE.Quaternion(0.0, 0.0, -0.78, 0.626).normalize();
const Q_CLIMB_R_CALF = new THREE.Quaternion(0.0, 0.0, -0.686, 0.728).normalize();

/**
 * Carica `baby_koala_animated.glb` ottimizzato per 72/90 fps fluidi su Meta Quest 3:
 *  - Filtra via le ~160 tracce inutili (Crowd/floor/Text/Nub) dalla clip prima di avviare il mixer
 *  - In Idle scorre dolcemente nella finestra pulita 6.20s..8.50s
 *  - Durante la transizione Idle <-> Abbraccio usa una posa congelata + smoothstep puro (ZERO mixer overhead = zero micro-scatti!)
 *  - In Abbraccio tiene il musetto 100% scoperto e protende le braccine in avanti ad altezza petto con dita dolci e cuoricini
 */
export function createKoala() {
  const group = new THREE.Group();
  const modelHolder = new THREE.Group();
  group.add(modelHolder);

  // Hit-box aderente al corpo del koala
  const hitMesh = new THREE.Mesh(
    new THREE.BoxGeometry(0.22, 0.28, 0.22),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  hitMesh.position.set(0, 0.14, 0);
  hitMesh.userData = { action: "koala" };
  group.add(hitMesh);

  // Cuoricini 3D delicati durante l'abbraccio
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

  let ready = false;
  let mixer = null;
  const allSkeletonNodes = [];
  const uprightPose = new Map(); // node -> { pos: Vector3, quat: Quaternion }
  const idleSnapshot = new Map(); // posa congelata all'inizio transizione per slerp a 0 jitter!
  const idleOffset = new THREE.Vector3();
  const hugOffset = new THREE.Vector3();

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

  const tmpPelvis = new THREE.Vector3();
  const tmpFootL = new THREE.Vector3();
  const tmpFootR = new THREE.Vector3();
  const tmpHandL = new THREE.Vector3();
  const tmpHandR = new THREE.Vector3();

  function computeHolderOffset(includeHands, centerTorso) {
    modelHolder.position.set(0, 0, 0);
    group.updateMatrixWorld(true);
    if (!bones.pelvis || !bones.lFoot || !bones.rFoot) return new THREE.Vector3();
    bones.pelvis.getWorldPosition(tmpPelvis);
    bones.lFoot.getWorldPosition(tmpFootL);
    bones.rFoot.getWorldPosition(tmpFootR);
    modelHolder.worldToLocal(tmpPelvis);
    modelHolder.worldToLocal(tmpFootL);
    modelHolder.worldToLocal(tmpFootR);

    let lowestY = Math.min(tmpFootL.y, tmpFootR.y);
    if (includeHands && bones.lHand && bones.rHand) {
      bones.lHand.getWorldPosition(tmpHandL);
      bones.rHand.getWorldPosition(tmpHandR);
      modelHolder.worldToLocal(tmpHandL);
      modelHolder.worldToLocal(tmpHandR);
      lowestY = Math.min(lowestY, tmpHandL.y, tmpHandR.y);
    }
    return new THREE.Vector3(
      -tmpPelvis.x,
      centerTorso ? -tmpPelvis.y + 0.14 : -lowestY + 0.022,
      -tmpPelvis.z
    );
  }

  function snapshotCurrentAsIdle() {
    for (const node of allSkeletonNodes) {
      let s = idleSnapshot.get(node);
      if (!s) {
        s = { pos: node.position.clone(), quat: node.quaternion.clone() };
        idleSnapshot.set(node, s);
      } else {
        s.pos.copy(node.position);
        s.quat.copy(node.quaternion);
      }
    }
  }

  const loader = new GLTFLoader();
  loader.load(
    KOALA_GLB_URL,
    (gltf) => {
      const root = gltf.scene;

      // 1. Mostra solo le 6 mesh reali del Koala (nasconde scritte e pavimenti showcase)
      root.traverse((obj) => {
        if (obj.isMesh) {
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          const matNames = mats.map((m) => (m?.name || "").toLowerCase());
          const isRealKoala = matNames.some((mn) => KEEP_MAT_NAMES.has(mn));
          if (!isRealKoala) {
            obj.visible = false;
            return;
          }
          obj.frustumCulled = false;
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

        const k = (obj.name || "").toLowerCase().replace(/[^a-z0-9]/g, "");
        if (obj.isBone || k.startsWith("bip001") || k.startsWith("earbone") || k.startsWith("eyelid") || k.startsWith("eye")) {
          allSkeletonNodes.push(obj);
        }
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

      root.scale.setScalar(1.48);
      modelHolder.add(root);

      // 2. Filtra via tracce inutili (Crowd/floor/Text/Gaze/humanScale) per massima fluidità su Quest 3!
      if (gltf.animations && gltf.animations.length > 0) {
        const src = gltf.animations[0];
        const filteredTracks = src.tracks.filter((tr) => {
          const low = tr.name.toLowerCase();
          if (low.includes("crowd") || low.includes("floor") || low.includes("gaze") || low.includes("humanscale") || low.includes("nub")) {
            return false;
          }
          return true;
        });
        const cleanClip = new THREE.AnimationClip("KoalaClean", src.duration, filteredTracks);

        mixer = new THREE.AnimationMixer(root);
        const fullAction = mixer.clipAction(cleanClip);
        fullAction.play();

        // Campiona UNA SOLA VOLTA la posa verticale Upright a t = 2.0s
        mixer.setTime(2.0);
        for (const node of allSkeletonNodes) {
          uprightPose.set(node, {
            pos: node.position.clone(),
            quat: node.quaternion.clone(),
          });
        }
        hugOffset.copy(computeHolderOffset(false, true));

        // Campiona Idle pulita a t = 7.3s
        mixer.setTime(7.3);
        snapshotCurrentAsIdle();
        idleOffset.copy(computeHolderOffset(true, false));
        modelHolder.position.copy(idleOffset);
      }

      ready = true;
    },
    undefined,
    (err) => {
      console.error("Errore caricamento baby_koala_animated.glb:", err);
    }
  );

  // Stato animazione
  let elapsed = 0;
  let idleClock = 0;
  let prevState = "idle";
  let hugProgress = 0; // 0..1 lineare
  let hugBlend = 0;    // smoothstep(hugProgress)
  let blinkTimer = 2.4;
  let doubleBlinkQueued = false;
  let blinkVal = 0;
  let earTwitchL = 2.1;
  let earTwitchR = 3.7;

  const tmpTarget = new THREE.Vector3();
  const tmpQ = new THREE.Quaternion();
  const axisX = new THREE.Vector3(1, 0, 0);
  const axisY = new THREE.Vector3(0, 1, 0);
  const axisZ = new THREE.Vector3(0, 0, 1);

  function mulLocalAxis(bone, axis, angle) {
    if (!bone || Math.abs(angle) < 1e-5) return;
    tmpQ.setFromAxisAngle(axis, angle);
    bone.quaternion.multiply(tmpQ);
  }

  function update(dt, state = "idle", userWorldPos = null) {
    const safeDt = Math.min(dt, 0.033); // cap stretto a 33ms per zero salti nei frame
    elapsed += safeDt;

    // Quando parte la transizione da Idle a Hug, congela esattamente la posa Idle corrente
    // così il passaggio da Idle -> Hug e Hug -> Idle NON chiama mixer.setTime() = 0 micro-scatti!
    if (ready && prevState === "idle" && state === "hugged" && hugProgress <= 0.01) {
      snapshotCurrentAsIdle();
    }
    prevState = state;

    const dir = state === "hugged" ? 1 : -1;
    hugProgress = THREE.MathUtils.clamp(hugProgress + dir * safeDt * 1.25, 0, 1);
    hugBlend = hugProgress * hugProgress * (3 - 2 * hugProgress);

    if (ready && mixer) {
      if (hugBlend === 0) {
        // 100% Idle puro sulla timeline pulita (6.20s .. 8.50s)
        idleClock += safeDt;
        const idlePhase = 0.5 - 0.5 * Math.cos(idleClock * 1.05);
        mixer.setTime(6.20 + idlePhase * 2.30);
      } else if (hugBlend >= 1) {
        // 100% Upright puro (copia diretta senza chiamare il mixer!)
        for (const [node, up] of uprightPose.entries()) {
          node.position.copy(up.pos);
          node.quaternion.copy(up.quat);
        }
      } else {
        // Transizione pura e vellutata tra idleSnapshot e uprightPose (ZERO chiamate mixer!)
        for (const [node, up] of uprightPose.entries()) {
          const id = idleSnapshot.get(node);
          if (id) {
            node.position.lerpVectors(id.pos, up.pos, hugBlend);
            node.quaternion.slerpQuaternions(id.quat, up.quat, hugBlend);
          }
        }
      }

      // Centraggio statico interpolato (ZERO feedback loop!)
      modelHolder.position.lerpVectors(idleOffset, hugOffset, hugBlend);
      if (hugBlend > 0) {
        modelHolder.position.x += hugBlend * Math.sin(elapsed * 1.35) * 0.007;
      }
      hitMesh.position.set(0, THREE.MathUtils.lerp(0.13, 0.16, hugBlend), 0);

      // Battito di palpebre organico & micro-scatti orecchie
      blinkTimer -= safeDt;
      if (blinkTimer <= 0) {
        if (doubleBlinkQueued) {
          doubleBlinkQueued = false;
          blinkTimer = 2.8 + Math.random() * 3.0;
        } else {
          doubleBlinkQueued = Math.random() < 0.25;
          blinkTimer = doubleBlinkQueued ? 0.22 : 2.6 + Math.random() * 3.2;
        }
        blinkVal = 1.0;
      }
      blinkVal = Math.max(0, blinkVal - safeDt * 7.2);

      earTwitchL -= safeDt;
      if (earTwitchL < -0.22) earTwitchL = 2.4 + Math.random() * 3.6;
      earTwitchR -= safeDt;
      if (earTwitchR < -0.22) earTwitchR = 2.9 + Math.random() * 4.0;
      const twitchL = earTwitchL < 0 ? Math.sin((earTwitchL / -0.22) * Math.PI) * 0.12 : 0;
      const twitchR = earTwitchR < 0 ? Math.sin((earTwitchR / -0.22) * Math.PI) * 0.12 : 0;

      // Layer procedurale ABBRACCIO: braccine ABBASSATE e protese in avanti (musetto 100% libero!)
      const cuddlePulse = Math.sin(elapsed * 2.0);

      if (hugBlend > 0) {
        // Leggera curva affettuosa sulla colonna (senza aprire il gap sulla pancia!)
        for (const sp of bones.spines) {
          mulLocalAxis(sp, axisZ, -hugBlend * (0.025 + cuddlePulse * 0.008));
          mulLocalAxis(sp, axisX, hugBlend * Math.sin(elapsed * 1.35) * 0.018);
        }

        // Braccia protese in avanti ad altezza petto/spalle (NON più davanti agli occhi!)
        const hugWave = cuddlePulse * 0.045;
        // Abbassa e apre le spalle in avanti verso di te
        mulLocalAxis(bones.lUpperArm, axisZ, hugBlend * (0.28 + hugWave));
        mulLocalAxis(bones.rUpperArm, axisZ, hugBlend * (0.28 + hugWave));
        mulLocalAxis(bones.lUpperArm, axisY, hugBlend * (-0.18 + hugWave * 0.6));
        mulLocalAxis(bones.rUpperArm, axisY, hugBlend * (0.18 - hugWave * 0.6));
        // Avambracci leggermente distesi in avanti (+Z) per abbracciarti lasciando libero il viso!
        mulLocalAxis(bones.lForearm, axisZ, hugBlend * (0.32 + hugWave));
        mulLocalAxis(bones.rForearm, axisZ, hugBlend * (0.32 + hugWave));

        if (bones.lHand) bones.lHand.quaternion.slerp(Q_CLIMB_L_HAND, hugBlend * 0.55);
        if (bones.rHand) bones.rHand.quaternion.slerp(Q_CLIMB_R_HAND, hugBlend * 0.55);

        // Dita leggermente chiuse in modo tenero
        const fingerGrip = -hugBlend * (0.36 + cuddlePulse * 0.05);
        for (const f of bones.fingers) mulLocalAxis(f, axisZ, fingerGrip);

        // Zampette posteriori raccolte dolcemente
        if (bones.lThigh) bones.lThigh.quaternion.slerp(Q_CLIMB_L_THIGH, hugBlend * 0.65);
        if (bones.rThigh) bones.rThigh.quaternion.slerp(Q_CLIMB_R_THIGH, hugBlend * 0.65);
        if (bones.lCalf) bones.lCalf.quaternion.slerp(Q_CLIMB_L_CALF, hugBlend * 0.65);
        if (bones.rCalf) bones.rCalf.quaternion.slerp(Q_CLIMB_R_CALF, hugBlend * 0.65);
      }

      // Testa: transizione 100% continua tra sguardo idle e coccola dolce
      if (bones.head) {
        let idleYaw = 0;
        if (userWorldPos && hugBlend < 1) {
          tmpTarget.copy(userWorldPos);
          group.worldToLocal(tmpTarget);
          idleYaw = THREE.MathUtils.clamp(Math.atan2(tmpTarget.x, Math.max(0.2, tmpTarget.z)) * 0.28, -0.28, 0.28);
        }
        const blendYaw = idleYaw * (1 - hugBlend) + Math.sin(elapsed * 1.1) * 0.10 * hugBlend;
        mulLocalAxis(bones.head, axisY, blendYaw);
        if (hugBlend > 0) {
          mulLocalAxis(bones.head, axisX, hugBlend * (0.20 + Math.sin(elapsed * 1.35) * 0.05));
          mulLocalAxis(bones.head, axisZ, -hugBlend * (0.06 + Math.sin(elapsed * 1.7) * 0.025));
        }
      }

      // Orecchie (micro-scatti delicati)
      mulLocalAxis(bones.earL, axisZ, twitchL - hugBlend * 0.08);
      mulLocalAxis(bones.earR, axisZ, -twitchR + hugBlend * 0.08);

      // Palpebre reali (battito naturale in idle, socchiusi dolci in abbraccio)
      const closeAmount = Math.min(1, Math.max(hugBlend * 0.72, blinkVal));
      if (closeAmount > 0.01) {
        mulLocalAxis(bones.eyeLidUpL, axisY, -closeAmount * 0.48);
        mulLocalAxis(bones.eyeLidUpR, axisY, closeAmount * 0.48);
        mulLocalAxis(bones.eyeLidDownL, axisY, closeAmount * 0.22);
        mulLocalAxis(bones.eyeLidDownR, axisY, -closeAmount * 0.22);
      }
    }

    // Cuoricini 3D delicati durante l'abbraccio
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

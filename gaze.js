import * as THREE from "three";

// Occhi che seguono sempre l'osservatore (in AR: le due pupille reali del visore).
// Usato dagli asset del catalogo con "gaze": {...} in assets.json.
// Tutte le misure sono frazioni, così valgono a qualsiasi scala dell'oggetto:
//   y = altezza occhi (0..1 dell'altezza), z = arretramento dal muso (frazione profondità),
//   gap = semidistanza occhi (frazione della dimensione max), r = raggio (idem),
//   x = spostamento laterale (idem), front = +1 muso verso +Z del modello, -1 verso -Z.
const MAX_GAZE = 1.05; // ~60°

const eyeWhiteMat = new THREE.MeshPhysicalMaterial({ color: 0xf4efe4, roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.08 });
const pupilMat = new THREE.MeshPhysicalMaterial({ color: 0x050505, roughness: 0.1, clearcoat: 1 });
const glintMat = new THREE.MeshBasicMaterial({ color: 0xffffff });

function makeEye(irisColor) {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.SphereGeometry(1, 32, 22), eyeWhiteMat));
  const iris = new THREE.Mesh(
    new THREE.SphereGeometry(0.60, 28, 18),
    new THREE.MeshPhysicalMaterial({ color: irisColor, roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.06 })
  );
  iris.position.z = 0.80; iris.scale.z = 0.22; g.add(iris);
  const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.28, 20, 14), pupilMat);
  pupil.position.z = 0.895; pupil.scale.z = 0.18; g.add(pupil);
  const glint = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), glintMat);
  glint.position.set(0.20, 0.23, 0.94); g.add(glint);
  return g;
}

/**
 * @param parent  gruppo (scalato) a cui agganciare gli occhi
 * @param box     Box3 del modello nello spazio di `parent` (già centrato)
 */
export function createGaze(parent, box, cfg = {}) {
  const c = { x: 0, y: 0.70, z: 0.14, gap: 0.10, r: 0.035, front: 1, iris: 0x3a1f10, ...cfg };
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const maxDim = Math.max(size.x, size.y, size.z);
  const front = c.front >= 0 ? 1 : -1;

  const eyeL = makeEye(c.iris), eyeR = makeEye(c.iris);
  const zFront = center.z + front * size.z / 2;
  const ez = zFront - front * c.z * size.z;
  const ey = box.min.y + c.y * size.y;
  const ex = center.x + c.x * maxDim;
  eyeL.position.set(ex + c.gap * maxDim, ey, ez);
  eyeR.position.set(ex - c.gap * maxDim, ey, ez);
  eyeL.scale.setScalar(c.r * maxDim);
  eyeR.scale.setScalar(c.r * maxDim);
  parent.add(eyeL, eyeR);

  const rest = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), front > 0 ? 0 : Math.PI);
  const tgt = new THREE.Vector3(), tL = new THREE.Vector3(), tR = new THREE.Vector3(), q = new THREE.Quaternion();

  function aim(eye, target) {
    eye.lookAt(target);
    const dot = Math.min(1, Math.abs(eye.quaternion.dot(rest)));
    const ang = 2 * Math.acos(dot);
    if (ang > MAX_GAZE) {
      q.copy(eye.quaternion);
      eye.quaternion.slerpQuaternions(rest, q, MAX_GAZE / ang);
    }
  }

  function update(renderer, camera, t) {
    let l = null, r = null;
    if (renderer.xr.isPresenting) {
      const xc = renderer.xr.getCamera();
      if (xc.cameras && xc.cameras.length >= 2) {
        l = xc.cameras[0].getWorldPosition(tL);
        r = xc.cameras[1].getWorldPosition(tR);
      }
    }
    if (!l) { camera.getWorldPosition(tgt); l = tL.copy(tgt); r = tR.copy(tgt); }
    const jx = Math.sin(t * 0.9) * 0.0012 + Math.sin(t * 2.1 + 1.7) * 0.0006;
    const jy = Math.sin(t * 1.1 + 0.4) * 0.0009;
    l.x += jx; l.y += jy; r.x += jx; r.y += jy;
    parent.updateWorldMatrix(true, false);
    // l'occhio sinistro dell'oggetto (+X, visto di fronte) guarda l'occhio destro dell'utente
    aim(eyeL, front > 0 ? r : l);
    aim(eyeR, front > 0 ? l : r);
  }
  return { update, eyes: [eyeL, eyeR], cfg: c };
}

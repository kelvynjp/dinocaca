// Humanos, ovo, carne e frutas. Todos olham para +Z; humanos têm 1,8 de altura. Os dinossauros ficam em dinos.js.
import * as THREE from '../vendor/three.module.js';
import * as T from './textures.js';
import { V, col, smooth, wob, Rig, ball, addBlob, finish } from './rig.js';

export function buildHuman({ shirt = 0x8a6a45, hat = 0x9a8556, dart = 0xffd166 } = {}) {
  const r = new Rig(), out = col(0), SK = col([0xd9a27c, 0xa8714a, 0x6b4430][Math.floor(Math.random() * 3)]), HAIR = col([0x2a1c12, 0x4a3018, 0x15100c][Math.floor(Math.random() * 3)]);
  const SH = col(shirt), PANT = col(0x57503a), BOOT = col(0x2c2018), BELT = col(0x33231a), METAL = col(0x35383b), WOOD = col(0x4f321d), HAT = col(hat), PACK = col(0x4b4d33);
  r.bone('hips', V(0, 0.94, 0)); r.bone('chest', V(0, 1.15, 0), 'hips'); r.bone('head', V(0, 1.5, 0.01), 'chest');
  const fold = (p, k = 0.1) => 1 + wob(p.x * 16, p.y * 14, p.z * 16) * k;

  r.tube([[0, 0.82, 0, 0.12, 0.09, 0.09, 0], [0, 0.9, 0, 0.172, 0.12, 0.115, 0], [0, 1.0, 0, 0.158, 0.11, 0.105, 0.3], [0, 1.12, 0.005, 0.158, 0.105, 0.11, 0.8], [0, 1.28, 0.005, 0.19, 0.115, 0.125, 1], [0, 1.39, 0, 0.185, 0.1, 0.1, 1], [0, 1.455, 0, 0.1, 0.07, 0.065, 1], [0, 1.49, 0, 0.066, 0.062, 0.06, 1]],
    ['hips', 'chest'], (up, t, p) => out.copy(p.y < 0.955 ? PANT : p.y < 1.0 ? BELT : SH).multiplyScalar(fold(p)), { seg: 16, uv: [4, 4] });
  r.tube([[0, 1.45, 0, 0.056, 0.054, 0.054, 0], [0, 1.55, 0.008, 0.05, 0.05, 0.05, 1]], ['chest', 'head'], () => SK, { seg: 10, uv: [1, 1] });
  // Cabeça
  r.tube([[0, 1.525, 0.03, 0.02, 0.02, 0.02, 0], [0, 1.545, 0.032, 0.056, 0.05, 0.06, 0], [0, 1.6, 0.015, 0.078, 0.092, 0.092, 0], [0, 1.67, 0.01, 0.085, 0.1, 0.1, 0], [0, 1.74, 0.0, 0.08, 0.095, 0.092, 0], [0, 1.79, -0.005, 0.04, 0.05, 0.05, 0], [0, 1.8, -0.005, 0.002, 0.002, 0.002, 0]],
    ['head'], (up, t, p) => out.copy(p.y > 1.63 && up > -0.1 && p.z < 0.02 ? HAIR : SK).multiplyScalar(p.y < 1.585 && up < 0 ? 0.82 : 1), { seg: 16, uv: [1, 1] });
  r.rigid(ball(0.018, 0, 1.645, 0.112, 0.85, 1.35, 1), 'head', SK);
  r.rigid(ball(0.022, 0, 1.592, 0.098, 1.25, 0.28, 0.5), 'head', col(0x7d3f34));
  for (const x of [-1, 1]) {
    r.rigid(ball(0.013, x * 0.033, 1.675, 0.097, 1.2, 0.8, 0.8), 'head', col(0xe8e2d8));
    r.rigid(ball(0.0075, x * 0.033, 1.675, 0.107, 1, 1, 0.7, 6), 'head', col(0x1a120c));
    r.rigid(ball(0.017, x * 0.034, 1.697, 0.1, 1.25, 0.28, 0.5), 'head', HAIR);
    r.rigid(ball(0.02, x * 0.086, 1.655, 0.005, 0.45, 1.2, 0.8), 'head', SK);
  }
  // Chapéu de aba curva
  const profile = [[0.001, 0.115], [0.05, 0.12], [0.082, 0.1], [0.097, 0.02], [0.1, 0], [0.15, -0.012], [0.195, 0.006], [0.198, 0], [0.15, -0.02], [0.095, -0.012]].map(([x, y]) => new THREE.Vector2(x, y));
  const lathe = new THREE.LatheGeometry(profile.reverse(), 20), lp = lathe.attributes.position;
  for (let i = 0; i < lp.count; i++) { const x = lp.getX(i); lp.setY(i, lp.getY(i) + Math.max(0, Math.abs(x) - 0.11) ** 2 * 7); }
  lathe.computeVertexNormals();
  r.rigid(lathe.translate(0, 1.725, 0), 'head', HAT);
  r.rigid(new THREE.CylinderGeometry(0.099, 0.101, 0.026, 18, 1, true).translate(0, 1.742, 0), 'head', BELT);

  // Pernas com joelho
  const legs = [];
  for (const [side, x] of [['L', 1], ['R', -1]]) {
    const X = x * 0.095;
    r.bone('th' + side, V(X, 0.9, 0), 'hips'); r.bone('sh' + side, V(X, 0.5, 0.01), 'th' + side); r.bone('ft' + side, V(X, 0.09, -0.01), 'sh' + side);
    r.tube([[X * 0.8, 0.94, 0, 0.08, 0.1, 0.1, 0.4], [X, 0.82, 0, 0.092, 0.1, 0.105, 1], [X, 0.65, 0.008, 0.078, 0.085, 0.085, 1], [X, 0.5, 0.012, 0.062, 0.068, 0.062, 1.5], [X, 0.36, 0, 0.064, 0.062, 0.076, 2], [X, 0.27, -0.004, 0.062, 0.062, 0.068, 2], [X, 0.1, -0.008, 0.05, 0.054, 0.056, 2.4], [X, 0.03, -0.006, 0.05, 0.05, 0.06, 3], [X, 0.004, -0.006, 0.02, 0.02, 0.02, 3]],
      ['hips', 'th' + side, 'sh' + side, 'ft' + side], (up, t, p) => out.copy(p.y > 0.3 ? PANT : BOOT).multiplyScalar(fold(p, 0.13)), { seg: 12, sub: 3, uv: [2, 4] });
    r.tube([[X, 0.045, -0.055, 0.04, 0.04, 0.04, 0], [X, 0.05, 0.03, 0.05, 0.05, 0.045, 0], [X, 0.038, 0.12, 0.05, 0.034, 0.034, 0], [X, 0.03, 0.17, 0.02, 0.016, 0.022, 0]], ['ft' + side], () => BOOT, { seg: 10, sub: 3, uv: [1, 1] });
    legs.push([r.bones['th' + side], r.bones['sh' + side], r.bones['ft' + side]]);
  }

  // Braços já na posição de segurar o rifle (lado direito é -X)
  const sleeve = (t) => (t < 0.52 ? SH : SK);
  const arm = (pts) => { r.tube(pts, ['chest'], (up, t, p) => out.copy(sleeve(t)).multiplyScalar(fold(p, 0.08)), { seg: 10, uv: [2, 3] }); const e = pts[pts.length - 1]; r.rigid(ball(0.04, e[0], e[1], e[2], 0.8, 1, 1.2), 'chest', SK); };
  arm([[-0.16, 1.4, 0, 0.055, 0.06, 0.06, 0], [-0.225, 1.35, 0, 0.06, 0.06, 0.06, 0], [-0.265, 1.18, 0.0, 0.05, 0.05, 0.05, 0], [-0.2, 1.13, 0.14, 0.04, 0.04, 0.04, 0], [-0.135, 1.195, 0.25, 0.03, 0.03, 0.03, 0]]);
  arm([[0.16, 1.4, 0, 0.055, 0.06, 0.06, 0], [0.225, 1.34, 0.03, 0.058, 0.058, 0.058, 0], [0.19, 1.2, 0.2, 0.047, 0.047, 0.047, 0], [0.07, 1.19, 0.37, 0.038, 0.038, 0.038, 0], [-0.07, 1.225, 0.49, 0.03, 0.03, 0.03, 0]]);
  // Rifle tranquilizante
  const gx = -0.11, cyl = (rad, len, y, z, c, seg = 10) => r.rigid(new THREE.CylinderGeometry(rad, rad, len, seg).rotateX(Math.PI / 2).translate(gx, y, z), 'chest', c);
  r.tube([[gx, 1.235, 0.03, 0.02, 0.055, 0.055, 0], [gx, 1.25, 0.18, 0.02, 0.035, 0.035, 0], [gx, 1.265, 0.32, 0.024, 0.035, 0.035, 0], [gx, 1.265, 0.6, 0.02, 0.022, 0.024, 0], [gx, 1.268, 0.68, 0.01, 0.01, 0.01, 0]], ['chest'], () => WOOD, { seg: 10, sub: 3, uv: [1, 3] });
  cyl(0.013, 0.72, 1.285, 0.72, METAL); cyl(0.02, 0.09, 1.285, 1.05, METAL); cyl(0.019, 0.24, 1.35, 0.3, METAL); cyl(0.026, 0.05, 1.35, 0.43, METAL);
  cyl(0.02, 0.1, 1.225, 0.52, col(dart));
  // Mochila, alças e apito no peito
  r.tube([[0, 1.02, -0.17, 0.1, 0.05, 0.05, 0], [0, 1.06, -0.18, 0.135, 0.075, 0.075, 0], [0, 1.3, -0.18, 0.13, 0.075, 0.07, 0], [0, 1.4, -0.16, 0.09, 0.05, 0.04, 0], [0, 1.41, -0.16, 0.002, 0.002, 0.002, 0]], ['chest'], (up, t, p) => out.copy(PACK).multiplyScalar(fold(p, 0.12)), { seg: 12, uv: [2, 2] });
  for (const x of [-1, 1]) r.tube([[x * 0.09, 1.38, -0.12, 0.018, 0.006, 0.006, 0], [x * 0.1, 1.455, -0.02, 0.018, 0.006, 0.006, 0], [x * 0.1, 1.38, 0.108, 0.018, 0.006, 0.006, 0], [x * 0.115, 1.2, 0.118, 0.018, 0.006, 0.006, 0], [x * 0.15, 1.06, 0.04, 0.018, 0.006, 0.006, 0]], ['chest'], () => BELT, { seg: 6, sub: 3, uv: [1, 2] });
  r.rigid(ball(0.017, 0, 1.31, 0.128, 1.5, 1, 1), 'chest', col(0xb9bec2));

  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, map: T.clothTex(), roughness: 0.85 });
  const root = new THREE.Group(), tilt = new THREE.Group();
  tilt.add(r.build(mat));
  root.add(tilt);
  addBlob(root, 0.45, 0.45);

  // Facho visível: apaga aos poucos com a distância (luz real fica em lights.js)
  const LEN = 9, coneGeo = new THREE.CylinderGeometry(0.03, 1.7, LEN, 20, 6, true).rotateX(-Math.PI / 2).translate(0, 0, LEN / 2), cp = coneGeo.attributes.position, cc = new Float32Array(cp.count * 3);
  for (let i = 0; i < cp.count; i++) cc.fill(Math.pow(1 - cp.getZ(i) / LEN, 2.2), i * 3, i * 3 + 3);
  coneGeo.setAttribute('color', new THREE.BufferAttribute(cc, 3));
  const lampMat = new THREE.MeshBasicMaterial({ color: 0xfff0c4, vertexColors: true, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false });
  const lamp = new THREE.Mesh(coneGeo, lampMat);
  lamp.position.set(gx, 1.3, 1.05);
  lamp.rotation.x = 0.06;
  lamp.visible = false;
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), new THREE.MeshBasicMaterial({ color: 0xfff6dc, fog: false }));
  bulb.position.copy(lamp.position);
  bulb.visible = false;
  tilt.add(lamp, bulb);

  const J = r.bones;
  let phase = Math.random() * 6;
  return {
    root, mat, recoil: 0,
    setLamp(v) { lamp.visible = bulb.visible = v > 0.05; lampMat.opacity = v * 0.2; },
    animate(dt, speed, sleep = 0) {
      phase += dt * (1.6 + speed * 9.5);
      const k = Math.min(1, speed) * (1 - sleep), breath = Math.sin(phase * 0.8) * (1 - k);
      legs.forEach(([th, sh, ft], i) => {
        const p = phase + i * Math.PI, swing = Math.sin(p), lift = Math.max(0, Math.cos(p));
        th.rotation.x = -swing * 0.72 * k - lift * 0.25 * k - sleep * 0.15 * i;
        sh.rotation.x = (0.12 + lift * 1.15) * k + sleep * 0.35 * i;
        ft.rotation.x = (swing * 0.2 - 0.05) * k + sleep * 0.4;
      });
      this.recoil = Math.max(0, this.recoil - dt * 5);
      J.hips.rotation.y = Math.sin(phase) * 0.1 * k;
      J.chest.rotation.set(k * 0.1 + breath * 0.012 - this.recoil * 0.13, -Math.sin(phase) * 0.12 * k, 0);
      J.head.rotation.set(-k * 0.08 + sleep * 0.2, Math.sin(phase * 0.3) * 0.3 * (1 - k) * (1 - sleep), 0);
      tilt.position.set(0, Math.abs(Math.cos(phase)) * 0.045 * k - 0.02 * k + sleep * 0.16, sleep * 0.8);
      tilt.rotation.x = -sleep * 1.5; // deita de costas
      if (sleep > 0) lamp.visible = bulb.visible = false;
    },
    dispose() { finish(root, [mat, lampMat, bulb.material]); },
  };
}

export function buildEgg() {
  const g = new THREE.Group(), n = 26;
  const shell = new THREE.SphereGeometry(0.42, n, 14, 0, Math.PI * 2, Math.PI * 0.55, Math.PI * 0.45), p = shell.attributes.position, c = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const a = Math.atan2(p.getZ(i), p.getX(i));
    if (i <= n) p.setY(i, p.getY(i) + Math.abs(Math.sin(a * 6.5)) * 0.14 - 0.03); // borda quebrada
    const v = wob(p.getX(i) * 22, p.getY(i) * 22, p.getZ(i) * 22) > 0.4 ? 0.5 : 0.86;
    c.set([v, v * 0.93, v * 0.77], i * 3);
  }
  shell.setAttribute('color', new THREE.BufferAttribute(c, 3));
  shell.scale(1, 1.2, 1).translate(0, 0.47, 0).computeVertexNormals();
  const mats = [new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.6 }), new THREE.MeshStandardMaterial({ map: T.barkTex(), color: 0xb59a72, roughness: 1 })];
  g.add(new THREE.Mesh(shell, mats[0]));
  const twigs = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.018, 0.028, 0.9, 5).rotateZ(Math.PI / 2), mats[1], 70), o = new THREE.Object3D();
  for (let i = 0; i < 70; i++) {
    const a = Math.random() * 6.28, d = 0.5 + Math.random() * 0.32;
    o.position.set(Math.cos(a) * d, 0.04 + Math.random() * 0.17, Math.sin(a) * d);
    o.rotation.set(0, -a + Math.PI / 2 + (Math.random() - 0.5) * 0.9, (Math.random() - 0.5) * 0.35);
    o.updateMatrix(); twigs.setMatrixAt(i, o.matrix);
  }
  g.add(twigs);
  g.traverse((m) => { if (m.isMesh) m.castShadow = m.receiveShadow = true; });
  return { root: g, dispose() { finish(g, mats); twigs.dispose(); } };
}

/** Pedaço de carne com osso. */
export function buildMeat() {
  const r = new Rig(), out = col(0), FLESH = col(0x8c2f26), FAT = col(0xd9a48c), BONE = col(0xe6dcc4);
  r.bone('m', V(0, 0, 0));
  r.tube([[-0.3, 0.17, 0, 0.02, 0.03, 0.03, 0], [-0.22, 0.18, 0, 0.12, 0.13, 0.12, 0], [0, 0.19, 0.01, 0.2, 0.18, 0.17, 0], [0.18, 0.18, 0, 0.13, 0.13, 0.12, 0], [0.32, 0.17, 0, 0.05, 0.05, 0.05, 0], [0.34, 0.17, 0, 0.002, 0.002, 0.002, 0]].map(([x, y, z, ...k]) => [z, y, x, ...k]),
    ['m'], (up, t, p) => { const n = wob(p.x * 18, p.y * 20, p.z * 15); return out.copy(FLESH).lerp(FAT, smooth(0.15, 0.6, n) * 0.75).multiplyScalar(0.9 + n * 0.2); }, { seg: 16, uv: [2, 2] });
  r.tube([[0, 0.17, 0.24, 0.035, 0.035, 0.035, 0], [0, 0.17, 0.5, 0.03, 0.03, 0.03, 0]], ['m'], () => BONE, { seg: 10, uv: [1, 1] });
  for (const x of [-1, 1]) r.rigid(ball(0.045, x * 0.03, 0.17, 0.53), 'm', BONE);
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, map: T.clothTex(), roughness: 0.38 }), root = new THREE.Group();
  root.add(r.build(mat));
  addBlob(root, 0.4, 0.5);
  return { root, mat, dispose() { finish(root, [mat]); } };
}

/** Frutas caídas no chão, com folhas. kind: 'maca', 'banana' ou 'manga'. */
export function buildFruit(kind) {
  const r = new Rig(), out = col(0), STEM = col(0x4a3319), LEAF = col(0x3f6a24);
  r.bone('m', V(0, 0, 0));
  /** Fruta de revolução: perfil [altura, raio], levemente tombada. */
  const fruit = (profile, x, y, z, tilt, turn, color) => {
    const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(tilt, turn, 0, 'YXZ')).setPosition(x, y, z);
    const g = new THREE.LatheGeometry(profile.map(([h, w]) => new THREE.Vector2(w, h)), 22).toNonIndexed();
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i += 3) { // cor por face, a partir da posição na própria fruta
      const c = color((p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3, Math.atan2(p.getZ(i + 1), p.getX(i + 1)));
      const t = new THREE.BufferGeometry();
      for (const k of ['position', 'normal', 'uv']) { const a = g.attributes[k], s = a.itemSize; t.setAttribute(k, new THREE.Float32BufferAttribute(a.array.slice(i * s, (i + 3) * s), s)); }
      r.rigid(t.applyMatrix4(m), 'm', c);
    }
    g.dispose();
    r.rigid(new THREE.CylinderGeometry(0.008, 0.012, 0.09, 6).translate(0, profile[profile.length - 1][0] + 0.03, 0).applyMatrix4(m), 'm', STEM);
  };
  const spots = [[-0.17, 0.02, 0.35, 0.4], [0.17, 0.05, -0.4, 2.1], [0.01, 0.24, 0.9, 4], [0.0, -0.22, -0.7, 5.2]];
  if (kind === 'maca') {
    const RED = col(0xb3161c), DEEP = col(0x7a0d14), GOLD = col(0xd9a63a);
    const shape = [[-0.115, 0.001], [-0.13, 0.05], [-0.115, 0.1], [-0.05, 0.148], [0.03, 0.165], [0.1, 0.14], [0.135, 0.085], [0.125, 0.04], [0.095, 0.001]];
    const paint = (h, k) => out.copy(RED).lerp(DEEP, 0.25 + 0.2 * Math.sin(k * 3) + 0.4 * smooth(0, -0.12, h)).lerp(GOLD, smooth(0.1, 0.14, h) * 0.3).clone();
    spots.forEach(([x, z, t, a]) => fruit(shape, x, 0.15, z, t, a, paint));
    fruit(shape, 0, 0.36, 0.02, 0.2, 1, paint);
  } else if (kind === 'manga') {
    const GREEN = col(0x6f8c2a), ORANGE = col(0xe08a1e), BLUSH = col(0xb8322a);
    const shape = [[-0.2, 0.001], [-0.185, 0.055], [-0.13, 0.11], [-0.03, 0.15], [0.07, 0.148], [0.15, 0.1], [0.19, 0.045], [0.198, 0.001]];
    const paint = (h, k) => out.copy(ORANGE).lerp(BLUSH, smooth(-0.1, 0.8, Math.sin(k)) * 0.85).lerp(GREEN, smooth(-0.02, -0.19, h) * 0.8).clone();
    spots.forEach(([x, z, t, a]) => fruit(shape, x, 0.15, z, 1.35 + t * 0.15, a, paint));
    fruit(shape, 0, 0.37, 0.02, 1.3, 0.8, paint);
  } else { // cacho de bananas
    const YELLOW = col(0xe3b51f), GREEN = col(0x8d9a2c), TIP = col(0x3a2a14);
    for (let i = 0; i < 9; i++) {
      const row = i < 5 ? 0 : 1, a = (row ? i - 6.5 : i - 2) * 0.36, d = 0.4 + row * 0.02, y = 0.09 + row * 0.12, s = Math.sin(a), c = Math.cos(a), p = (q, h) => [s * q * d, y + h, c * q * d - 0.2];
      r.tube([[...p(0, 0.11), 0.022, 0.022, 0.022, 0], [...p(0.18, 0.09), 0.034, 0.034, 0.034, 0], [...p(0.45, 0.01), 0.056, 0.054, 0.054, 0], [...p(0.8, 0.0), 0.055, 0.053, 0.053, 0], [...p(1.08, 0.08), 0.035, 0.035, 0.035, 0], [...p(1.18, 0.14), 0.014, 0.014, 0.014, 0], [...p(1.19, 0.145), 0.001, 0.001, 0.001, 0]], ['m'],
        (up, t) => out.copy(YELLOW).lerp(GREEN, smooth(0.22, 0.02, t) * 0.8).lerp(TIP, smooth(0.92, 0.97, t)).multiplyScalar(0.96 + 0.06 * Math.sin(t * 40)), { seg: 9, sub: 4, uv: [1, 2] });
    }
    r.tube([[0, 0.17, -0.2, 0.05, 0.05, 0.05, 0], [0, 0.25, -0.25, 0.035, 0.035, 0.035, 0], [0, 0.31, -0.34, 0.03, 0.03, 0.03, 0], [0, 0.315, -0.35, 0.001, 0.001, 0.001, 0]], ['m'], () => STEM, { seg: 8 });
  }
  for (let i = 0; i < 4; i++) { // folhas em volta
    const a = i * 1.7 + 0.6, x = Math.cos(a), z = Math.sin(a), q = (d, h) => [x * d, h, z * d];
    r.tube([[...q(0.2, 0.05), 0.01, 0.01, 0.01, 0], [...q(0.36, 0.09), 0.075, 0.006, 0.006, 0], [...q(0.5, 0.06), 0.05, 0.006, 0.006, 0], [...q(0.6, 0.02), 0.002, 0.002, 0.002, 0]], ['m'], () => LEAF, { seg: 8, sub: 3 });
  }
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.36 }), root = new THREE.Group();
  root.add(r.build(mat));
  addBlob(root, 0.45, 0.45);
  return { root, mat, dispose() { finish(root, [mat]); } };
}

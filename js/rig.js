// Kit para montar personagens com pele contínua e esqueleto (uma única chamada de desenho cada).
import * as THREE from '../vendor/three.module.js';
import * as T from './textures.js';

export const V = (x, y, z) => new THREE.Vector3(x, y, z);
export const col = (hex) => new THREE.Color(hex);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** Ruído barato e contínuo para manchas e listras. */
export const wob = (x, y, z) => Math.sin(x * 1.7 + Math.sin(y * 2.3)) * 0.4 + Math.sin(y * 2.9 + z * 1.3 + Math.sin(x)) * 0.35 + Math.sin(z * 3.7 + x * 0.6) * 0.25;

/** Monta a malha com esqueleto a partir de tubos e peças rígidas. */
export class Rig {
  constructor() { this.pos = []; this.nor = []; this.uv = []; this.col = []; this.gloss = []; this.si = []; this.sw = []; this.idx = []; this.bones = {}; this.list = []; }

  bone(name, at, parent = null) {
    const b = new THREE.Bone();
    b.name = name; b.userData.at = at;
    if (parent) { const p = this.bones[parent]; p.add(b); b.position.copy(at).sub(p.userData.at); } else b.position.copy(at);
    this.bones[name] = b; b.userData.i = this.list.length; this.list.push(b);
    return b;
  }

  #vertex(p, n, u, v, c, a, b, w, gloss = 0) {
    this.gloss.push(gloss);
    this.pos.push(p.x, p.y, p.z); this.nor.push(n.x, n.y, n.z); this.uv.push(u, v); this.col.push(c.r, c.g, c.b);
    this.si.push(a, b, 0, 0); this.sw.push(1 - w, w, 0, 0);
  }

  /**
   * Tubo suave. Anel: [x, y, z, raioLateral, raioCima, raioBaixo, posiçãoNaCadeia].
   * color(up, t, ponto) devolve a cor; up vai de -1 (baixo) a 1 (cima).
   * mod(lado, up, centro, t) esculpe a seção: devolve [escalaLateral, escalaVertical, deslocamentoVertical].
   */
  tube(rings, chain, color, { seg = 14, sub = 4, uv = [3, 6], mod = null, gloss = 0 } = {}) {
    const n = (rings.length - 1) * sub, at = (k, i) => rings[Math.min(rings.length - 1, Math.max(0, i))][k];
    const spline = (k, x) => { // Catmull-Rom
      const i = Math.min(rings.length - 2, Math.floor(x)), t = x - i, a = at(k, i - 1), b = at(k, i), c = at(k, i + 1), d = at(k, i + 2);
      return 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
    };
    const pts = Array.from({ length: n + 1 }, (_, i) => V(spline(0, i / sub), spline(1, i / sub), spline(2, i / sub)));
    const base = this.pos.length / 3, grid = [];
    for (let i = 0; i <= n; i++) {
      const x = i / sub, tan = pts[Math.min(n, i + 1)].clone().sub(pts[Math.max(0, i - 1)]).normalize();
      const s = V(1, 0, 0).addScaledVector(tan, -tan.x).normalize(), u = tan.clone().cross(s);
      const rx = Math.max(0.001, spline(3, x)), rt = Math.max(0.001, spline(4, x)), rb = Math.max(0.001, spline(5, x));
      for (let j = 0; j <= seg; j++) {
        const a = (j / seg) * Math.PI * 2, c = Math.cos(a), k = Math.sin(a);
        const [mx, my, off = 0] = mod ? mod(c, k, pts[i], i / n) : [1, 1];
        grid.push(pts[i].clone().addScaledVector(s, c * rx * mx).addScaledVector(u, k * (k > 0 ? rt : rb) * my + off));
      }
    }
    const W = seg + 1, g = (i, j) => grid[Math.min(n, Math.max(0, i)) * W + ((j + seg) % seg)];
    for (let i = 0; i <= n; i++) {
      const b = Math.max(0, lerp(rings[Math.min(rings.length - 1, Math.floor(i / sub))][6], at(6, Math.floor(i / sub) + 1), (i % sub) / sub));
      const lo = Math.min(chain.length - 1, Math.floor(b)), hi = Math.min(chain.length - 1, lo + 1);
      for (let j = 0; j <= seg; j++) {
        const p = grid[i * W + j], nrm = g(i, j + 1).clone().sub(g(i, j - 1)).cross(g(i + 1, j).clone().sub(g(i - 1, j)));
        if (nrm.lengthSq() < 1e-14) nrm.set(0, 0, i > n / 2 ? 1 : -1);
        this.#vertex(p, nrm.normalize(), (j / seg) * uv[0], (i / n) * uv[1], color(Math.sin((j / seg) * Math.PI * 2), i / n, p), this.bones[chain[lo]].userData.i, this.bones[chain[hi]].userData.i, b - lo, gloss);
      }
    }
    for (let i = 0; i < n; i++) for (let j = 0; j < seg; j++) {
      const a = base + i * W + j, b = a + W;
      this.idx.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }

  /** Peça presa a um único osso, já posicionada no modelo. */
  rigid(geo, bone, color, gloss = 0) {
    const p = geo.attributes.position, n = geo.attributes.normal, uv = geo.attributes.uv, base = this.pos.length / 3, i = this.bones[bone].userData.i;
    for (let k = 0; k < p.count; k++) this.#vertex(V().fromBufferAttribute(p, k), V().fromBufferAttribute(n, k), uv.getX(k), uv.getY(k), color, i, i, 0, gloss);
    const count = geo.index ? geo.index.count : p.count;
    for (let k = 0; k < count; k++) this.idx.push(base + (geo.index ? geo.index.getX(k) : k));
    geo.dispose();
  }

  /** Redimensiona tudo: permite modelar em metros e entregar com altura 1. */
  rescale(k) {
    for (let i = 0; i < this.pos.length; i++) this.pos[i] *= k;
    for (const b of this.list) b.position.multiplyScalar(k);
  }

  build(mat) {
    const g = new THREE.BufferGeometry(), f = (a, n) => new THREE.Float32BufferAttribute(a, n);
    g.setAttribute('position', f(this.pos, 3)); g.setAttribute('normal', f(this.nor, 3)); g.setAttribute('uv', f(this.uv, 2)); g.setAttribute('color', f(this.col, 3));
    g.setAttribute('gloss', f(this.gloss, 1)); g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.si, 4)); g.setAttribute('skinWeight', f(this.sw, 4));
    g.setIndex(this.idx);
    const mesh = new THREE.SkinnedMesh(g, mat);
    mesh.add(this.list[0]);
    mesh.updateMatrixWorld(true);
    mesh.bind(new THREE.Skeleton(this.list));
    mesh.castShadow = mesh.receiveShadow = true;
    g.computeBoundingSphere();
    mesh.boundingSphere = g.boundingSphere.clone();
    mesh.boundingSphere.radius *= 1.35; // folga para a animação
    return mesh;
  }
}

export const ball = (r, x, y, z, sx = 1, sy = 1, sz = 1, d = 10) => new THREE.SphereGeometry(r, d, Math.ceil(d * 0.7)).scale(sx, sy, sz).translate(x, y, z);

let blobGeo = null, blobMat = null;
export function addBlob(root, sx, sz) {
  blobGeo ??= new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
  blobMat ??= new THREE.MeshBasicMaterial({ map: T.blobTex(), transparent: true, opacity: 0.5, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 });
  const s = new THREE.Mesh(blobGeo, blobMat);
  s.scale.set(sx, 1, sz);
  s.position.y = 0.04;
  root.userData.blob = s;
  root.add(s);
}

export function finish(root, mats) {
  root.traverse((o) => { if (o.geometry && o.geometry !== blobGeo && !o.geometry.userData.shared) o.geometry.dispose(); o.skeleton?.dispose(); });
  for (const m of mats) m.dispose();
}

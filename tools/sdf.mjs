// Escultura por campos de distância: formas simples que se fundem em uma pele contínua, depois viram malha.
export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const gauss = (x, c, w) => Math.exp(-(((x - c) / w) ** 2));

const hash = (x, y, z) => { let h = (x * 374761393 + y * 668265263 + z * 2147483647) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967295; };
export function noise(x, y, z) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), f = (t) => t * t * (3 - 2 * t), u = f(x - i), v = f(y - j), w = f(z - k);
  const c = (a, b, d) => hash(i + a, j + b, k + d), m = (a, b, t) => a + (b - a) * t;
  return m(m(m(c(0, 0, 0), c(1, 0, 0), u), m(c(0, 1, 0), c(1, 1, 0), u), v), m(m(c(0, 0, 1), c(1, 0, 1), u), m(c(0, 1, 1), c(1, 1, 1), u), v), w) * 2 - 1;
}
export const fbm = (x, y, z, o = 4) => { let s = 0, a = 0.5; for (let i = 0; i < o; i++) { s += a * noise(x, y, z); x = x * 2.03 + 5; y = y * 2.03 + 3; z = z * 2.03 + 7; a *= 0.5; } return s; };

/** Mosaico de placas: 0 na junta entre duas células, cresce para o meio. */
export function cells(x, y, z) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z);
  let a = 9, b = 9;
  for (let p = -1; p <= 1; p++) for (let q = -1; q <= 1; q++) for (let r = -1; r <= 1; r++) {
    const X = i + p, Y = j + q, Z = k + r, d = Math.hypot(X + hash(X, Y, Z) - x, Y + hash(X + 71, Y, Z) - y, Z + hash(X, Y + 53, Z) - z);
    if (d < a) { b = a; a = d; } else if (d < b) b = d;
  }
  return b - a;
}

// ---------- Formas (x já vem espelhado: sempre >= 0) ----------
/** Cone arredondado de a até b; fx achata na lateral. */
export function cone(a, b, ra, rb, fx = 1) {
  const ba = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l2 = ba[0] ** 2 + ba[1] ** 2 + ba[2] ** 2;
  return (x, y, z) => {
    const t = clamp(((x - a[0]) * ba[0] + (y - a[1]) * ba[1] + (z - a[2]) * ba[2]) / l2, 0, 1);
    const dx = (x - a[0] - ba[0] * t) / fx, dy = y - a[1] - ba[1] * t, dz = z - a[2] - ba[2] * t;
    return (Math.hypot(dx, dy, dz) - lerp(ra, rb, t)) * Math.min(1, fx);
  };
}
/** Elipsoide; pitch gira no plano da altura/comprimento, yaw na horizontal. */
export function ell(c, r, pitch = 0, yaw = 0) {
  const cp = Math.cos(pitch), sp = Math.sin(pitch), cy = Math.cos(yaw), sy = Math.sin(yaw);
  return (x, y, z) => {
    let X = x - c[0], Y = y - c[1], Z = z - c[2];
    [X, Z] = [X * cy - Z * sy, X * sy + Z * cy];
    [Y, Z] = [Y * cp + Z * sp, Z * cp - Y * sp];
    const k0 = Math.hypot(X / r[0], Y / r[1], Z / r[2]), k1 = Math.hypot(X / r[0] ** 2, Y / r[1] ** 2, Z / r[2] ** 2);
    return k1 < 1e-9 ? -Math.min(...r) : (k0 * (k0 - 1)) / k1;
  };
}
/** Tubo por anéis [y, z, lateral, cima, baixo, ...]. taper estreita o topo; sq deixa a seção mais quadrada. */
export function tube(rings, { taper = 0, taperB = 0, sq = 2, n = 14, soft = 0 } = {}) {
  const S = [], W = rings[0].length, at = (i, k) => rings[clamp(i, 0, rings.length - 1)][k];
  for (let i = 0; i <= (rings.length - 1) * n; i++) {
    const s = Math.min(rings.length - 2, Math.floor(i / n)), t = i / n - s, row = [];
    for (let k = 0; k < W; k++) {
      const a = at(s - 1, k), b = at(s, k), c = at(s + 1, k), d = at(s + 2, k), v = 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3);
      row.push(k < 2 ? v : clamp(v, Math.min(b, c) * 0.98, Math.max(b, c) * 1.06));
    }
    S.push(row);
  }
  const locate = (y, z) => {
    let best = 1e9, i = 0;
    for (let k = 0; k < S.length; k++) { const d = (y - S[k][0]) ** 2 + (z - S[k][1]) ** 2; if (d < best) { best = d; i = k; } }
    let bi = i, bt = 0; best = 1e9;
    for (const k of [i - 1, i]) {
      if (k < 0 || k >= S.length - 1) continue;
      const A = S[k], B = S[k + 1], dy = B[0] - A[0], dz = B[1] - A[1], t = clamp(((y - A[0]) * dy + (z - A[1]) * dz) / (dy * dy + dz * dz + 1e-12), 0, 1), d = (y - A[0] - dy * t) ** 2 + (z - A[1] - dz * t) ** 2;
      if (d < best) { best = d; bi = k; bt = t; }
    }
    if (soft && best > 1e-9) { // média das fatias próximas: evita rasgos onde a curva é mais fechada que o corpo
      let w = 0, q = 0, near = 1e9;
      for (const r of S) near = Math.min(near, (y - r[0]) ** 2 + (z - r[1]) ** 2);
      for (let k = 0; k < S.length; k++) { const d = (y - S[k][0]) ** 2 + (z - S[k][1]) ** 2, len = Math.hypot(S[Math.min(k + 1, S.length - 1)][0] - S[Math.max(k - 1, 0)][0], S[Math.min(k + 1, S.length - 1)][1] - S[Math.max(k - 1, 0)][1]), g = Math.exp((near - d) / (near * soft * soft + 1e-9)) * len; w += g; q += g * k; }
      const p = lerp(bi + bt, q / w, smooth(1, 8, Math.min(bi, S.length - 2 - bi))), i2 = Math.min(S.length - 2, Math.floor(p));
      return [i2, p - i2];
    }
    return [bi, bt];
  };
  const f = (x, y, z) => {
    const [i, t] = locate(y, z), A = S[i], B = S[i + 1], cy = lerp(A[0], B[0], t), cz = lerp(A[1], B[1], t), l = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1, ty = (B[0] - A[0]) / l, tz = (B[1] - A[1]) / l;
    const up = (y - cy) * tz - (z - cz) * ty, ax = soft && i > 0 && i < S.length - 2 ? 0 : Math.abs((y - cy) * ty + (z - cz) * tz), rv = Math.max(1e-4, up > 0 ? lerp(A[3], B[3], t) : lerp(A[4], B[4], t));
    const h = clamp(up / rv, -1, 1), rx = Math.max(1e-4, lerp(A[2], B[2], t) * (1 - (h > 0 ? taper : taperB) * h * h)), X = x / rx, U = Math.abs(up) / rv;
    let k0, k1;
    if (sq === 2) { k0 = Math.hypot(X, U); k1 = Math.hypot(X / rx, U / rv); } else { k0 = (X ** sq + U ** sq) ** (1 / sq); k1 = Math.hypot(X ** (sq - 1) / rx, U ** (sq - 1) / rv) / Math.max(1e-6, k0 ** (sq - 2)); }
    const d = k1 < 1e-9 ? -Math.min(rx, rv) : (k0 * (k0 - 1)) / k1;
    return ax > 1e-5 ? (d > 0 ? Math.hypot(d, ax) : Math.max(d, ax)) : d;
  };
  f.at = (y, z) => { const [i, t] = locate(y, z); return S[i].map((v, k) => lerp(v, S[i + 1][k], t)); };
  return f;
}

/** Lista de operações: soma e corte suaves, cada soma com seus ossos. */
export class Clay {
  constructor() { this.ops = []; this.fine = null; }
  add(bones, f, k = 0.02) { this.ops.push({ f, k, bones }); return this; }
  cut(f, k = 0.01) { this.ops.push({ f, k, cut: true }); return this; }
  raw(x, y, z) {
    x = Math.abs(x);
    let d = 1e3;
    for (const o of this.ops) {
      const e = o.f(x, y, z);
      if (o.cut) { const h = Math.max(o.k - Math.abs(d + e), 0) / o.k; d = Math.max(d, -e) + (h * h * o.k) / 4; } else { const h = Math.max(o.k - Math.abs(d - e), 0) / o.k; d = Math.min(d, e) - (h * h * o.k) / 4; }
    }
    return d;
  }
  dist(x, y, z) { const d = this.raw(x, y, z); return this.fine && Math.abs(d) < 0.04 ? d - this.fine(Math.abs(x), y, z) : d; }
  grad(x, y, z, e) {
    const a = this.dist(x + e, y - e, z - e), b = this.dist(x - e, y - e, z + e), c = this.dist(x - e, y + e, z - e), d = this.dist(x + e, y + e, z + e), g = [a - b - c + d, -a - b + c + d, -a + b - c + d], l = Math.hypot(...g) || 1;
    return g.map((v) => v / l);
  }
  /** Até quatro ossos por ponto, pela proximidade de cada forma. */
  weights(x, y, z, soft) {
    const side = x >= 0 ? 'L' : 'R', ax = Math.abs(x), ds = this.ops.map((o) => (o.cut ? 1e3 : o.f(ax, y, z))), m = Math.min(...ds), w = {};
    this.ops.forEach((o, i) => {
      if (o.cut) return;
      const g = Math.exp(-(ds[i] - m) / soft);
      if (g < 0.01) return;
      for (const [b, v] of typeof o.bones === 'function' ? o.bones(y, z) : [[o.bones, 1]]) { const n = b.replace('*', side); w[n] = (w[n] || 0) + g * v; }
    });
    const top = Object.entries(w).sort((a, b) => b[1] - a[1]).slice(0, 4), s = top.reduce((a, b) => a + b[1], 0);
    return top.map(([b, v]) => [b, v / s]);
  }
}

/** Malha por "surface nets". regions: [{ min, max, h }], da mais grossa à mais fina; a fina substitui a grossa. */
export function mesh(clay, regions) {
  const P = [], N = [], I = [];
  regions.forEach((R, ri) => {
    const h = R.h, n = R.max.map((v, i) => Math.ceil((v - R.min[i]) / h) + 1), B = 4, val = new Float32Array(n[0] * n[1] * n[2]).fill(1), id = (i, j, k) => i + n[0] * (j + n[1] * k);
    const pos = (i, a) => R.min[a] + i * h, finer = regions.slice(ri + 1);
    for (let k = 0; k < n[2]; k += B) for (let j = 0; j < n[1]; j += B) for (let i = 0; i < n[0]; i += B) {
      const d = clay.raw(pos(i + B / 2, 0), pos(j + B / 2, 1), pos(k + B / 2, 2));
      const far = Math.abs(d) > h * B * 1.9 + 0.012;
      for (let c = k; c < Math.min(n[2], k + B); c++) for (let b = j; b < Math.min(n[1], j + B); b++) for (let a = i; a < Math.min(n[0], i + B); a++) val[id(a, b, c)] = far ? d : clay.dist(pos(a, 0), pos(b, 1), pos(c, 2));
    }
    const cell = new Int32Array(val.length).fill(-1);
    for (let k = 0; k < n[2] - 1; k++) for (let j = 0; j < n[1] - 1; j++) for (let i = 0; i < n[0] - 1; i++) {
      let s = 0, x = 0, y = 0, z = 0, c = 0;
      const v = [];
      for (let q = 0; q < 8; q++) { v[q] = val[id(i + (q & 1), j + ((q >> 1) & 1), k + (q >> 2))]; if (v[q] < 0) s++; }
      if (!s || s === 8) continue;
      for (const [a, b] of [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]]) if (v[a] < 0 !== v[b] < 0) {
        const t = v[a] / (v[a] - v[b]); c++;
        x += lerp(a & 1, b & 1, t); y += lerp((a >> 1) & 1, (b >> 1) & 1, t); z += lerp(a >> 2, b >> 2, t);
      }
      let p = [pos(i + x / c, 0), pos(j + y / c, 1), pos(k + z / c, 2)];
      if (finer.some((F) => p.every((q, a) => q > F.min[a] + h * 1.6 && q < F.max[a] - h * 1.6))) { cell[id(i, j, k)] = -2; continue; }
      for (let q = 0; q < 2; q++) { const g = clay.grad(...p, h * 0.25), d = clamp(clay.dist(...p), -h * 0.6, h * 0.6); p = p.map((v, a) => v - g[a] * d); }
      cell[id(i, j, k)] = P.length;
      P.push(p); N.push(clay.grad(...p, h * 0.42));
    }
    const quad = (a, b, c, d, flip) => { if (Math.min(a, b, c, d) < 0) return; if (flip) I.push(a, c, b, b, c, d); else I.push(a, b, c, b, d, c); };
    for (let k = 1; k < n[2] - 1; k++) for (let j = 1; j < n[1] - 1; j++) for (let i = 1; i < n[0] - 1; i++) {
      const v = val[id(i, j, k)] < 0;
      if (v !== val[id(i + 1, j, k)] < 0) quad(cell[id(i, j - 1, k - 1)], cell[id(i, j, k - 1)], cell[id(i, j - 1, k)], cell[id(i, j, k)], !v);
      if (v !== val[id(i, j + 1, k)] < 0) quad(cell[id(i - 1, j, k - 1)], cell[id(i - 1, j, k)], cell[id(i, j, k - 1)], cell[id(i, j, k)], !v);
      if (v !== val[id(i, j, k + 1)] < 0) quad(cell[id(i - 1, j - 1, k)], cell[id(i, j - 1, k)], cell[id(i - 1, j, k)], cell[id(i, j, k)], !v);
    }
  });
  return { P, N, I };
}

// Texturas geradas em código, criadas uma única vez e compartilhadas.
import * as THREE from '../vendor/three.module.js';

const cache = {};
const once = (key, make) => () => (cache[key] ??= make());
const rand = (a, b) => a + Math.random() * (b - a);

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d', { willReadFrequently: true })];
}

/** Ruído que se repete sem emendas. Devolve 0..1. */
function tileNoise(size, cells, octaves = 4) {
  const out = new Float32Array(size * size);
  let amp = 1, total = 0;
  for (let o = 0; o < octaves; o++) {
    const n = cells << o, grid = Float32Array.from({ length: n * n }, Math.random);
    for (let y = 0; y < size; y++) {
      const fy = (y / size) * n, y0 = Math.floor(fy), ty = fy - y0, sy = ty * ty * (3 - 2 * ty), a = (y0 % n) * n, b = ((y0 + 1) % n) * n;
      for (let x = 0; x < size; x++) {
        const fx = (x / size) * n, x0 = Math.floor(fx), tx = fx - x0, sx = tx * tx * (3 - 2 * tx), x1 = (x0 + 1) % n;
        const top = grid[a + x0] + (grid[a + x1] - grid[a + x0]) * sx, bot = grid[b + x0] + (grid[b + x1] - grid[b + x0]) * sx;
        out[y * size + x] += (top + (bot - top) * sy) * amp;
      }
    }
    total += amp; amp *= 0.5;
  }
  return out.map((v) => v / total);
}

function finish(tex, { repeat = true, color = true } = {}) {
  if (repeat) tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  if (color) tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function fromPixels(size, fn, opts) {
  const d = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const [r, g, b] = fn(x, y, y * size + x), i = (y * size + x) * 4;
    d[i] = r; d[i + 1] = g; d[i + 2] = b; d[i + 3] = 255;
  }
  return finish(new THREE.DataTexture(d, size, size), opts);
}

/** Normal map a partir de um mapa de altura. */
function normalsFrom(height, size, strength) {
  const at = (x, y) => height[((y + size) % size) * size + ((x + size) % size)];
  return fromPixels(size, (x, y) => {
    const dx = (at(x - 1, y) - at(x + 1, y)) * strength, dy = (at(x, y - 1) - at(x, y + 1)) * strength, l = Math.hypot(dx, dy, 1);
    return [(dx / l * 0.5 + 0.5) * 255, (dy / l * 0.5 + 0.5) * 255, (1 / l * 0.5 + 0.5) * 255];
  }, { color: false });
}

/** Recorte com transparência: pinta de verde o fundo invisível para não criar borda preta. */
function cutout(c, g, rgb) {
  const img = g.getImageData(0, 0, c.width, c.height), d = img.data;
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] < 8) { d[i] = rgb[0]; d[i + 1] = rgb[1]; d[i + 2] = rgb[2]; }
  const t = new THREE.DataTexture(new Uint8Array(d.buffer), c.width, c.height);
  t.flipY = true;
  return finish(t, { repeat: false });
}

export const grassTex = once('grass', () => {
  const S = 512, [c, g] = canvas(S, S), n = tileNoise(S, 6, 5);
  g.fillStyle = '#4c5a2b'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 15000; i++) {
    const x = Math.random() * S, y = Math.random() * S, v = n[(y | 0) * S + (x | 0)], l = rand(5, 14), a = rand(-0.9, 0.9) - Math.PI / 2;
    g.strokeStyle = `hsl(${rand(68, 96)},${rand(28, 46)}%,${12 + v * 30 + rand(-5, 9)}%)`;
    g.lineWidth = rand(0.7, 1.8);
    for (const [ox, oy] of [[0, 0], [x > S - 16 ? -S : S, 0], [0, y < 16 ? S : -S]]) { // repete na borda
      g.beginPath(); g.moveTo(x + ox, y + oy); g.lineTo(x + ox + Math.cos(a) * l, y + oy + Math.sin(a) * l); g.stroke();
    }
  }
  return finish(new THREE.CanvasTexture(c));
});

export const dirtTex = once('dirt', () => {
  const n = tileNoise(256, 5, 6), f = tileNoise(256, 64, 2);
  return fromPixels(256, (x, y, i) => {
    const v = 0.55 + n[i] * 0.5 + (f[i] > 0.7 ? 0.22 : 0) - (f[i] < 0.24 ? 0.2 : 0);
    return [128 * v, 101 * v, 70 * v].map((k) => Math.min(255, k));
  });
});

export const groundNormal = once('groundN', () => normalsFrom(tileNoise(256, 12, 5), 256, 9));

export const barkTex = once('bark', () => {
  const n = tileNoise(256, 8, 5);
  return fromPixels(256, (x, y, i) => {
    const ring = Math.abs((((y + n[i] * 22) / 32) % 1) - 0.5) * 2, v = 0.35 + n[i] * 0.6 + Math.pow(ring, 5) * 0.35 - (ring < 0.12 ? 0.2 : 0);
    return [150 * v, 126 * v, 98 * v];
  });
});

export const rockTex = once('rock', () => {
  const n = tileNoise(256, 4, 6), m = tileNoise(256, 3, 4);
  return fromPixels(256, (x, y, i) => {
    const v = 0.4 + n[i] * 0.85, moss = Math.max(0, Math.min(1, (m[i] - 0.52) * 7));
    return [[132, 92], [130, 108], [122, 58]].map(([a, b]) => (a * (1 - moss) + b * moss) * v);
  });
});
export const rockNormal = once('rockN', () => normalsFrom(tileNoise(256, 6, 6), 256, 12));

/** Folha de palmeira: nervura central e folíolos. */
export const frondTex = once('frond', () => {
  const W = 256, H = 512, [c, g] = canvas(W, H);
  g.lineCap = 'round';
  for (let i = 0; i < 46; i++) {
    const t = i / 46, y = H - 14 - t * (H - 40), len = 116 * Math.sin(Math.PI * (0.16 + t * 0.8)) + 8;
    for (const s of [-1, 1]) {
      const dy = -len * (0.45 + t * 0.35), x1 = W / 2 + s * len, w = 5.5;
      g.fillStyle = `hsl(${rand(78, 100)},${rand(38, 52)}%,${rand(21, 36)}%)`;
      g.beginPath(); g.moveTo(W / 2, y + w);
      g.quadraticCurveTo(W / 2 + s * len * 0.55, y + dy * 0.35 + w, x1, y + dy);
      g.quadraticCurveTo(W / 2 + s * len * 0.45, y + dy * 0.35 - w, W / 2, y - w); g.fill();
    }
  }
  g.strokeStyle = '#8f9350'; g.lineWidth = 5;
  g.beginPath(); g.moveTo(W / 2, H); g.lineTo(W / 2, 22); g.stroke();
  return cutout(c, g, [66, 88, 34]);
});

/** Ramo com várias folhas para arbustos. */
export const leavesTex = once('leaves', () => {
  const S = 256, [c, g] = canvas(S, S);
  for (let i = 0; i < 64; i++) {
    const a = rand(0, 6.28), r = Math.sqrt(Math.random()) * 92, L = rand(22, 36), depth = i / 64;
    g.save();
    g.translate(S / 2 + Math.cos(a) * r, S / 2 + Math.sin(a) * r);
    g.rotate(a + rand(-0.8, 0.8));
    g.fillStyle = `hsl(${rand(84, 112)},${rand(32, 48)}%,${14 + depth * 17 + rand(-3, 5)}%)`;
    g.beginPath(); g.moveTo(-L * 0.5, 0); g.quadraticCurveTo(0, -L * 0.42, L * 0.6, 0); g.quadraticCurveTo(0, L * 0.42, -L * 0.5, 0); g.fill();
    g.strokeStyle = 'rgba(190,205,130,.4)'; g.lineWidth = 1.2;
    g.beginPath(); g.moveTo(-L * 0.45, 0); g.lineTo(L * 0.5, 0); g.stroke();
    g.restore();
  }
  return cutout(c, g, [48, 74, 32]);
});

/** Escamas de tamanhos variados, arredondadas, com sulcos entre elas. */
function scaleHeight(S, n) {
  const pts = Array.from({ length: n * n }, (_, i) => [(i % n) + rand(0.12, 0.88), Math.floor(i / n) + rand(0.12, 0.88), rand(0, 0.32)]), h = new Float32Array(S * S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const fx = (x / S) * n, fy = (y / S) * n, cx = Math.floor(fx), cy = Math.floor(fy);
    let a = 9, b = 9;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const wx = (cx + i + n) % n, wy = (cy + j + n) % n, p = pts[wy * n + wx];
      const d = Math.hypot(p[0] - wx + cx + i - fx, p[1] - wy + cy + j - fy) - p[2];
      if (d < a) { b = a; a = d; } else if (d < b) b = d;
    }
    h[y * S + x] = Math.sqrt(Math.min(1, (b - a) * 1.7));
  }
  return h;
}

/** Pele dos dinossauros em uma só textura. RG: relevo; B: altura das escamas; A: manchas. */
export const skinTex = once('skin', () => {
  const S = 512, big = scaleHeight(S, 34), small = scaleHeight(S, 80), fold = tileNoise(S, 5, 5), spots = tileNoise(S, 4, 5), h = new Float32Array(S * S), d = new Uint8Array(S * S * 4);
  for (let i = 0; i < h.length; i++) h[i] = big[i] * 0.62 + small[i] * 0.2 + (1 - Math.abs(fold[i] - 0.5) * 2) * 0.35;
  const at = (x, y) => h[((y + S) % S) * S + ((x + S) % S)];
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = y * S + x, dx = (at(x - 1, y) - at(x + 1, y)) * 2.6, dy = (at(x, y - 1) - at(x, y + 1)) * 2.6, l = Math.hypot(dx, dy, 1);
    d.set([(dx / l * 0.5 + 0.5) * 255, (dy / l * 0.5 + 0.5) * 255, Math.min(1, h[i]) * 255, Math.min(1, Math.max(0, (spots[i] - 0.5) * 2 + 0.5)) * 255], i * 4);
  }
  return finish(new THREE.DataTexture(d, S, S), { color: false });
});

/** Rugas de pele grossa: vincos que se cruzam. RG: relevo; B: profundidade; A: manchas largas. */
export const creaseTex = once('crease', () => {
  const S = 512, a = tileNoise(S, 7, 4), b = tileNoise(S, 11, 4), c = tileNoise(S, 5, 3), spots = tileNoise(S, 3, 5), h = new Float32Array(S * S), d = new Uint8Array(S * S * 4);
  const ridge = (v) => 1 - Math.min(1, Math.abs(v - 0.5) * 9); // vinco fino onde o ruído cruza o meio
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = y * S + x, w = Math.round((c[i] - 0.5) * 60), j = y * S + ((x + w + S) % S), k = ((y + w + S) % S) * S + x;
    h[i] = 1 - Math.max(ridge(a[j]), ridge(b[k]) * 0.8, ridge(a[((x * 2) % S) * S + ((y + w + S) % S)]) * 0.6);
  }
  const at = (x, y) => h[((y + S) % S) * S + ((x + S) % S)];
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = y * S + x, dx = (at(x - 2, y) - at(x + 2, y)) * 1.1, dy = (at(x, y - 2) - at(x, y + 2)) * 1.1, l = Math.hypot(dx, dy, 1);
    d.set([(dx / l * 0.5 + 0.5) * 255, (dy / l * 0.5 + 0.5) * 255, h[i] * 255, Math.min(1, Math.max(0, (spots[i] - 0.5) * 2 + 0.5)) * 255], i * 4);
  }
  return finish(new THREE.DataTexture(d, S, S), { color: false });
});

/** Quanto a pele está molhada (0 a 1); o clima atualiza. */
export const wetness = { value: 0 };

export const clothTex = once('cloth', () => {
  const n = tileNoise(128, 6, 4);
  return fromPixels(128, (x, y, i) => { const v = 255 * Math.min(1, 0.62 + n[i] * 0.42 + (((x >> 1) + (y >> 1)) % 2 ? 0.05 : -0.03)); return [v, v, v]; });
});

/** Mancha suave de contato no chão. */
export const blobTex = once('blob', () => {
  const [c, g] = canvas(64, 64), r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, 'rgba(0,0,0,1)'); r.addColorStop(0.5, 'rgba(0,0,0,.55)'); r.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  return finish(new THREE.CanvasTexture(c), { repeat: false });
});

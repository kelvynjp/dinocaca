// Anatomia de cada espécie. Tudo sai com altura 1, olhando para +Z.
import { Clay, cone, ell, tube, lerp, smooth, gauss, noise, fbm, clamp, cells } from './sdf.mjs';

const mix = (a, b, t) => a.map((v, i) => lerp(v, b[i], t));

/** Espaço da cabeça: x lateral, y altura, f do occipital (0) ao focinho (1), em comprimentos de crânio. */
class Head {
  constructor({ at, L, pitch = 0, skull, jaw, hinge = [-0.07, 0.15], gape = 0.3, sq = 2.5, taper = 0.32 }) {
    Object.assign(this, { at, L, pitch, hinge, gape });
    const rings = (t) => t.map(([f, top, bot, w]) => [(top + bot) / 2, f, w, (top - bot) / 2, (top - bot) / 2, top, bot, w]);
    this.skull = tube(rings(skull), { sq, taper }); this.jaw = tube(rings(jaw), { sq: 2.3, taperB: 0.25 });
    this.table = (t, f) => { let i = 0; while (i < t.length - 2 && t[i + 1][0] < f) i++; return mix(t[i], t[i + 1], clamp((f - t[i][0]) / (t[i + 1][0] - t[i][0]), 0, 1)); };
    this.upper = (f) => this.table(skull, f); this.lower = (f) => this.table(jaw, f);
  }
  local(y, z) { const c = Math.cos(this.pitch), s = Math.sin(this.pitch), Y = y - this.at[0], Z = z - this.at[1]; return [(Y * c + Z * s) / this.L, (Z * c - Y * s) / this.L]; }
  world(x, y, f) { const c = Math.cos(this.pitch), s = Math.sin(this.pitch); return [x * this.L, this.at[0] + (y * c - f * s) * this.L, this.at[1] + (f * c + y * s) * this.L]; }
  #turn(y, f, a) { const c = Math.cos(a), s = Math.sin(a), Y = y - this.hinge[0], F = f - this.hinge[1]; return [this.hinge[0] + Y * c - F * s, this.hinge[1] + F * c + Y * s]; }
  toJaw(y, f) { return this.#turn(y, f, -this.gape); }
  jawWorld(x, y, f) { const [a, b] = this.#turn(y, f, this.gape); return this.world(x, a, b); }
  /** Direção em espaço do mundo. */
  dir(v, jaw = false) { const o = jaw ? this.jawWorld(0, 0, 0) : this.world(0, 0, 0), p = jaw ? this.jawWorld(...v) : this.world(...v); return p.map((q, i) => (q - o[i]) / this.L); }
  in(g) { return (x, y, z) => { const [a, b] = this.local(y, z); return g(x / this.L, a, b) * this.L; }; }
  inJaw(g) { return (x, y, z) => { const [a, b] = this.toJaw(...this.local(y, z)); return g(x / this.L, a, b) * this.L; }; }
}
// Convenção de giro da mandíbula: gape > 0 abre para baixo.

/** Crânio, mandíbula, boca, órbitas e narinas: comum a todas as espécies. */
function carveHead(c, H, o) {
  const L = H.L, up = H.upper, lo = H.lower;
  c.add('head', H.in(H.skull), o.neckBlend * 0.6);
  for (const [p, r, a = 0, k = 0.03] of o.lumps ?? []) c.add('head', H.in(ell(p, r, a)), k * L);
  c.add('jaw', H.inJaw(H.jaw), 0.035 * L);
  for (const [p, r, a = 0, k = 0.03] of o.jawLumps ?? []) c.add('jaw', H.inJaw(ell(p, r, a)), k * L);
  // Canto da boca: tecido entre os maxilares
  const [m0, m1] = o.mouth;
  // Céu da boca e assoalho
  const roof = [], floor = [];
  for (let i = 0; i <= 6; i++) { const f = lerp(m0, m1, i / 6), u = up(f), l = lo(f); roof.push([u[2] - 0.012, f, u[3] * 0.66, 0.05 * (1 - 0.4 * i / 6), 0.05]); floor.push([l[1] + 0.012, f, l[3] * 0.66, 0.05, 0.042 * (1 - 0.4 * i / 6)]); }
  const roofCut = H.in(tube(roof)), floorCut = H.inJaw(tube(floor));
  c.cut(roofCut, 0.014 * L); c.cut(floorCut, 0.014 * L);
  for (const [p, r, a = 0, k = 0.03] of o.hollows ?? []) c.cut(H.in(ell(p, r, a)), k * L);
  // Órbita, pálpebras e globo
  const e = o.eye, [ex, ey, ef] = e.at, R = e.r;
  c.cut(H.in(ell([ex + R * 0.9, ey, ef], [R * 1.5, R * 1.75, R * 2.1])), 0.02 * L);
  c.add('head', H.in(ell([ex - R * 0.12, ey, ef], [R * 1.24, R * 1.26, R * 1.36])), 0.01 * L);
  c.cut(H.in(ell([ex + R * 1.0, ey - R * 0.06, ef + R * 0.04], [R * 1.1, R * 0.62, R * 0.98], 0.12)), 0.003 * L);
  c.add('head', H.in(ell([ex + R * 0.15, ey + R * 1.12, ef - R * 0.1], [R * lerp(0.7, 1.05, o.brow ?? 0.5), R * lerp(0.26, 0.42, o.brow ?? 0.5), R * lerp(1.2, 1.8, o.brow ?? 0.5)], -0.12)), 0.03 * L); // arcada
  const n = o.nostril;
  c.add('head', H.in(ell(n.at, [n.r * 1.2, n.r * 1.3, n.r * 2.1], 0.3)), 0.045 * L);
  c.cut(H.in(ell([n.at[0] + n.r * 1.1, n.at[1], n.at[2]], [n.r * 1.1, n.r * 0.62, n.r * 1.35], 0.5)), 0.006 * L);
  return { nostril: [...n.at, n.r], mouth: [m0, m1], inside: (x, y, z) => Math.min(roofCut(x, y, z), floorCut(x, y, z)) / L };
}

/** Fileiras de dentes: posição, direção, tamanho e curvatura. */
function rowOfTeeth(H, { from, to, n, jaw, size, seed }) {
  const out = [], t = jaw ? H.lower : H.upper;
  for (let i = 0; i < n; i++) {
    const u = (i + 0.5) / n, f = lerp(to, from, u ** 0.92), r = t(f), rnd = (noise(i * 3.7, seed, 1) + 1) / 2, wave = 0.55 + 0.55 * Math.sin(Math.min(1, u * 1.25 + 0.1) * Math.PI);
    const len = size * wave * (0.62 + rnd * 0.65) * (u > 0.85 ? 0.7 : 1), lean = lerp(0.12, -0.3, u), y = jaw ? r[1] - 0.014 : r[2] + 0.016, w = r[3] * (jaw ? 0.8 : 0.86), front = smooth(0.12, 0, u);
    for (const s of [-1, 1]) out.push({ base: (jaw ? H.jawWorld.bind(H) : H.world.bind(H))(s * w * lerp(1, 0.6, front), y, f), dir: H.dir([s * (jaw ? 0.1 : 0.06), jaw ? 1 : -1, lean + (jaw ? 0.05 : 0)], jaw), back: H.dir([0, 0, -1], jaw), len: len * H.L, r: size * H.L * (0.165 + rnd * 0.05), bone: jaw ? 'jaw' : 'head' });
  }
  return out;
}

const folds = (v, sharp = 2) => (1 - Math.abs(Math.sin(v))) ** sharp;

// ---------- Carnívoros ----------
const REX = [[0, 0.17, -0.17, 0.14], [0.12, 0.215, -0.12, 0.19], [0.27, 0.22, -0.045, 0.2], [0.4, 0.222, -0.012, 0.16], [0.55, 0.205, -0.022, 0.118], [0.72, 0.19, -0.042, 0.105], [0.87, 0.165, -0.038, 0.093], [0.95, 0.115, -0.026, 0.075], [1, 0.035, -0.01, 0.03]];
const REXJ = [[0.06, -0.06, -0.2, 0.13], [0.24, -0.04, -0.24, 0.165], [0.42, -0.045, -0.21, 0.14], [0.6, -0.055, -0.185, 0.1], [0.8, -0.05, -0.175, 0.088], [0.92, -0.045, -0.155, 0.072], [0.97, -0.06, -0.12, 0.035]];
const RAP = [[0, 0.14, -0.13, 0.12], [0.14, 0.18, -0.09, 0.15], [0.3, 0.185, -0.03, 0.142], [0.42, 0.172, -0.008, 0.115], [0.56, 0.146, -0.014, 0.084], [0.72, 0.13, -0.024, 0.07], [0.87, 0.12, -0.024, 0.06], [0.96, 0.08, -0.016, 0.044], [1, 0.02, -0.008, 0.014]];
const RAPJ = [[0.06, -0.05, -0.15, 0.1], [0.25, -0.03, -0.165, 0.12], [0.45, -0.035, -0.15, 0.094], [0.65, -0.04, -0.13, 0.07], [0.85, -0.035, -0.12, 0.056], [0.94, -0.04, -0.1, 0.04], [0.98, -0.05, -0.07, 0.015]];

/** Pintura do velociraptor "Echo": listras finas azul-petróleo e ocre, ventre claro. */
function raptorPaint() {
  return ({ p: [x, y, z], h, up, leg, pal, blot, fine, isHead, ly, lf }) => {
    const v = z * 125 + y * 38 + noise(x * 11, y * 11, z * 11) * 3.6 + fbm(x * 30, y * 30, z * 30) * 3, line = smooth(-0.95, 0.05, Math.sin(v) + fine * 0.9 + blot * 0.6);
    let c = mix(pal.side, pal.back, line * smooth(-0.55, 0.0, up) * (1 - leg * 0.25));
    c = mix(c, pal.mark, 0.6 * smooth(0.55, 0.95, up) * (0.4 + line * 0.6));
    c = mix(c, pal.belly, smooth(-0.2, -0.6, up + fine * 0.15) * (1 - leg * 0.6));
    c = mix(c, pal.belly, 0.35 * leg * smooth(0.22, 0.08, y));
    if (isHead > 0) {
      let f = mix(pal.face, pal.back, smooth(0.04, 0.12, ly + fine * 0.05));
      f = mix(f, pal.belly, 0.7 * smooth(-0.03, -0.1, ly));
      f = mix(f, pal.mark, 0.75 * smooth(0.03, 0.0, Math.abs(ly - 0.085 + (lf - 0.4) * 0.05)) * smooth(0.3, 0.4, lf) * smooth(0.95, 0.6, lf));
      c = mix(c, f, isHead);
    }
    return c;
  };
}
/** Pintura do estegossauro: mosaico de placas no dorso, com juntas claras, e patas cor de terra. */
function mosaicPaint() {
  return ({ p: [x, y, z], up, leg, pal, blot, fine, isHead, cell }) => {
    let c = mix(pal.side, pal.back, smooth(0.0, 0.8, up));
    const net = smooth(-0.35, 0.15, up) * (1 - leg);
    c = c.map((v) => v * lerp(1, 0.75 + 0.6 * smooth(0.1, 0.5, cell), net));
    c = mix(c, pal.net, net * smooth(0.17, 0.05, cell) * (0.65 + blot * 0.5) * (1 - 0.65 * smooth(0.6, 1, up)));
    c = mix(c, pal.belly, smooth(-0.15, -0.65, up) * (1 - leg) * 0.85);
    c = mix(c, pal.foot, smooth(1.5, 0.5, y) * leg * 0.8);
    return mix(c, pal.face, isHead * 0.5);
  };
}

// Focinho de crocodilo dos espinossaurídeos
const CROC = [[0, 0.15, -0.14, 0.12], [0.12, 0.175, -0.1, 0.14], [0.26, 0.17, -0.04, 0.125], [0.38, 0.135, -0.012, 0.092], [0.52, 0.102, -0.02, 0.068], [0.68, 0.086, -0.03, 0.058], [0.82, 0.08, -0.03, 0.056], [0.92, 0.074, -0.045, 0.064], [0.98, 0.045, -0.04, 0.045], [1, 0.012, -0.02, 0.015]];
const CROCJ = [[0.06, -0.05, -0.16, 0.1], [0.25, -0.03, -0.17, 0.118], [0.45, -0.035, -0.14, 0.08], [0.65, -0.04, -0.118, 0.056], [0.85, -0.04, -0.118, 0.058], [0.93, -0.045, -0.105, 0.05], [0.98, -0.055, -0.08, 0.018]];

/** Pintura do espinossauro: corpo quase preto e vela com faixas laranja. */
function sailPaint(s, H, base) {
  return ({ p: [x, y, z], up, leg, pal, blot, fine, isHead }) => {
    let c = mix(pal.side, pal.back, smooth(-0.2, 0.7, up));
    c = mix(c, pal.belly, smooth(-0.3, -0.75, up) * (1 - leg) * 0.85);
    c = mix(c, pal.belly, 0.25 * leg * smooth(0.1, 0.4, blot));
    const f = y - base(z) + noise(z * 90, y * 7, 1) * 0.016 + blot * 0.02, front = smooth(-0.32, -0.2, z);
    const bands = lerp(smooth(0.0, 0.5, Math.sin(z * 34 + f * 30 + blot * 3) + 0.35), smooth(-0.15, 0.25, Math.sin((f + 0.012) * 50)), front);
    c = mix(c, mix(pal.mark, pal.sail, bands), smooth(-0.012, 0.012, f - 0.012 * front) * smooth(0.5, 0.3, z));
    return mix(c, pal.face, isHead * 0.45).map((v) => v * (1 + fine * 0.2));
  };
}

export const BIPEDS = {
  barionix: { G: 0.6, rise: 0.42, reach: 0.82, b: 0.168, n: 0.3, nr: 0.082, HL: 0.4, tl: 1.02, L: 0.078, arm: 0.27, fingers: 3, skull: CROC, jaw: CROCJ, sq: 2.4, eye: { at: [0.092, 0.118, 0.3], r: 0.024 }, brow: 0.15, croc: true, teeth: [20, 0.042, 21, 0.034], bulk: 1.02, detail: 0.85,
    fin: [[-0.95, 0], [-0.6, 0.012], [-0.2, 0.03], [0.05, 0.036], [0.25, 0.022], [0.45, 0]],
    paint: { back: 0x2c3333, side: 0x474d4a, belly: 0x7d7a70, mark: 0x1c2121, face: 0x434947, warm: 0x54564e, iris: 0xb8a48c, bars: 0.35 } },
  alossauro: { G: 0.65, rise: 0.62, reach: 0.72, b: 0.162, n: 0.29, nr: 0.082, HL: 0.33, tl: 1.02, L: 0.076, arm: 0.2, fingers: 3, ridge: true, crown: 0.7, browHorns: true, sq: 2.5, brow: 0.9, bulk: 1, detail: 0.85,
    skull: REX.map(([f, t, b, w]) => [f, t * (f > 0.4 ? 1.08 : 1), b, w * 0.84]), jaw: REXJ.map(([f, t, b, w]) => [f, t, b, w * 0.84]), eye: { at: [0.12, 0.118, 0.34], r: 0.028 }, teeth: [15, 0.06, 14, 0.046],
    paint: { back: 0x0f1215, side: 0x2c2b27, belly: 0x7d6a4d, mark: 0x08090b, face: 0x2b2b29, warm: 0x5a4a34, iris: 0xc9c02a, bars: 0.75 } },
  espinossauro: { G: 0.54, rise: 0.3, reach: 0.85, b: 0.17, n: 0.3, nr: 0.092, HL: 0.42, tl: 1.2, L: 0.08, arm: 0.28, fingers: 3, skull: CROC, jaw: CROCJ, sq: 2.4, eye: { at: [0.092, 0.118, 0.3], r: 0.022 }, brow: 0.2, croc: true, teeth: [19, 0.05, 20, 0.042], bulk: 1.02, detail: 0.78, tail: 1.55, pattern: sailPaint,
    fin: [[-1.42, 0], [-1.3, 0.05], [-0.95, 0.085], [-0.55, 0.075], [-0.38, 0.11], [-0.27, 0.19], [-0.17, 0.3], [-0.05, 0.33], [0.06, 0.32], [0.13, 0.23], [0.2, 0.19], [0.27, 0.09], [0.36, 0.03], [0.5, 0]],
    paint: { back: 0x191b14, side: 0x2f3024, belly: 0x7b6c52, mark: 0x100f0b, face: 0x26271d, sail: 0x7d4a14, iris: 0xd8a02c, bars: 0 } },
  trex: { G: 0.66, rise: 0.46, reach: 0.7, b: 0.192, n: 0.26, nr: 0.112, HL: 0.4, tl: 0.92, L: 0.096, arm: 0.15, fingers: 2, skull: REX.map(([f, t, b, w]) => [f, t * (f > 0.3 ? 1.12 + 0.2 * smooth(0.45, 0.85, f) : 1.06), b, w * (1.1 + 0.22 * smooth(0.5, 0.85, f))]), jaw: REXJ.map(([f, t, b, w]) => [f, t, b * (1.1 + 0.15 * smooth(0.5, 0.9, f)), w * (1.1 + 0.18 * smooth(0.5, 0.85, f))]), sq: 2.7, eye: { at: [0.147, 0.118, 0.345], r: 0.029 }, brow: 1, teeth: [12, 0.07, 11, 0.046], bulk: 1.1,
    paint: { back: 0x1d1c16, side: 0x332f23, belly: 0x5f533d, mark: 0x0b0a08, face: 0x5c4f2e, warm: 0x4e432a, iris: 0xe8c61c, bars: 0.55 } },
  giganotossauro: { G: 0.66, rise: 0.52, reach: 0.78, b: 0.172, n: 0.28, nr: 0.082, HL: 0.39, tl: 1.0, L: 0.077, arm: 0.14, fingers: 3, ridge: true, sq: 2.6, brow: 0.8, bulk: 1,
    skull: REX.map(([f, t, b, w]) => [f, t * (f > 0.4 ? 0.97 : 0.88), b, w * 0.78]), jaw: REXJ.map(([f, t, b, w]) => [f, t, b * 0.88, w * 0.78]), eye: { at: [0.113, 0.108, 0.335], r: 0.028 }, teeth: [16, 0.072, 15, 0.05],
    paint: { back: 0x1a2024, side: 0x434c4a, belly: 0x949686, mark: 0x0d1114, face: 0x343d3d, warm: 0x5f5c44, iris: 0xc0922f, bars: 0.95 } },
  carnotauro: { G: 0.68, rise: 0.62, reach: 0.72, b: 0.158, n: 0.28, nr: 0.08, HL: 0.25, tl: 0.98, L: 0.071, arm: 0.075, fingers: 3, horns: true, studs: true, sq: 2.7, brow: 0.5, bulk: 0.95,
    skull: [[0, 0.22, -0.2, 0.17], [0.14, 0.29, -0.14, 0.215], [0.3, 0.3, -0.05, 0.205], [0.45, 0.275, -0.02, 0.17], [0.62, 0.24, -0.03, 0.14], [0.8, 0.2, -0.035, 0.12], [0.93, 0.13, -0.028, 0.09], [1, 0.04, -0.012, 0.03]],
    jaw: [[0.06, -0.06, -0.19, 0.14], [0.25, -0.045, -0.22, 0.165], [0.5, -0.05, -0.165, 0.12], [0.75, -0.05, -0.15, 0.095], [0.9, -0.05, -0.135, 0.07], [0.97, -0.065, -0.11, 0.03]], eye: { at: [0.165, 0.16, 0.36], r: 0.036 }, teeth: [13, 0.066, 12, 0.046],
    paint: { back: 0x190e0c, side: 0x431a13, belly: 0x645b54, mark: 0x0b0707, face: 0x4c4541, warm: 0x54241a, iris: 0xc98a22, bars: 0.95 } },
  velociraptor: { G: 0.62, rise: 0.84, reach: 0.6, b: 0.132, n: 0.27, nr: 0.07, HL: 0.3, tl: 1.05, L: 0.056, arm: 0.26, detail: 0.72, pattern: raptorPaint, fingers: 3, sickle: true, skull: RAP.map(([f, t, b, w]) => [f, t * 1.12, b, w * 1.1]), jaw: RAPJ.map(([f, t, b, w]) => [f, t, b * 1.12, w * 1.1]), sq: 2.4, eye: { at: [0.108, 0.112, 0.365], r: 0.034 }, brow: 0.1, teeth: [15, 0.036, 14, 0.026], bulk: 1,
    paint: { back: 0x0c2c30, side: 0x59421f, belly: 0x9c8169, mark: 0x071518, face: 0x4f5548, iris: 0xe08a18, bars: 0 } },
  compsognato: { G: 0.61, rise: 0.95, reach: 0.6, b: 0.1, n: 0.3, nr: 0.037, HL: 0.21, tl: 0.98, L: 0.037, arm: 0.12, fingers: 3, skull: RAP.map(([f, t, b, w]) => [f, t * 1.05, b, w]), jaw: RAPJ, sq: 2.3, eye: { at: [0.108, 0.112, 0.37], r: 0.052 }, brow: 0.3, teeth: [14, 0.045, 13, 0.034], bulk: 0.95,
    paint: { back: 0x2b2a1a, side: 0x5c5839, belly: 0xaaa282, mark: 0x15140b, face: 0x4e4a30, warm: 0x776434, iris: 0xd98a1b, bars: 1 } },
};

export function biped(id, coarse = 1) {
  const s = BIPEDS[id], { b, L, HL, tl, nr, arm: A } = s, G = s.G, c = new Clay(), bones = [], hard = [];
  const tz = -b * 1.3, ny = G + b * 0.3, nz = b * 2.05, hy = ny + s.n * s.rise, hz = nz + s.n * s.reach, X = b * 0.66;
  const J = (name, parent, x, y, z) => bones.push({ name, parent, at: [x, y, z] });
  J('hips', null, 0, G, 0);
  J('t1', 'hips', 0, G, tz); J('t2', 't1', 0, G, tz - tl * 0.24); J('t3', 't2', 0, G, tz - tl * 0.5); J('t4', 't3', 0, G, tz - tl * 0.75);
  J('chest', 'hips', 0, G, b * 1.1); J('neck', 'chest', 0, ny - b * 0.1, nz - b * 0.3); J('head', 'neck', 0, hy, hz);
  const CH = ['t4', 't3', 't2', 't1', 'hips', 'chest', 'neck', 'head'];
  const rings = [
    [G + 0.055, tz - tl, 0.0105, 0.0105, 0.0105, 0],
    [G + 0.03, tz - tl * 0.75, b * 0.12, b * 0.17, b * 0.17, 0.5],
    [G + 0.008, tz - tl * 0.48, b * 0.24, b * 0.35, b * 0.35, 1.5],
    [G - 0.002, tz - tl * 0.2, b * 0.4, b * 0.56, b * 0.62, 2.6],
    [G, -b * 0.95, b * 0.54, b * 0.82, b * 0.78, 3.6],
    [G + b * 0.05, -b * 0.1, b * 0.6, b * 0.92, b * 0.88, 4],
    [G - b * 0.02, b * 0.75, b * 0.72 * s.bulk, b * 0.86, b * 1.02, 4.5],
    [G + b * 0.04, b * 1.45, b * 0.7 * s.bulk, b * 0.82, b * 1.1, 5],
    [ny - b * 0.1, nz - b * 0.05, nr * 1.3, nr * 1.5, nr * 1.75, 5.45],
    [ny + s.n * s.rise * 0.42, nz + s.n * s.reach * 0.42, nr * 0.98, nr * 1.2, nr * 1.25, 6],
    [hy - HL * 0.03, hz - HL * 0.08, lerp(nr * 0.85, HL * 0.16, 0.6), lerp(nr, HL * 0.18, 0.6), lerp(nr, HL * 0.2, 0.6), 6.6],
    [hy - HL * 0.01, hz + HL * 0.12, HL * 0.13, HL * 0.14, HL * 0.15, 7],
  ];
  if (s.tail) for (const [i, k] of [[1, 1], [2, 0.75], [3, 0.35]]) { rings[i][3] *= 1 + (s.tail - 1) * k; rings[i][4] *= 1 + (s.tail - 1) * k; } // cauda de remo
  const body = tube(rings, { taper: 0.38, taperB: 0.22, soft: 0.42 });
  const along = (y, z) => { const q = clamp(body.at(y, z)[5], 0, 7), i = Math.min(6, Math.floor(q)); return [[CH[i], 1 - (q - i)], [CH[i + 1], q - i]]; };
  c.add(along, body, 0.01);
  // Vela ou crista: lâmina fina sobre a coluna, com a altura dada por [z, altura]
  const spineTop = Array.from({ length: 401 }, (_, i) => { const q = body.at(G + b * 0.6, lerp(-1.6, 0.6, i / 400)); return q[0] + q[3]; });
  const base = (z) => { const k = clamp((z + 1.6) / 2.2 * 400, 0, 399.99), i = Math.floor(k); return lerp(spineTop[i], spineTop[i + 1], k - i); };
  if (s.fin) {
    const F = s.fin, high = (z) => { if (z <= F[0][0] || z >= F.at(-1)[0]) return -0.06; let i = 0; while (F[i + 1][0] < z) i++; const h = lerp(F[i][1], F[i + 1][1], smooth(F[i][0], F[i + 1][0], z)); return h * (0.95 + 0.07 * Math.abs(Math.sin(z * 34))); };
    c.add(along, (x, y, z) => { const t = base(z), h = high(z), th = lerp(0.02, 0.009, clamp((y - t) / 0.3, 0, 1)) * (coarse > 1 ? 1.7 : 1), rib = 0.0016 * Math.sin(z * 150); return Math.max(x - th - rib, (y - t - h) * 0.6, (t - 0.05 - y) * 0.8); }, 0.035);
  }

  // Tronco: escápula, peitoral, crista do ílio e músculos do pescoço
  c.add('chest', ell([b * 0.55, G + b * 0.22, b * 1.3], [b * 0.17, b * 0.5, b * 0.24], -0.55), b * 0.3);
  c.add('chest', ell([b * 0.3, G - b * 0.78, b * 1.5], [b * 0.34, b * 0.26, b * 0.5], 0.35), b * 0.3);
  c.add('hips', ell([b * 0.4, G + b * 0.6, -b * 0.1], [b * 0.2, b * 0.3, b * 0.85], 0.05), b * 0.25);
  c.add(along, cone([b * 0.3, G + b * 0.45, b * 1.55], [HL * 0.08, hy + HL * 0.04, hz], b * 0.3, HL * 0.1), b * 0.3);
  c.add(along, cone([b * 0.42, G - b * 0.1, b * 1.75], [HL * 0.11, hy - HL * 0.1, hz + HL * 0.05], b * 0.24, HL * 0.07), b * 0.2);

  // Perna: cada músculo é uma peça
  const hip = [X, G, 0], kn = [X * 1.16, G * 0.635, 0.105], an = [X * 1.1, G * 0.285, -0.095], to = [X * 1.12, 0.036, 0.022];
  J('thL', 'hips', ...hip); J('shL', 'thL', ...kn); J('ftL', 'shL', ...an); J('toL', 'ftL', ...to);
  c.add('th*', cone([X * 0.98, G + 0.012, -0.012], [kn[0], kn[1] + 0.01, kn[2] - 0.012], L * 1.72, L * 0.8, 0.62), L * 0.7);
  c.add('th*', cone([X * 1.02, G + 0.0, 0.055], [kn[0] * 1.02, kn[1] + 0.015, kn[2] + 0.002], L * 1.0, L * 0.6, 0.72), L * 0.35);
  c.add('th*', cone([X * 0.98, G - 0.01, -0.095], [kn[0] * 0.98, kn[1] + 0.02, kn[2] - 0.065], L * 1.12, L * 0.46, 0.62), L * 0.35);
  c.add(() => [['t1', 0.7], ['hips', 0.3]], cone([b * 0.26, G - b * 0.12, tz - tl * 0.22], [X * 0.8, G - 0.06, -0.07], b * 0.28, L * 0.85, 0.8), L * 0.9);
  c.add('sh*', ell([kn[0] * 1.02, kn[1] - 0.004, kn[2] + 0.012], [L * 0.55, L * 0.66, L * 0.52]), L * 0.3);
  c.add('sh*', cone(kn, an, L * 0.58, L * 0.31, 0.85), L * 0.3);
  c.add('sh*', cone(mix(kn, an, 0.16).map((v, i) => v - (i === 2 ? L * 0.42 : 0)), mix(kn, an, 0.52).map((v, i) => v - (i === 2 ? L * 0.16 : 0)), L * 0.68, L * 0.3, 0.78), L * 0.35);
  c.add('ft*', ell([an[0], an[1] + 0.002, an[2] - L * 0.1], [L * 0.38, L * 0.5, L * 0.46]), L * 0.25);
  c.add('ft*', cone(an, to, L * 0.33, L * 0.42, 0.95), L * 0.2);
  c.add('ft*', cone([an[0], an[1] - 0.01, an[2] - L * 0.22], [to[0], to[1] + 0.02, to[2] - L * 0.3], L * 0.17, L * 0.16), L * 0.12); // tendão
  for (const k of [-1, 0, 1]) {
    const a = k * 0.4, d = [Math.sin(a), Math.cos(a)], l = L * (k ? 1.75 : 2.2), p = (m, y) => [to[0] + k * L * 0.26 + d[0] * l * m, y, to[2] + d[1] * l * m], lift = s.sickle && k === -1 ? 0.03 : 0;
    c.add('to*', cone(p(-0.05, 0.036), p(0.45, 0.03 + lift), L * 0.31, L * 0.22), L * 0.16);
    c.add('to*', cone(p(0.45, 0.029 + lift), p(0.95, 0.021 + lift), L * 0.22, L * 0.15), L * 0.06);
    for (const [m, r] of [[0.28, 0.24], [0.62, 0.21], [0.92, 0.16]]) c.add('to*', ell(p(m, L * r * 0.72 + lift), [L * r, L * r * 0.72, L * r * 1.15]), L * 0.05); // almofadas
    hard.push({ type: 'claw', at: p(0.98, 0.026 + lift), dir: s.sickle && k === -1 ? [d[0], 0.75, 0.7] : [d[0], -0.12, d[1]], down: s.sickle && k === -1 ? 1.5 : 0.8, len: L * (s.sickle && k === -1 ? 1.25 : 0.72), r: L * 0.14, bone: 'to*', pair: true });
  }
  c.add('ft*', cone([to[0] * 0.86, to[1] + 0.03, to[2] - L * 0.35], [to[0] * 0.8, to[1] + 0.008, to[2] - L * 0.75], L * 0.13, L * 0.09), L * 0.08);

  // Braço
  const ay = G - b * 0.56, az = b * 1.72, sh = [b * 0.56, ay, az], el = [b * 0.66 + A * 0.12, ay - A * 0.48, az - A * 0.1], wr = [b * 0.62 + A * 0.12, ay - A * 0.68, az + A * 0.36], ha = [b * 0.56 + A * 0.12, ay - A * 0.86, az + A * 0.55];
  J('arL', 'chest', ...sh);
  c.add('chest', ell(sh, [A * 0.22 + b * 0.05, A * 0.26 + b * 0.08, A * 0.24 + b * 0.06]), b * 0.18);
  c.add('ar*', cone(sh, el, A * 0.17, A * 0.11), A * 0.12); c.add('ar*', cone(el, wr, A * 0.115, A * 0.065), A * 0.06); c.add('ar*', cone(wr, ha, A * 0.07, A * 0.065), A * 0.05);
  for (let k = 0; k < s.fingers; k++) {
    const o = (k - (s.fingers - 1) / 2) * A * 0.1, tip = [ha[0] + o * 1.5, ha[1] - A * 0.16, ha[2] + A * 0.18];
    c.add('ar*', cone([ha[0] + o, ha[1], ha[2]], tip, A * 0.05, A * 0.042), A * 0.04);
    hard.push({ type: 'claw', at: [tip[0], tip[1] + A * 0.03, tip[2] - A * 0.02], dir: [0, -0.75, 0.55], down: 1.1, len: A * 0.24, r: A * 0.032, bone: 'ar*', pair: true });
  }

  // Cabeça
  const H = new Head({ at: [hy, hz], L: HL, pitch: 0.1, skull: s.skull, jaw: s.jaw, sq: s.sq, gape: 0.34 });
  J('jaw', 'head', ...H.world(0, H.hinge[0], H.hinge[1]));
  const [ex, ey, ef] = s.eye.at, br = s.brow, u = (f) => H.upper(f), lumps = [
    [[0.14, -0.05, 0.14], [0.06, 0.13, 0.1], 0.2, 0.05],                                       // músculo da mastigação
    [[ex * 0.88, ey + (s.croc ? 0.028 : 0.06), ef + 0.05], [0.036, 0.024 + 0.01 * br, 0.07], -0.2, 0.05],     // crista à frente do olho
    [[ex * 0.98, ey + (s.croc ? 0.02 : 0.045), ef - 0.075], [0.036, 0.026 + 0.008 * br, 0.055], 0.3, 0.05],         // saliência atrás do olho
    [[u(0.3)[3] * 0.93, -0.012, 0.3], [0.03, 0.035, 0.13], -0.1, 0.03],                        // osso da bochecha
    [[u(0.6)[3] * 0.62, u(0.6)[1] * 0.86, 0.62], [0.022, 0.022, 0.26], 0.09, 0.04],            // crista nasal
    [[u(0.7)[3] * 0.93, 0.0, 0.7], [0.014, 0.022, 0.19], 0.0, 0.05],                          // lábio
  ];
  if (br > 0.4) for (let i = 0; i < 7; i++) { const f = 0.5 + i * 0.065; lumps.push([[0.014 * (i % 2), u(f)[1] * 0.93, f], [0.03, 0.018, 0.03], 0, 0.035]); }
  const hollows = [
    [[u(0.54)[3] * 1.12, 0.075, 0.53], [0.034, 0.048, 0.085], 0.15, 0.04], [[u(0.7)[3] * 1.12, 0.065, 0.7], [0.022, 0.03, 0.045], 0.1, 0.035],
    [[u(0.2)[3] * 1.13, 0.11, 0.2], [0.05, 0.075, 0.05], 0.2, 0.05], [[u(0.2)[3] * 0.4, u(0.2)[1] * 1.18, 0.16], [0.05, 0.045, 0.08], 0, 0.05],
  ];
  if (s.croc) hollows.splice(0, 2); // focinho estreito: sem as cavidades laterais
  if (s.horns) c.add('head', H.in(ell([0.13, 0.27, 0.3], [0.085, 0.07, 0.095], 0)), 0.06 * HL);
  const parts = carveHead(c, H, { brow: br, neckBlend: HL * 0.2, lumps, hollows, jawLumps: [[[H.lower(0.5)[3] * 0.6, H.lower(0.5)[2] * 0.72, 0.5], [0.045, 0.03, 0.34], -0.03, 0.06]], mouth: [0.3, 0.985], eye: s.eye, nostril: { at: [u(0.93)[3] * 0.72, u(0.92)[1] * 0.66, 0.915], r: s.croc ? 0.014 : 0.023 } });
  if (s.horns) hard.push({ type: 'horn', pts: [H.world(0.09, 0.2, 0.3), H.world(0.2, 0.34, 0.28), H.world(0.29, 0.43, 0.32)], r: 0.075 * HL, bone: 'head', pair: true });
  if (s.browHorns) hard.push({ type: 'horn', skin: true, pts: [H.world(0.1, 0.17, 0.42), H.world(0.12, 0.27, 0.4), H.world(0.125, 0.33, 0.35)], r: 0.062 * HL, bone: 'head', pair: true });
  if (s.studs) for (let i = 0; i < 30; i++) { const z = lerp(-b * 1.6, b * 1.5, (i >> 1) / 14), row = i % 2 ? 0.3 : 0.58, y = G + b * (0.84 - row * 0.32 - 0.1 * Math.abs(z / b) * 0.6); c.add(z > b ? 'chest' : 'hips', ell([b * row * 0.8, y, z], [b * 0.045, b * 0.04, b * 0.06]), b * 0.05); }
  if (s.ridge) for (let i = 0; i < 26; i++) { const z = lerp(-b * 1.7, s.crown ? nz + s.n * s.reach * s.crown : b * 1.35, i / 25), q = body.at(G + b, z); hard.push({ type: 'claw', at: [0, q[0] + q[3] * 0.97, z], dir: [0, 1, -0.5], down: 0.1, len: b * (0.12 + 0.17 * Math.sin((i / 25) * Math.PI)), r: b * 0.05, bone: z > nz ? 'neck' : z > b ? 'chest' : z < -b * 1.3 ? 't1' : 'hips', skin: true }); }
  const [tu, su, td, sd] = s.teeth;
  hard.push({ type: 'eye', at: H.world(ex - s.eye.r * 0.1, ey, ef), r: s.eye.r * 1.06 * HL, iris: s.paint.iris, slit: true });
  hard.push({ type: 'tongue', pts: [0.3, 0.5, 0.7, 0.84].map((f, i) => [...H.jawWorld(0, H.lower(f)[1] - 0.012 + i * 0.003, f), H.lower(f)[3] * 0.5 * HL * (1 - i * 0.12)]) });
  for (const t of [...rowOfTeeth(H, { from: 0.42, to: 0.975, n: tu, size: su, seed: 3 }), ...rowOfTeeth(H, { from: 0.44, to: 0.945, n: td, size: sd, jaw: true, seed: 9 })]) hard.push({ type: 'tooth', ...t });

  // Relevo fino: dobras do pescoço e das juntas, costelas, tendões
  const nk = (y, z) => gauss(z, nz + s.n * 0.2, s.n * 0.55) * smooth(hz + HL * 0.12, hz - HL * 0.05, z);
  const jointAt = (x, y, z) => Math.max(gauss(Math.hypot(y - kn[1], z - kn[2]), 0, L * 0.9), gauss(Math.hypot(y - an[1], z - an[2]), 0, L * 0.8), gauss(Math.hypot(y - to[1], z - to[2]), 0, L * 0.7)) * smooth(b * 0.4, b * 0.6, x);
  c.fine = (x, y, z) => {
    const [ly, lf] = H.local(y, z), head = smooth(0.0, 0.12, lf), q = 1 - head, n1 = fbm(x * 15 + 3, y * 15, z * 15), w = noise(x * 9, y * 9, z * 9);
    const neck = nk(y, z) * q * (folds((z * 0.75 - y * 0.62) * 62 + w * 1.6) - 0.35) * 0.003 * (nr / 0.08);
    const ribs = gauss(z, b * 0.85, b * 0.7) * smooth(0.35 * b, 0.6 * b, x) * smooth(G + b * 0.45, G - b * 0.1, y) * Math.sin(z * 9.2 / b + (y - G) * 3.4 / b) * b * 0.013 * smooth(G - b * 0.95, G - b * 0.4, y);
    const tail = smooth(tz, tz - tl * 0.15, z) * (Math.sin(z * 118) * 0.0012) * smooth(G - b * 0.4, G, y);
    const jt = jointAt(x, y, z) * (folds(y * 150 + w * 2) - 0.3) * L * 0.022;
    const belly = smooth(G - b * 0.5, G - b * 0.95, y) * gauss(z, b * 0.2, b * 0.8) * (folds(z * 75 + w * 1.4) - 0.3) * b * 0.013;
    const face = head * (fbm(x * 40, y * 40, z * 40) * 0.0022 + 0.0016 * Math.max(0, Math.sin(lf * 62)) * gauss(ly, 0.005, 0.03)) * (HL / 0.31);
    return n1 * 0.0024 * q * (b / 0.18) + neck + ribs + tail + jt + belly + face;
  };
  const wrinkle = (x, y, z) => clamp(0.35 + nk(y, z) * 0.7 + jointAt(Math.abs(x), y, z) * 0.8 + smooth(G - b * 0.3, G - b, y) * 0.3, 0, 1) * (1 - 0.35 * smooth(0, 0.2, H.local(y, z)[1]));
  const eyeP = H.world(ex, ey, ef), top = Math.max(rings.reduce((m, r) => Math.max(m, r[0] + r[3]), 0), hy + HL * 0.3, ...(s.fin ?? []).map(([z, h]) => base(z) + h * 1.05)) + 0.05, w = Math.max(b * 1.15, X + L * 1.6), e = s.eye.r * HL;
  const hw = Math.max(0.36 * HL, nr * 1.9), hb = { min: [-hw, hy - HL * 0.62, hz - HL * 0.06], max: [hw, hy + HL * 0.42, hz + HL * 1.06] };
  return { id, c, bones, hard, H, parts, rings, body, wrinkle, pattern: s.pattern?.(s, H, base), paint: s.paint, scale: 1, spineBase: (y, z) => body.at(y, z),
    legs: [{ j: ['th', 'sh', 'ft', 'to'] }], girth: b * 0.62, hip: G, amp: 0.66, gape: H.gape,
    regions: [
      { min: [-w, -0.06, tz - tl - 0.03], max: [w, top, hz + 0.02], h: 0.0155 * (s.detail ?? 1) },
      { min: [-w, -0.06, -0.17], max: [w, 0.13, to[2] + L * 2.6], h: 0.0095 },
      { min: [-b * 0.8 - A * 0.4, ay - A * 1.2, az - A * 0.4], max: [b * 0.8 + A * 0.4, ay - A * 0.1, az + A * 0.95], h: Math.max(0.0055, A * 0.05) },
      { ...hb, h: HL * 0.025 },
      ...[-1, 1].map((d) => ({ min: [Math.min(d * eyeP[0] - e * 2.4, d * eyeP[0] + e * 2.4), eyeP[1] - e * 2.4, eyeP[2] - e * 2.6], max: [Math.max(d * eyeP[0] - e * 2.4, d * eyeP[0] + e * 2.4), eyeP[1] + e * 2.6, eyeP[2] + e * 2.6], h: e * 0.26 })),
    ] };
}

// ---------- Quadrúpedes, em metros ----------
// spine: anéis [y, z, lateral, cima, baixo, osso]; hind/front: quadril/ombro, joelho/cotovelo, tornozelo/punho, pé
const CH = ['t4', 't3', 't2', 't1', 'hips', 'chest', 'n1', 'n2', 'head'];
export const QUADS = {
  parasauro: {
    size: 4.2, joints: [['hips', null, 2.5, -0.6], ['t1', 'hips', 2.5, -1.4], ['t2', 't1', 2.43, -2.5], ['t3', 't2', 2.3, -3.6], ['t4', 't3', 2.18, -4.6], ['chest', 'hips', 2.4, 0.5], ['n1', 'chest', 2.35, 1.45], ['n2', 'n1', 2.78, 2.12], ['head', 'n2', 3.24, 2.62]],
    spine: [[2.08, -5.65, 0.04, 0.045, 0.045, 0], [2.18, -4.7, 0.1, 0.14, 0.14, 0.9], [2.3, -3.6, 0.18, 0.29, 0.28, 2], [2.42, -2.5, 0.29, 0.48, 0.46, 3], [2.5, -1.5, 0.45, 0.68, 0.66, 3.3], [2.55, -0.6, 0.58, 0.8, 0.82, 4], [2.48, 0.3, 0.66, 0.78, 0.9, 4.5], [2.3, 1.05, 0.5, 0.62, 0.74, 5], [2.4, 1.62, 0.31, 0.42, 0.5, 5.8], [2.78, 2.08, 0.215, 0.29, 0.33, 7], [3.12, 2.46, 0.18, 0.24, 0.26, 7.6], [3.26, 2.72, 0.16, 0.19, 0.2, 8]],
    head: { at: [3.27, 2.66], L: 1.12, pitch: 0.42, hinge: [-0.08, 0.13], gape: 0.18, sq: 2.3, taper: 0.4,
      skull: [[0, 0.17, -0.16, 0.14], [0.18, 0.2, -0.11, 0.168], [0.36, 0.19, -0.07, 0.15], [0.55, 0.155, -0.065, 0.112], [0.72, 0.115, -0.07, 0.098], [0.86, 0.075, -0.08, 0.122], [0.95, 0.03, -0.095, 0.11], [1, -0.03, -0.1, 0.035]],
      jaw: [[0.05, -0.08, -0.25, 0.125], [0.25, -0.085, -0.265, 0.146], [0.5, -0.085, -0.215, 0.105], [0.74, -0.09, -0.175, 0.088], [0.88, -0.095, -0.16, 0.1], [0.95, -0.11, -0.145, 0.03]] },
    // Crista oca: nasce no focinho, passa sobre os olhos e curva para baixo na ponta
    crest: [[3.74, 1.2, 0.03, 0.035, 0.035], [3.8, 1.29, 0.066, 0.082, 0.082], [3.93, 1.6, 0.078, 0.1, 0.105], [3.97, 2.0, 0.09, 0.115, 0.13], [3.86, 2.42, 0.098, 0.125, 0.16], [3.63, 2.82, 0.1, 0.125, 0.19], [3.37, 3.12, 0.088, 0.09, 0.14], [3.12, 3.4, 0.055, 0.05, 0.07]],
    eye: { at: [0.13, 0.085, 0.29], r: 0.036 }, nostril: { at: [0.066, 0.045, 0.83], r: 0.022 }, beak: 0.83,
    hind: [[0.4, 2.35, -0.55], [0.56, 1.42, -0.05], [0.52, 0.62, -0.78], [0.52, 0.13, -0.5]], hr: [0.52, 0.27, 0.14, 0.17], front: [[0.38, 1.78, 1.02], [0.44, 1.18, 0.8], [0.41, 0.5, 1.06], [0.41, 0.08, 1.13]], fr: [0.21, 0.125, 0.08, 0.1],
    toes: true, detail: 0.8, folds: 0.4, amp: 0.6, paint: { back: 0x4d2415, side: 0x683a1e, belly: 0xa09070, mark: 0x1a0f0a, face: 0x8f7450, gold: 0x7a5a2e, crest: 0x2c1812, pale: 0x9c8060, foot: 0x3f3a34, iris: 0xe0901c, bars: 0 },
  },
  triceratopes: {
    size: 3, joints: [['hips', null, 1.8, -1.0], ['t1', 'hips', 1.7, -1.8], ['t2', 't1', 1.5, -2.4], ['t3', 't2', 1.25, -3.1], ['t4', 't3', 1.05, -3.7], ['chest', 'hips', 1.75, 0.3], ['n1', 'chest', 1.65, 1.3], ['n2', 'n1', 1.66, 1.6], ['head', 'n2', 1.66, 1.9]],
    spine: [[0.92, -4.35, 0.02, 0.03, 0.03, 0], [1.08, -3.5, 0.12, 0.17, 0.17, 1], [1.36, -2.6, 0.27, 0.38, 0.38, 2], [1.64, -1.8, 0.54, 0.66, 0.72, 3.2], [1.8, -1.0, 0.8, 0.9, 0.9, 4], [1.78, -0.1, 0.98, 0.9, 1.02, 4.4], [1.7, 0.8, 0.84, 0.76, 0.94, 5], [1.62, 1.4, 0.56, 0.6, 0.72, 5.8], [1.62, 1.85, 0.4, 0.46, 0.5, 7.6], [1.62, 2.15, 0.34, 0.4, 0.4, 8]],
    head: { at: [1.62, 1.92], L: 2.08, pitch: 0.3, hinge: [-0.1, 0.14], gape: 0.14, sq: 2.3, taper: 0.45,
      skull: [[0, 0.17, -0.15, 0.2], [0.15, 0.21, -0.12, 0.215], [0.3, 0.205, -0.085, 0.185], [0.45, 0.18, -0.075, 0.125], [0.62, 0.17, -0.075, 0.09], [0.78, 0.13, -0.09, 0.068], [0.9, 0.07, -0.12, 0.045], [0.97, 0.0, -0.165, 0.026], [1, -0.07, -0.18, 0.01]],
      jaw: [[0.05, -0.1, -0.26, 0.15], [0.25, -0.1, -0.27, 0.15], [0.48, -0.1, -0.225, 0.095], [0.7, -0.105, -0.2, 0.058], [0.84, -0.125, -0.205, 0.036], [0.91, -0.14, -0.185, 0.012]] },
    eye: { at: [0.178, 0.075, 0.335], r: 0.0215 }, nostril: { at: [0.052, 0.045, 0.765], r: 0.026 }, beak: 0.74,
    hind: [[0.58, 1.62, -0.95], [0.72, 0.98, -0.62], [0.7, 0.4, -0.95], [0.7, 0.12, -0.8]], hr: [0.52, 0.31, 0.23, 0.27], front: [[0.6, 1.32, 0.98], [0.8, 0.84, 0.72], [0.72, 0.36, 0.95], [0.72, 0.12, 1.02]], fr: [0.36, 0.25, 0.19, 0.24], folds: 0.7,
    amp: 0.56, paint: { back: 0x3e3a26, side: 0x5c5438, belly: 0xb29c72, mark: 0x26231a, face: 0x4c4a33, warm: 0x6a5b36, net: 0x9a8a62, iris: 0x54331a, bars: 0.3 },
  },
  estegossauro: {
    size: 4, joints: [['hips', null, 2.05, -0.8], ['t1', 'hips', 1.85, -1.5], ['t2', 't1', 1.5, -2.3], ['t3', 't2', 1.14, -3.05], ['t4', 't3', 0.95, -3.6], ['chest', 'hips', 1.95, 0.3], ['n1', 'chest', 1.4, 1.4], ['n2', 'n1', 1.2, 2.0], ['head', 'n2', 1.12, 2.56]],
    spine: [[0.86, -4.25, 0.03, 0.04, 0.04, 0], [0.98, -3.5, 0.14, 0.17, 0.17, 0.8], [1.36, -2.6, 0.27, 0.35, 0.36, 2], [1.8, -1.6, 0.48, 0.62, 0.64, 3.2], [2.05, -0.8, 0.66, 0.82, 0.88, 4], [1.98, 0, 0.82, 0.86, 1.04, 4.4], [1.68, 0.9, 0.64, 0.7, 0.88, 5], [1.4, 1.5, 0.34, 0.42, 0.5, 5.7], [1.2, 2.05, 0.2, 0.24, 0.27, 7], [1.13, 2.45, 0.135, 0.16, 0.16, 7.7], [1.12, 2.65, 0.115, 0.13, 0.13, 8]],
    head: { at: [1.12, 2.56], L: 0.76, pitch: 0.2, hinge: [-0.07, 0.14], gape: 0.2, sq: 2.3, taper: 0.4,
      skull: [[0, 0.17, -0.15, 0.16], [0.18, 0.2, -0.1, 0.19], [0.38, 0.17, -0.06, 0.155], [0.6, 0.125, -0.055, 0.11], [0.8, 0.085, -0.06, 0.08], [0.93, 0.04, -0.07, 0.056], [1, -0.02, -0.07, 0.016]],
      jaw: [[0.05, -0.08, -0.23, 0.13], [0.28, -0.075, -0.22, 0.15], [0.55, -0.075, -0.17, 0.1], [0.8, -0.075, -0.14, 0.065], [0.93, -0.085, -0.12, 0.025]] },
    eye: { at: [0.142, 0.085, 0.36], r: 0.03 }, nostril: { at: [0.05, 0.045, 0.83], r: 0.022 }, beak: 0.8,
    hind: [[0.46, 1.9, -0.75], [0.6, 1.15, -0.46], [0.58, 0.45, -0.74], [0.58, 0.12, -0.6]], hr: [0.5, 0.28, 0.2, 0.25], front: [[0.46, 1.18, 0.95], [0.62, 0.74, 0.76], [0.56, 0.32, 0.95], [0.56, 0.11, 1.0]], fr: [0.3, 0.2, 0.155, 0.2], detail: 0.68, mosaic: true, folds: 0.45,
    amp: 0.56, paint: { back: 0x24261a, side: 0x403f28, belly: 0x6e624a, mark: 0x12130c, face: 0x4c4c2c, net: 0x6f6b45, foot: 0x453a2c, iris: 0x5c3c1a, bars: 0 },
  },
  brontossauro: {
    size: 8, joints: [['hips', null, 3.8, -1.7], ['t1', 'hips', 3.6, -3.2], ['t2', 't1', 3.0, -5.4], ['t3', 't2', 2.3, -7.8], ['t4', 't3', 1.6, -10.2], ['chest', 'hips', 3.8, 0.5], ['n1', 'chest', 4.1, 2.5], ['n2', 'n1', 5.6, 4.7], ['head', 'n2', 7.6, 8.1]],
    spine: [[1.15, -12.6, 0.02, 0.02, 0.02, 0], [1.55, -10.6, 0.07, 0.09, 0.09, 0.4], [2.2, -8.2, 0.15, 0.21, 0.2, 1.2], [2.95, -5.9, 0.32, 0.46, 0.46, 2.2], [3.5, -3.9, 0.6, 0.84, 0.86, 3.2], [3.85, -1.9, 1.0, 1.12, 1.3, 4], [3.85, 0, 1.32, 1.12, 1.66, 4.5], [3.85, 1.6, 1.08, 1.05, 1.42, 5], [4.2, 2.8, 0.68, 0.84, 1.0, 5.7], [5.0, 3.95, 0.43, 0.58, 0.64, 6.3], [6.0, 5.3, 0.33, 0.42, 0.44, 7], [6.9, 6.7, 0.26, 0.33, 0.34, 7], [7.42, 7.75, 0.215, 0.26, 0.26, 7.5], [7.58, 8.2, 0.19, 0.22, 0.2, 8]],
    head: { at: [7.6, 8.08], L: 1.12, pitch: 0.36, hinge: [-0.08, 0.14], gape: 0.2, sq: 2.4, taper: 0.38,
      skull: [[0, 0.16, -0.14, 0.155], [0.18, 0.2, -0.1, 0.19], [0.38, 0.2, -0.065, 0.17], [0.58, 0.14, -0.065, 0.14], [0.78, 0.075, -0.07, 0.13], [0.93, 0.03, -0.07, 0.105], [1, -0.03, -0.065, 0.03]],
      jaw: [[0.05, -0.09, -0.23, 0.14], [0.3, -0.085, -0.21, 0.155], [0.6, -0.085, -0.17, 0.12], [0.85, -0.085, -0.145, 0.1], [0.95, -0.095, -0.12, 0.03]] },
    eye: { at: [0.142, 0.09, 0.32], r: 0.03 }, nostril: { at: [0.06, 0.1, 0.63], r: 0.028 }, beak: 9, pegs: true,
    hind: [[0.8, 3.4, -1.7], [1.02, 1.95, -1.32], [0.98, 0.72, -1.6], [0.98, 0.22, -1.46]], hr: [0.72, 0.42, 0.3, 0.38], front: [[0.86, 3.2, 1.48], [1.08, 2.02, 1.22], [1.0, 0.8, 1.45], [1.0, 0.2, 1.5]], fr: [0.5, 0.34, 0.25, 0.32],
    amp: 0.46, paint: { back: 0x2c2f2e, side: 0x59574c, belly: 0x978d76, mark: 0x1d1f1f, face: 0x55524a, warm: 0x6e6046, iris: 0x6e4a20, bars: 0.5 },
  },
};

/** Pintura do parasauro: ferrugem no dorso, flanco dourado, ventre creme, faixa clara e listras na coxa. */
function hadrosaur(s, H) {
  const [h0, h1] = s.hind, stripe = (v, w) => smooth(1 - w, 1 - w * 0.45, Math.sin(v) * 0.5 + 0.5);
  return ({ p: [x, y, z], h, pal, blot, fine, isHead, crest, ly, lf }) => {
    const hind = smooth(0.62, 0.3, Math.abs(z - lerp(h0[2], h1[2], clamp((h0[1] - y) / (h0[1] - h1[1]), 0, 1)))) * smooth(0.24, 0.42, Math.abs(x)) * smooth(2.95, 2.4, y), leg = smooth(1.5, 0.95, y);
    const low = smooth(-0.35, -0.75, h + blot * 0.18) * (1 - hind) * (1 - leg);
    let c = mix(pal.side, pal.back, smooth(-0.05, 0.75, h + blot * 0.3));
    c = mix(c, pal.gold, 0.8 * gauss(z, 0.45, 0.75) * gauss(h, 0.08, 0.42) * (1 - hind)); // flanco
    c = mix(c, pal.gold, 0.5 * smooth(-1.6, -2.8, z) * gauss(h, 0.0, 0.4));
    c = mix(c, pal.back, 0.8 * hind * smooth(-1.0, -0.2, z) + 0.45 * smooth(1.2, 1.9, z) * smooth(-0.35, 0.2, h));
    c = mix(c, pal.belly, low * 0.92);
    c = mix(c, pal.belly, 0.6 * leg * smooth(-0.25, 0.25, blot + 0.12) + 0.45 * smooth(0.36, 0.26, Math.abs(x)) * leg); // canela clara
    c = mix(c, pal.pale, 0.5 * smooth(0.1, 0.02, Math.abs(h - 0.66 + blot * 0.06)) * smooth(-2.4, -1.2, z) * smooth(2.35, 1.7, z)); // linha clara do pescoço à anca
    c = mix(c, pal.mark, 0.85 * smooth(0.8, 0.98, h) * (0.35 + 0.65 * stripe(z * 21 + blot * 2, 0.75)) * (1 - isHead)); // dorso barrado
    c = mix(c, pal.mark, 0.5 * stripe(z * 11 + h * 2.2 + blot * 3.5, 0.5) * smooth(0.1, 0.5, h) * smooth(0.9, 0.75, h) * (1 - isHead));
    c = mix(c, pal.mark, 0.86 * stripe(y * 17 - z * 7 + blot * 3, 0.55) * hind * smooth(-0.3, -0.62, z) * smooth(0.95, 1.25, y) * smooth(2.65, 2.2, y)); // listras atrás da coxa
    c = mix(c, pal.mark, 0.6 * stripe(y * 24 + blot * 3, 0.45) * leg * smooth(0.25, 0.5, y) * smooth(-0.1, -0.5, z));
    c = mix(c, pal.foot, smooth(0.42, 0.16, y));
    if (isHead > 0) {
      let f = mix(pal.face, pal.belly, smooth(-0.02, -0.2, ly) * 0.55);
      f = mix(f, pal.back, 0.8 * smooth(0.1, 0.18, ly + blot * 0.03) + 0.5 * smooth(0.22, 0.05, lf));
      f = mix(f, pal.mark, 0.7 * smooth(0.035, 0.0, Math.abs(ly - 0.07 - (lf - 0.3) * -0.16)) * smooth(0.3, 0.42, lf) * smooth(0.8, 0.6, lf)); // traço do olho ao bico
      c = mix(c, f, isHead);
    }
    const run = fbm(y * 5 + z * 5, x * 26, (y - z * 0.5) * 9);
    return mix(c, pal.crest.map((v) => v * (1 + run * 1.1)), crest);
  };
}

export function quad(id) {
  const s = { ...QUADS[id] }, Z = s.size;
  if (id === 'brontossauro') s.spine = s.spine.map((r, i) => (i > 2 ? r : [r[0], r[1], ...r.slice(2, 5).map((v) => Math.max(v, 0.16 + i * 0.02)), r[5]]));
  s.spine = s.spine.map((r, i) => (i > 1 ? r : [r[0], r[1], ...r.slice(2, 5).map((v) => Math.max(v, Z * (i ? 0.012 : 0.0095))), r[5]])); // a ponta da cauda não pode ser mais fina que a malha
  const c = new Clay(), hard = [], bones = s.joints.map(([name, parent, y, z]) => ({ name, parent, at: [0, y, z] }));
  const body = tube(s.spine, { taper: 0.34, taperB: 0.16, soft: 0.42 }), J = (name, parent, at) => bones.push({ name, parent, at });
  const along = (y, z) => { const q = clamp(body.at(y, z)[5], 0, 8), i = Math.min(7, Math.floor(q)); return [[CH[i], 1 - (q - i)], [CH[i + 1], q - i]]; };
  c.add(along, body, 0.01 * Z);
  const [h0, h1, h2, h3] = s.hind, [f0, f1, f2, f3] = s.front, [r0, r1, r2, r3] = s.hr, [q0, q1, q2, q3] = s.fr, u = 0.01 * Z;

  // Perna traseira
  J('hL1', 'hips', h0); J('hL2', 'hL1', h1); J('hL3', 'hL2', h2);
  c.add('hips', ell([h0[0] * 0.62, h0[1] + r0 * 1.0, h0[2] - r0 * 0.1], [r0 * 0.6, r0 * 0.62, r0 * 1.7], 0.05), r0 * 0.6);
  c.add('h*1', cone([h0[0], h0[1] + r0 * 0.1, h0[2]], [h1[0], h1[1] + r1 * 0.3, h1[2] - r1 * 0.2], r0 * 1.12, r1 * 1.05, 0.68), r0 * 0.55);
  c.add('h*1', cone([h0[0] * 1.02, h0[1] - r0 * 0.05, h0[2] + r0 * 0.55], [h1[0] * 1.02, h1[1] + r1 * 0.4, h1[2]], r0 * 0.6, r1 * 0.72, 0.75), r0 * 0.3);
  c.add('h*1', cone([h0[0] * 0.96, h0[1] - r0 * 0.1, h0[2] - r0 * 0.75], [h1[0] * 0.98, h1[1] + r1 * 0.2, h1[2] - r1 * 0.75], r0 * 0.66, r1 * 0.55, 0.66), r0 * 0.3);
  c.add(() => [['t1', 0.6], ['hips', 0.4]], cone([h0[0] * 0.35, h0[1] - r0 * 0.1, h0[2] - r0 * 3.2], [h0[0] * 0.85, h0[1] - r0 * 0.5, h0[2] - r0 * 0.5], r0 * 0.55, r0 * 0.6), r0 * 0.7);
  c.add('h*2', ell([h1[0] * 1.02, h1[1], h1[2] + r1 * 0.3], [r1 * 0.78, r1 * 0.95, r1 * 0.75]), r1 * 0.4);
  c.add('h*2', cone(h1, h2, r1 * 0.9, r2 * 0.92, 0.88), r1 * 0.4);
  c.add('h*2', cone(mix(h1, h2, 0.14).map((v, i) => v - (i === 2 ? r1 * 0.4 : 0)), mix(h1, h2, 0.6).map((v, i) => v - (i === 2 ? r2 * 0.2 : 0)), r1 * 0.85, r2 * 0.8, 0.8), r1 * 0.35);
  c.add('h*3', ell([h2[0], h2[1], h2[2] - r2 * 0.25], [r2 * 0.98, r2 * 1.15, r2 * 1.1]), r2 * 0.4);
  c.add('h*3', cone(h2, [h3[0], h3[1] + r3 * 0.25, h3[2]], r2 * 0.92, r3 * 0.86), r2 * 0.4);
  c.add('h*3', ell([h3[0], h3[1] * 0.62, h3[2] + r3 * 0.12], [r3 * 1.05, Math.max(h3[1] * 0.72, r3 * 0.5), r3 * 1.18]), r3 * 0.3);
  // Perna dianteira com escápula e peitoral
  J('fL1', 'chest', f0); J('fL2', 'fL1', f1); J('fL3', 'fL2', f2);
  c.add('chest', ell([f0[0] * 0.86, f0[1] + q0 * 1.5, f0[2] - q0 * 0.75], [q0 * 0.62, q0 * 1.9, q0 * 0.85], -0.42), q0 * 0.7);
  c.add('chest', ell([f0[0] * 0.5, f0[1] - q0 * 0.45, f0[2] + q0 * 0.5], [q0 * 1.0, q0 * 0.8, q0 * 1.1]), q0 * 0.7);
  c.add('f*1', cone([f0[0], f0[1], f0[2]], [f1[0], f1[1] + q1 * 0.2, f1[2]], q0 * 0.98, q1 * 1.05, 0.8), q0 * 0.5);
  c.add('f*1', cone([f0[0] * 0.98, f0[1] - q0 * 0.1, f0[2] - q0 * 0.6], [f1[0], f1[1] + q1 * 0.3, f1[2] - q1 * 0.5], q0 * 0.6, q1 * 0.6, 0.75), q0 * 0.3);
  c.add('f*2', ell([f1[0], f1[1], f1[2] - q1 * 0.35], [q1 * 0.82, q1 * 0.95, q1 * 0.8]), q1 * 0.4);
  c.add('f*2', cone(f1, f2, q1 * 0.92, q2 * 0.92, 0.9), q1 * 0.4);
  c.add('f*2', cone(mix(f1, f2, 0.18).map((v, i) => v + (i === 2 ? q1 * 0.28 : 0)), mix(f1, f2, 0.6), q1 * 0.78, q2 * 0.8, 0.85), q1 * 0.3);
  c.add('f*3', ell(f2, [q2 * 1.02, q2 * 1.1, q2 * 1.08]), q2 * 0.4);
  c.add('f*3', cone(f2, [f3[0], f3[1] + q3 * 0.25, f3[2]], q2 * 0.92, q3 * 0.86), q2 * 0.4);
  c.add('f*3', ell([f3[0], f3[1] * 0.62, f3[2] + q3 * 0.1], [q3 * 1.05, Math.max(f3[1] * 0.72, q3 * 0.5), q3 * 1.12]), q3 * 0.3);
  if (s.toes) for (let i = -1; i <= 1; i++) { // pé de ornitópode: três dedos grossos com garra cega
    const a = i * 0.46 + 0.06, l = r3 * (i ? 2.1 : 2.6), p = (m, y) => [h3[0] + i * r3 * 0.42 + Math.sin(a) * l * m, y, h3[2] + Math.cos(a) * l * m];
    c.add('h*3', cone(p(0, h3[1] * 0.95), p(0.5, r3 * 0.62), r3 * 0.5, r3 * 0.42), r3 * 0.2);
    c.add('h*3', cone(p(0.5, r3 * 0.56), p(0.92, r3 * 0.36), r3 * 0.4, r3 * 0.32), r3 * 0.12);
    for (const m of [0.45, 0.85]) c.add('h*3', ell(p(m, r3 * 0.24), [r3 * 0.42, r3 * 0.26, r3 * 0.44]), r3 * 0.1);
    hard.push({ type: 'claw', at: p(0.98, r3 * 0.42), dir: [Math.sin(a), -0.2, Math.cos(a)], down: 0.75, len: r3 * 0.95, r: r3 * 0.27, bone: 'h*3', pair: true });
  }
  for (const [p, r, b] of s.toes ? [[f3, q3, 'f*3']] : [[h3, r3, 'h*3'], [f3, q3, 'f*3']]) for (let i = -1; i <= 1; i++) {
    const a = i * 0.72 + 0.1;
    c.add(b, ell([p[0] + Math.sin(a) * r * 0.78, r * 0.34, p[2] + Math.cos(a) * r * 0.92], [r * 0.38, r * 0.36, r * 0.46]), r * 0.14);
    hard.push({ type: 'nail', at: [p[0] + Math.sin(a) * r * 1.0, r * 0.2, p[2] + Math.cos(a) * r * 1.2], a, r: r * 0.29, bone: b, pair: true });
  }

  // Cabeça
  const H = new Head(s.head), L = H.L, up = (f) => H.upper(f), [ex, ey, ef] = s.eye.at, er = s.eye.r;
  J('jaw', 'head', H.world(0, H.hinge[0], H.hinge[1]));
  const n0 = s.spine[s.spine.length - 1];
  if (id === 'triceratopes') { // escudo: lâmina curva soldada ao crânio
    const O = [0, 1.7, 2.3], D = [0.91, -0.415], bow = (x) => (x / 1.08) ** 2 * 0.36;
    const shield = (x, y, z) => { const Y = y - O[1], F = z - O[2], a = Y * D[0] + F * D[1], v = Y * D[1] - F * D[0] - bow(x), e = Math.hypot(x / 1.06, (a - 0.66) / 0.84), out = (e - 1) * 0.92, th = lerp(0.075, 0.034, clamp(e, 0, 1)) + 0.03 * gauss(x, 0, 0.09); return Math.hypot(Math.max(out, 0), Math.max(Math.abs(v) - th, 0)) + Math.min(Math.max(out, Math.abs(v) - th), 0) - 0.018; };
    c.add('head', shield, 0.12);
    for (let i = 0; i < 11; i++) { const t = lerp(0.03, 2.35, i / 10), x = Math.sin(t) * 1.06, a = 0.66 + Math.cos(t) * 0.84, o = bow(x), p = [x, O[1] + D[0] * a + D[1] * o, O[2] + D[1] * a - D[0] * o]; c.add('head', ell(p, [0.1, 0.085, 0.07], 0.6), 0.05); }
    c.add('head', ell(H.world(0.215, -0.09, 0.2), [0.13, 0.12, 0.13]), 0.1);
    hard.push({ type: 'claw', at: [0.5, 1.4, 2.32], dir: [1, -0.5, -0.25], down: 0.2, len: 0.2, r: 0.085, bone: 'head', pair: true });
    c.add('head', ell(H.world(0.115, 0.2, 0.36), [0.15, 0.15, 0.17]), 0.1); c.add('head', ell(H.world(0, 0.19, 0.7), [0.1, 0.12, 0.16]), 0.08);
    hard.push({ type: 'horn', pts: [H.world(0.1, 0.13, 0.33), H.world(0.145, 0.32, 0.46), H.world(0.175, 0.43, 0.67), H.world(0.18, 0.51, 0.96)], r: 0.135, bone: 'head', pair: true });
    hard.push({ type: 'horn', pts: [H.world(0, 0.12, 0.68), H.world(0, 0.27, 0.75), H.world(0, 0.34, 0.83)], r: 0.095, bone: 'head' });
  }
  const crest = s.crest && tube(s.crest, { sq: 2.2 });
  if (crest) c.add('head', crest, 0.07);
  if (s.toes) c.add(along, tube(s.spine.slice(0, 9).map(([y, z, w, t, b, q], i) => [y, z, Math.max(0.03, w * 0.13), t + 0.02 + 0.075 * Math.sin(Math.PI * Math.min(1, (i + 0.6) / 8.5)), b * 0.3, q]), { soft: 0.42 }), 0.09); // quilha contínua no dorso
  const parts = carveHead(c, H, { neckBlend: n0[3] * 1.2, eye: s.eye, nostril: s.nostril, brow: 0, mouth: [0.46, id === 'triceratopes' ? 0.8 : 0.95],
    lumps: [[[up(0.16)[3] * 0.82, -0.05, 0.16], [0.055, 0.13, 0.1], 0.2, 0.05], [[ex * 0.86, ey + 0.045, ef + 0.02], [0.036, 0.022, 0.08], -0.1, 0.06], [[up(0.33)[3] * 0.92, -0.03, 0.33], [0.028, 0.035, 0.12], -0.1, 0.03], [[up(0.6)[3] * 0.94, up(0.6)[2] + 0.02, 0.62], [0.014, 0.02, 0.24], 0, 0.06]],
    hollows: [[[up(0.5)[3] * 1.18, 0.06, 0.5], [0.04, 0.045, 0.075], 0.1, 0.04], [[up(0.2)[3] * 1.15, 0.1, 0.19], [0.045, 0.065, 0.05], 0.2, 0.05]] });
  hard.push({ type: 'eye', at: H.world(ex - er * 0.1, ey, ef), r: er * 1.06 * L, iris: s.paint.iris });
  hard.push({ type: 'tongue', pts: [0.48, 0.58, 0.68, 0.78].map((f, i) => [...H.jawWorld(0, H.lower(f)[1] - 0.012, f), H.lower(f)[3] * 0.5 * L * (1 - i * 0.12)]) });
  if (s.pegs) for (const jaw of [false, true]) for (let i = 0; i < 9; i++) { const f = 0.97 - i * 0.03, t = jaw ? H.lower(Math.min(f, 0.93)) : H.upper(f); for (const d of [-1, 1]) hard.push({ type: 'tooth', base: (jaw ? H.jawWorld.bind(H) : H.world.bind(H))(d * t[3] * 0.8 * Math.min(1, 0.4 + i * 0.12), jaw ? t[1] - 0.008 : t[2] + 0.012, f - (jaw ? 0.03 : 0.02)), dir: H.dir([0, jaw ? 1 : -1, 0.1], jaw), back: H.dir([0, 0, -1]), len: 0.034 * L, r: 0.0085 * L, bone: jaw ? 'jaw' : 'head', peg: true }); }

  const top = (z) => { let y = 0; for (let k = 0; k < s.spine.length - 1; k++) { const A = s.spine[k], B = s.spine[k + 1]; if (z >= A[1] && z <= B[1]) { const q = body.at(lerp(A[0], B[0], (z - A[1]) / (B[1] - A[1])), z); y = q[0] + q[3]; } } return y; };
  const boneAt = (y, z) => { const w = along(y, z); return w[0][1] > w[1][1] ? w[0][0] : w[1][0]; };
  if (id === 'estegossauro') {
    for (let i = 0; i < 15; i++) { const t = i / 14, z = lerp(2.3, -3.2, t), y = top(z), h = 0.16 + 1.12 * Math.sin(Math.PI * Math.min(1, t * 0.9 + 0.05)) ** 1.6; hard.push({ type: 'plate', at: [(i % 2 ? 1 : -1) * 0.11 * (0.45 + h), y - 0.07, z], h, lean: (i % 2 ? 1 : -1) * 0.13, bone: boneAt(y, z), seed: i }); }
    for (const z of [-3.5, -3.85]) hard.push({ type: 'horn', pts: [[0.05, top(z) - 0.1, z], [0.36, top(z) + 0.1, z - 0.16], [0.72, top(z) + 0.34, z - 0.55]], r: 0.07, bone: 't4', pair: true });
  }
  if (id === 'brontossauro') for (let i = 0; i < 60; i++) { const z = lerp(5.6, -11, i / 59), y = top(z); hard.push({ type: 'claw', skin: true, at: [0, y - 0.05, z], dir: [0, 1, -0.4], down: 0.1, len: 0.19 + 0.05 * noise(i * 1.3, 2, 1), r: 0.06, bone: boneAt(y, z) }); }

  // Relevo: dobras grossas de pele, como em elefantes e rinocerontes
  const mosaic = s.mosaic && ((x, y, z) => cells(Math.abs(x) * 4.6, y * 4.6, z * 4.6)), soft = s.folds ?? 1, neckAt = (y, z) => smooth(f0[2] + q0, f0[2] + q0 * 3, z), jointAt = (x, y, z) => Math.max(...[[h1, r1], [h2, r2], [f1, q1], [f2, q2]].map(([p, r]) => gauss(Math.hypot(y - p[1], z - p[2]), 0, r * 1.5))) * smooth(h0[0] * 0.45, h0[0] * 0.8, x);
  const flank = (y, z) => gauss(z, h0[2] + r0 * 1.9, r0 * 0.8) + gauss(z, f0[2] - q0 * 2.2, q0 * 1.1);
  c.fine = (x, y, z) => {
    const k = 1 / Z, [ly, lf] = H.local(y, z), head = smooth(0.0, 0.15, lf) * (Math.abs(ly) < 0.7 ? 1 : 0), q = 1 - head, w = noise(x * 34 * k, y * 34 * k, z * 34 * k);
    const mid = smooth(h0[2], h0[2] + r0, z) * smooth(f0[2], f0[2] - q0, z), cy = body.at(y, z);
    const ribs = mid * smooth(cy[2] * 0.4, cy[2] * 0.75, x) * smooth(cy[0] + cy[3] * 0.6, cy[0], y) * Math.sin(z * 52 * k + (y - cy[0]) * 9 * k) * 0.0022 * Z;
    return (s.mosaic ? (smooth(0, 0.3, mosaic(x, y, z)) - 0.8) * 0.016 * q * smooth(cy[0] - 0.35, cy[0] + 0.15, y) : 0) + (fbm(x * 30 * k, y * 30 * k, z * 30 * k) * 0.0035 * Z * q + ribs + neckAt(y, z) * q * (folds((z * 0.8 - (y - n0[0]) * 0.45) * 95 * k + w * 1.6) - 0.35) * 0.0028 * Z * Math.min(1, cy[2] / (0.09 * Z))
      + jointAt(x, y, z) * (folds(y * 150 * k + w * 2) - 0.3) * 0.0022 * Z + flank(y, z) * q * (folds(z * 92 * k + y * 22 * k + w * 2) - 0.3) * 0.002 * Z + head * fbm(x * 40 / L, y * 40 / L, z * 40 / L) * 0.0028 * L) * soft;
  };
  const wrinkle = (x, y, z) => clamp(0.45 + neckAt(y, z) * 0.4 + jointAt(Math.abs(x), y, z) * 0.7 + flank(y, z) * 0.5, 0, 1) * soft;
  const wx = Math.max(...s.spine.map((r) => r[2])) * 1.12, lw = Math.max(h1[0] + r0, f1[0] + q0) * 1.05, wide = Math.max(wx, lw), eP = H.world(ex, ey, ef), e = er * L;
  const maxY = Math.max(...s.spine.map((r) => r[0] + r[3])) + 0.03 * Z, tri = id === 'triceratopes', hy = s.head.at[0], hz = s.head.at[1];
  const hb = tri ? { min: [-1.3, 0.4, 1.2], max: [1.24, 3.25, 4.0] } : { min: [-Math.max(0.3 * L, n0[2] * 1.7), hy - L * 0.85, hz - L * 0.05], max: [Math.max(0.3 * L, n0[2] * 1.7), hy + L * 0.36, hz + L * 1.02] };
  const body_h = 0.0165 * Z * (id === 'brontossauro' ? 0.92 : s.detail ?? 1);
  return { id, c, bones, hard, H, parts, body, wrinkle, paint: s.paint, scale: 1 / Z, quad: true, girth: Math.max(...s.spine.map((r) => r[2])) * 0.9 / Z, hip: h0[1] / Z, amp: s.amp, gape: H.gape, beak: s.beak, crest: crest && ((x, y, z) => smooth(0.025, -0.012, crest(Math.abs(x), y, z))), pattern: id === 'parasauro' ? hadrosaur(s, H) : s.mosaic ? mosaicPaint() : null, mosaic,
    regions: [
      { min: [-wide, -0.075 * Z, s.spine[0][1] - 0.02 * Z], max: [wide, Math.max(maxY, crest ? 4.2 : 0), hz + 0.05 * Z], h: body_h },
      { min: [-lw, -0.075 * Z, h3[2] - r3 * 2], max: [lw, r3 * 1.7, f3[2] + q3 * 2.2], h: body_h * 0.62 },
      ...(s.toes ? [{ min: [-lw, -0.05, h3[2] - r3 * 1.4], max: [lw, r3 * 1.5, h3[2] + r3 * 3.4], h: 0.024 }] : []),
      ...(crest ? [{ min: [-0.24, 3.05, 1.18], max: [0.24, 4.2, 3.5], h: 0.026 }] : []),
      { ...hb, h: tri ? 0.046 : L * 0.024 },
      ...[-1, 1].map((d) => ({ min: [Math.min(d * eP[0] - e * 2.4, d * eP[0] + e * 2.4), eP[1] - e * 2.4, eP[2] - e * 2.6], max: [Math.max(d * eP[0] - e * 2.4, d * eP[0] + e * 2.4), eP[1] + e * 2.6, eP[2] + e * 2.6], h: e * 0.27 })),
    ] };
}

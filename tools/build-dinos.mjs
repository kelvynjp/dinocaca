// Gera js/dinos/<espécie>.bin. Uso: node tools/build-dinos.mjs [espécie...]
// Só é preciso rodar de novo quando a anatomia mudar; o jogo apenas carrega os arquivos prontos.
import { mkdirSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { mesh, clamp, lerp, smooth, gauss, noise, fbm } from './sdf.mjs';
import { BIPEDS, QUADS, biped, quad } from './anatomy.mjs';

const OUT = new URL('../js/dinos/', import.meta.url);
mkdirSync(OUT, { recursive: true });
const rgb = (hex) => [hex >> 16 & 255, hex >> 8 & 255, hex & 255].map((v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
const mix = (a, b, t) => a.map((v, i) => lerp(v, b[i], clamp(t, 0, 1)));
const sub = (a, b) => a.map((v, i) => v - b[i]), add = (a, b, k = 1) => a.map((v, i) => v + b[i] * k), norm = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const HORN = rgb(0x6f624c), BONE = rgb(0xb5a583), DARK = rgb(0x15110d), TOOTH = rgb(0xcfc09a), ROOT = rgb(0x6e5230), GUM = rgb(0x4a2422), FLESH = rgb(0x5f3230), LIP = rgb(0x231a16);

function build(id, coarse = 1) {
  const M = BIPEDS[id] ? biped(id, coarse) : quad(id), { c, H } = M, Z = 1 / M.scale, L = H.L;
  const names = [], index = {};
  for (const b of M.bones) for (const n of /L\d?$/.test(b.name) && b.name.length > 2 ? [b, { name: b.name.replace('L', 'R'), parent: b.parent.replace(/L(\d?)$/, 'R$1'), at: [-b.at[0], b.at[1], b.at[2]] }] : [b]) { index[n.name] = names.length; names.push(n); }
  const eye = M.hard.find((h) => h.type === 'eye');
  [eye.ly, eye.lf] = H.local(eye.at[1], eye.at[2]);
  index.lid = names.length; names.push({ name: 'lid', parent: 'head', at: [0, eye.at[1], eye.at[2]] });

  const { P, N, I } = mesh(c, coarse > 1 ? M.regions.slice(0, -2).map((r) => ({ ...r, h: r.h * coarse })) : M.regions), pal = Object.fromEntries(Object.entries(M.paint).map(([k, v]) => [k, typeof v === 'number' && v > 1 ? rgb(v) : v]));
  const V = { p: [], n: [], c: [], x: [], b: [] }; // x: [liso, rugas]
  const put = (p, n, col, gloss, wr, bones) => { V.p.push(p); V.n.push(n); V.c.push(col); V.x.push([gloss, wr]); V.b.push(bones); return V.p.length - 1; };
  const u = Z / 1;
  P.forEach((p, i) => {
    const n = N[i], [x, y, z] = p, ax = Math.abs(x), [ly, lf] = H.local(y, z), [jy, jf] = H.toJaw(ly, lf), lx = ax / L;
    // Oclusão: quanto o próprio corpo tapa a luz do céu
    let ao = 0, tot = 0;
    for (const [d, w] of [[0.008, 0.6], [0.02, 0.9], [0.045, 1], [0.1, 0.8]]) { const D = d * u; ao += w * clamp(c.raw(x + n[0] * D, y + (n[1] + 0.25) * D, z + n[2] * D) / D, 0, 1); tot += w; }
    ao = 0.3 + 0.7 * (ao / tot) ** 1.2;
    const e = 0.007 * u, cav = clamp((c.dist(x + n[0] * e, y + n[1] * e, z + n[2] * e) + c.dist(x - n[0] * e, y - n[1] * e, z - n[2] * e)) / e * 2.2, -1, 1); // >0 crista, <0 sulco
    const q = M.body.at(y, z), isHead = smooth(0.0, 0.14, lf) * (Math.abs(ly) < 0.6 ? 1 : 0), leg = smooth(0.42, 0.3, y / Z), h = clamp((y - q[0]) / (y > q[0] ? q[3] : q[4]), -1, 1);
    const blot = fbm(x * 9 / u, y * 9 / u, z * 9 / u), fine = fbm(x * 34 / u + 9, y * 34 / u, z * 34 / u);
    const outer = isHead ? 0 : smooth(M.quad ? 0.96 : 0.8, M.quad ? 1.2 : 1.05, ax / Math.max(1e-4, q[2])) * smooth(0.1, -0.4, h) * (1 - leg); // lado de fora da coxa: cor do flanco, não do ventre
    const up = lerp(lerp(lerp(h, -0.05 - 0.4 * leg, leg), clamp(ly * 4 + 0.05, -1, 1), isHead), -0.02, outer * 0.85) + blot * 0.35;
    let col = mix(pal.side, pal.back, smooth(0.05, 0.85, up) * 0.92);
    col = mix(col, pal.belly, smooth(-0.12, -0.7, up) * 0.85 * (1 - leg * 0.6));
    if (pal.warm) col = mix(col, pal.warm, 0.8 * gauss(up, 0.08, 0.42) * (0.65 + blot) * (1 - isHead * 0.7)); // flanco mais quente que o dorso
    const bar = smooth(0.35, 0.72, Math.sin(z * 26 / u + blot * 4.5 + y * 7 / u) * 0.5 + 0.5 + fine * 0.35) * smooth(-0.45, 0.25, up) * (1 - isHead * 0.75) * (1 - leg * 0.5);
    col = mix(col, pal.mark, bar * pal.bars * 0.8);
    col = mix(col, pal.face, isHead * 0.55);
    if (pal.warm) col = mix(col, pal.back, 0.75 * isHead * smooth(0.07, 0.17, ly + blot * 0.06)); // alto da cabeça escuro
    const crest = M.crest ? M.crest(x, y, z) : 0;
    if (M.pattern) col = M.pattern({ p, h, up, leg, cell: M.mosaic ? M.mosaic(x, y, z) : 0, pal, blot, fine, isHead: smooth(-0.02, 0.1, lf) * (Math.abs(ly) < 0.6 ? 1 : 0), crest, ly, lf });
    col = mix(col, pal.mark, isHead * 0.65 * Math.max(gauss(Math.hypot(ly - eye.ly, lf - eye.lf), 0, 0.055), 0.6 * smooth(0.85, 1, lf)));
    if (pal.net && !M.pattern) col = mix(col, pal.net, 0.38 * (1 - isHead * 0.6) * smooth(0.07, 0.0, Math.abs(noise(x * 5, y * 5, z * 5) + blot * 0.35))); // rugas claras
    if (!M.pattern) col = mix(col, pal.back, leg * smooth(0.18, 0.04, y / Z) * 0.55); // pés escuros
    col = col.map((v) => v * (1 + fine * 0.38 + blot * 0.22) * (1 + cav * 0.42) * lerp(0.42, 1, ao));
    let gloss = 0, wr = M.wrinkle(x, y, z);
    // Boca: gengiva, carne e lábio escuro
    const U = H.upper(lf), W = H.lower(jf), [m0, m1] = M.parts.mouth, inU = lf > m0 - 0.12 && lf < m1 + 0.01 && ly < U[2] + 0.075 && lx < U[3] * 0.84 && n[1] < 0.35, inJ = jf > m0 - 0.12 && jf < m1 && jy > W[1] - 0.075 && jy < W[1] + 0.03 && lx < W[3] * 0.84 && n[1] > -0.35;
    if (M.parts.inside(x, y, z) < 0.012 && (inU || inJ) && !(M.beak && lf > M.beak)) { const rim = lx / (inU ? U[3] : W[3]); col = mix(FLESH, GUM, smooth(0.45, 0.75, rim)).map((v) => v * (0.45 + 0.55 * ao) * (1 + fine * 0.3)); gloss = 0.62; wr = 0.2; }
    else if (lf > m0 && !M.beak && (Math.abs(ly - U[2]) < 0.02 || Math.abs(jy - W[1]) < 0.02)) col = mix(col, LIP, 0.6);
    const ns = Math.hypot((ly - M.parts.nostril[1]) * 1.25, lf - M.parts.nostril[2]) / M.parts.nostril[3];
    if (lf > 0.5 && lx > M.parts.nostril[0] * 0.6 && ns < 1.6) col = mix(col, DARK.map((v) => v * 0.3), 0.92 * smooth(1.25, 0.6, ns));
    if (M.beak && lf > M.beak - 0.1) { const t = smooth(M.beak - 0.08, M.beak + 0.04, lf + fine * 0.06); col = mix(col, mix(HORN, DARK, 0.35 + 0.4 * smooth(0.85, 1, lf) + fine * 0.5).map((v) => v * (0.5 + 0.5 * ao)), t); gloss = t * 0.22; wr *= 1 - t * 0.7; }
    if (id === 'triceratopes' && isHead > 0.0 && y > 1.75) { const r = Math.hypot(x / 1.06, (y - 2.2) / 0.75); if (z < 2.75 && r > 0.45) col = mix(col, mix(pal.belly, pal.mark, smooth(0.0, 0.6, Math.sin(ax * 9 + blot * 4) + fine)).map((v) => v * (0.5 + 0.5 * ao)), 0.42 * smooth(0.45, 0.8, r)); }
    if (crest) { wr *= 1 - crest * 0.8; }
    put(p, n, col, gloss, wr, c.weights(x, y, z, 0.013 * u).map(([b, w]) => [index[b], w]));
  });
  const T = I;

  // ---------- Peças duras ----------
  const loft = (rings, seg, col, gloss, bone, wr = 0) => { // rings: [centro, eixoA, eixoB, raioA, raioB]
    if (coarse > 1) { seg = Math.max(4, Math.round(seg / 2)); const last = rings.length - 1; rings = rings.filter((_, i) => i % 2 === 0 || i === last); }
    const base = V.p.length, G = rings.map(([o, a, b, ra, rb]) => Array.from({ length: seg }, (_, j) => { const t = (j / seg) * Math.PI * 2; return add(add(o, a, Math.cos(t) * ra), b, Math.sin(t) * rb); }));
    G.forEach((r, i) => r.forEach((p, j) => {
      const du = sub(r[(j + 1) % seg], r[(j + seg - 1) % seg]), dv = sub(G[Math.min(G.length - 1, i + 1)][j], G[Math.max(0, i - 1)][j]);
      let n = norm(cross(du, dv)); if (n.reduce((s, v, k) => s + v * (p[k] - rings[i][0][k]), 0) < 0) n = n.map((v) => -v);
      put(p, n, typeof col === 'function' ? col(i / (rings.length - 1), j / seg, p) : col, gloss, wr, [[index[bone], 1]]);
    }));
    for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < seg; j++) {
      const a = base + i * seg + j, b = base + i * seg + (j + 1) % seg, A = a + seg, B = b + seg;
      for (const t of [[a, b, A], [b, B, A]]) { const f = cross(sub(V.p[t[1]], V.p[t[0]]), sub(V.p[t[2]], V.p[t[0]])), o = V.n[t[0]].map((v, k) => v + V.n[t[1]][k] + V.n[t[2]][k]); T.push(...(f.reduce((s, v, k) => s + v * o[k], 0) >= 0 ? t : [t[0], t[2], t[1]])); }
    }
  };
  const flip = (p) => [-p[0], p[1], p[2]], ease = (t) => t * t;
  /** Garra: curva para baixo e afina. */
  const claw = (o, s) => {
    const m = (p) => (s < 0 ? flip(p) : p), at = m(o.at), d = norm(m(o.dir)), side = norm(cross([0, 1, 0.001], d)), up = norm(cross(d, side)), R = [], n = o.skin ? 4 : 7;
    for (let i = 0; i < n; i++) { const t = i / (n - 1), a = t * o.down, w = o.r * (1 - t ** 1.5) + o.r * 0.03, p = add(add(at, d, o.len * Math.sin(a + 1e-3) / (o.down || 1e-3)), up, -o.len * (1 - Math.cos(a)) / (o.down || 1e-3)); R.push([p, side, norm(add(up.map((v) => v * Math.cos(a)), d, Math.sin(a))), w * (o.skin ? 0.6 : 0.8), w * (o.skin ? 1.5 : 1.1)]); }
    const c0 = o.skin ? mix(pal.back, pal.mark, 0.5) : null;
    loft(R, o.skin ? 6 : 8, (t) => (o.skin ? c0.map((v) => v * (0.7 + t * 0.7)) : mix(DARK, HORN, 0.12 + 0.3 * t)), o.skin ? 0.12 : 0.6, o.bone.replace('*', s < 0 ? 'R' : 'L'));
  };
  const curve = (pts, t) => { const n = pts.length - 1, x = t * n, i = Math.min(n - 1, Math.floor(x)), f = x - i, a = pts[Math.max(0, i - 1)], b = pts[i], d = pts[i + 1], e = pts[Math.min(n, i + 2)]; return b.map((v, k) => 0.5 * (2 * v + (d[k] - a[k]) * f + (2 * a[k] - 5 * v + 4 * d[k] - e[k]) * f * f + (3 * v - a[k] - 3 * d[k] + e[k]) * f ** 3)); };
  for (const o of M.hard) {
    for (const s of o.pair ? [1, -1] : [1]) {
      if (o.type === 'claw') claw(o, s);
      if (o.type === 'horn') {
        const pts = o.pts.map((p) => (s < 0 ? flip(p) : p)), R = [], n = 18;
        for (let i = 0; i <= n; i++) { const t = i / n, p = curve(pts, t), d = norm(sub(curve(pts, Math.min(1, t + 0.02)), curve(pts, Math.max(0, t - 0.02)))), a = norm(cross(d, [1, 0, 0.02])), b = cross(d, a), w = o.r * Math.max(0.02, (1 - t) ** 0.72) * (1 + 0.035 * Math.sin(t * 58) * (1 - t)); R.push([p, a, b, w, w]); }
        loft(R, 16, (t, j) => (o.skin ? pal.back.map((v) => v * (1.6 + noise(j * 9, t * 6, 2) * 0.6)) : mix(mix(HORN, BONE, (id === 'carnotauro' ? -0.1 : id === 'triceratopes' ? 0 : 0.3) + 0.3 * noise(j * 9, t * 5, 2)), DARK, 0.75 * smooth(0.55, 1, t) + 0.35 * smooth(0.12, 0, t) + 0.12 * noise(j * 22, t * 3, 5))), o.skin ? 0.05 : 0.3, o.bone);
      }
      if (o.type === 'nail') { const a = o.a * s, x = [Math.cos(a), 0, -Math.sin(a)], f = [Math.sin(a), 0, Math.cos(a)], at = s < 0 ? flip(o.at) : o.at, R = [[0, 1.05], [0.35, 1], [0.7, 0.8], [0.93, 0.4], [1, 0.05]].map(([t, w]) => [add(add(at, f, o.r * (t * 0.62 - 0.55)), [0, 1, 0], -o.r * t * 0.2), x, [0, 1, 0], o.r * w, o.r * 0.78 * w]); loft(R, 10, (t) => mix(HORN, DARK, 0.45 - t * 0.2), 0.42, o.bone.replace('*', s < 0 ? 'R' : 'L')); }
    }
    if (o.type === 'tooth') { // cônico, curvado para trás, com raiz manchada e gengiva
      const d = norm(o.dir), b = norm(sub(o.back, d.map((v) => v * o.back.reduce((s, w, k) => s + w * d[k], 0)))), a = cross(d, b), R = [];
      for (const [t, w] of o.peg ? [[-0.3, 1], [0.4, 1], [0.85, 0.85], [1, 0.3]] : [[-0.35, 1.0], [0, 1.08], [0.25, 0.98], [0.5, 0.78], [0.75, 0.5], [0.92, 0.24], [1, 0.03]]) R.push([add(add(o.base, d, o.len * t), b, o.peg ? 0 : o.len * 0.24 * ease(Math.max(0, t))), a, b, o.r * w * 0.74, o.r * w * 1.15]);
      loft(R, 7, (t) => mix(mix(GUM, ROOT, smooth(0.12, 0.26, t)), TOOTH, smooth(0.24, 0.55, t)).map((v) => v * (0.78 + 0.22 * t)), 0.42, o.bone);
    }
    if (o.type === 'tongue') { const R = []; for (let i = 0; i <= 8; i++) { const t = i / 8, p = curve(o.pts.map((q) => q.slice(0, 3)), t), w = curve(o.pts, t)[3] * (i === 8 ? 0.1 : i === 7 ? 0.6 : 1); R.push([p, [1, 0, 0], [0, 1, 0.2], w, w * 0.34]); } loft(R, 12, FLESH.map((v) => v * 0.95), 0.6, 'jaw'); }
    if (o.type === 'plate') {
      const R = []; for (const [t, w] of [[0, 0.62], [0.1, 0.8], [0.22, 0.95], [0.36, 1], [0.5, 0.92], [0.64, 0.74], [0.78, 0.48], [0.9, 0.23], [0.97, 0.08], [1, 0.01]]) R.push([[o.at[0] + o.lean * t * o.h, o.at[1] + o.h * t, o.at[2] - o.h * (0.1 * t + 0.42 * t * t)], [1, 0, 0], [0, 0, 1], 0.05 * (1 - t) * (0.6 + o.h * 0.5) + 0.012, o.h * 0.37 * w]);
      loft(R, 22, (t, j, p) => { const v = fbm(p[2] * 9, p[1] * 4, o.seed), g = Math.abs(noise(p[2] * 14 + o.seed, p[1] * 3.4, 3)); return mix(mix(pal.mark, rgb(0x4a2e1c), smooth(0.1, 0.9, t) * 0.6 + 0.4 * smooth(0.2, 0.8, Math.sin(t * 13 + v * 3) * 0.5 + 0.5)), rgb(0x24160e), smooth(0.75, 1, t) * 0.6).map((k) => k * (0.75 + v * 0.55 + smooth(0.12, 0, g) * -0.25 + t * 0.35)); }, 0.1, o.bone, 0.9);
    }
    if (o.type === 'eye') for (const s of [1, -1]) {
      const sphere = (r, bone, color, gl, sx = 1) => { const at = s < 0 ? flip(o.at) : o.at, R = []; for (let i = 0; i <= 12; i++) { const a = (i / 12) * Math.PI, d = Math.cos(a) * r; R.push([[at[0] + s * d * sx, at[1], at[2]], [0, 1, 0], [0, 0, 1], Math.max(1e-6, Math.sin(a) * r), Math.max(1e-6, Math.sin(a) * r)]); } loft(R, 18, color, gl, bone); };
      const iris = rgb(o.iris), at = s < 0 ? flip(o.at) : o.at;
      sphere(o.r, 'head', (t, j, p) => { const dy = (p[1] - at[1]) / o.r, dz = (p[2] - at[2] - o.r * 0.1) / o.r, r = Math.hypot(dy, dz), pup = o.slit ? Math.hypot(dy * 0.42, dz * 1.7) : r * 1.25; return pup < 0.3 ? DARK.map((v) => v * 0.2) : r < 0.72 ? mix(iris, DARK, smooth(0.45, 0.72, r) * 0.85 + 0.25 * noise(Math.atan2(dy, dz) * 7, r * 3, 1)) : mix(rgb(0x3a2a1e), DARK, 0.5); }, 1);
      sphere(o.r * 1.1, 'lid', pal.mark, 0.05);
    }
  }
  return { M, V, T, names, index };
}

/** Um nível de detalhe em bytes: posição+rugas, normal, cor+brilho, ossos, pesos, índices. */
function pack({ M, V, T }) {
  const k = M.scale, n = V.p.length, big = n > 65535, pick = (f) => [0, 1, 2].map((a) => V.p.reduce((m, p) => f(m, p[a] * k), V.p[0][a] * k)), lo = pick(Math.min), hi = pick(Math.max), ext = hi.map((v, a) => v - lo[a]);
  const pos = new Uint16Array(n * 4), nor = new Int16Array(n * 4), tint = new Uint8Array(n * 4), si = new Uint8Array(n * 4), sw = new Uint8Array(n * 4), idx = big ? new Uint32Array(T) : new Uint16Array(T.length + (T.length % 2));
  if (!big) idx.set(T);
  for (let i = 0; i < n; i++) {
    for (let a = 0; a < 3; a++) { pos[i * 4 + a] = Math.round((V.p[i][a] * k - lo[a]) / ext[a] * 65535); nor[i * 4 + a] = Math.round(clamp(V.n[i][a], -1, 1) * 32767); tint[i * 4 + a] = Math.round(Math.sqrt(clamp(V.c[i][a], 0, 1)) * 255); }
    pos[i * 4 + 3] = Math.round(clamp(V.x[i][1], 0, 1) * 65535); tint[i * 4 + 3] = Math.round(clamp(V.x[i][0], 0, 1) * 255);
    let s = 0; V.b[i].forEach(([b, w], a) => { si[i * 4 + a] = b; sw[i * 4 + a] = Math.round(w * 255); s += sw[i * 4 + a]; }); sw[i * 4] += 255 - s;
  }
  return { head: { n, tri: T.length, big, lo, ext }, data: [pos, nor, tint, si, sw, idx].map((a) => Buffer.from(a.buffer)) };
}

function save(id) {
  const t0 = Date.now(), full = build(id), { M, names, index } = full, k = M.scale, levels = [pack(full), pack(build(id, 2.3))];
  let json = JSON.stringify({ levels: levels.map((l) => l.head), girth: M.girth, hip: M.hip, amp: M.amp, gape: M.gape, bones: names.map((b) => [b.name, b.parent ? index[b.parent] : -1, ...b.at.map((v) => +(v * k).toFixed(5))]) });
  while ((json.length + 4) % 4) json += ' ';
  const len = Buffer.alloc(4); len.writeUInt32LE(json.length);
  const buf = Buffer.concat([len, Buffer.from(json), ...levels.flatMap((l) => l.data)]);
  writeFileSync(new URL(`${id}.bin`, OUT), buf);
  const [a, b] = levels.map((l) => l.head);
  console.log(`${id.padEnd(15)} ${a.tri / 3} triângulos (longe: ${b.tri / 3}), ${(gzipSync(buf).length / 1024) | 0} KB, altura ${(a.lo[1] + a.ext[1]).toFixed(2)}, comprimento ${(a.ext[2] / k).toFixed(2)}${M.quad ? ' m' : ''}, ${((Date.now() - t0) / 1000).toFixed(1)}s`);
}
for (const id of process.argv.slice(2).length ? process.argv.slice(2) : [...Object.keys(BIPEDS), ...Object.keys(QUADS)]) save(id);

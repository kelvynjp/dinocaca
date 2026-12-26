// Forma do terreno: morros, encostas, trilhas e poças de lama. Sem Three.js, para poder ser testado.
import { WORLD_RADIUS, MUD, SLOPE, QUAKE } from './config.js';
import { clamp, lerp } from './rules.js';

const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// [x, z, raio, altura, lado do barranco em radianos (opcional)]: do lado do barranco a subida é bem mais íngreme.
export const HILLS = [
  [-48, -38, 24, 8.5, 0.9], [52, -42, 20, 6.5, 2.4], [8, -64, 18, 7, 1.6], [-62, 22, 20, 6, -0.4], [40, 48, 24, 9, -2.4],
  [-22, 62, 19, 6.5, -1.2], [70, 8, 15, 5, 3.1], [-34, 10, 11, 3], [20, 34, 10, 2.6],
];
// [x, z, raio]
export const PUDDLES = [
  [-20, -26, 5.5], [26, -20, 5], [2, -34, 4.2], [-44, -8, 6], [62, -14, 5], [10, 62, 6], [-44, 48, 5.5], [30, -64, 5], [-24, -72, 5.5], [-78, -8, 5], [64, 30, 4.5], [-12, 36, 5], [44, 12, 5.5],
];

const rolling = (x, z) => Math.sin(x * 0.045) * 1.3 + Math.cos(z * 0.052 + 1) * 1.2 + Math.sin((x + z) * 0.09) * 0.45;

function dry(x, z) {
  let y = rolling(x, z);
  for (const [hx, hz, r, h, cliff] of HILLS) {
    const dx = x - hx, dz = z - hz, d2 = dx * dx + dz * dz;
    if (d2 > r * r * 1.2) continue;
    const a = Math.atan2(dz, dx);
    let reach = r * (1 + 0.07 * Math.sin(a * 3 + hx));
    if (cliff !== undefined) reach *= 1 - 0.42 * Math.max(0, Math.cos(a - cliff)) ** 2;
    y += h * smooth(1, 0.14, Math.sqrt(d2) / reach);
  }
  const edge = Math.max(0, Math.hypot(x, z) - WORLD_RADIUS + 4);
  return y + edge * edge * 0.045; // encostas fecham o mapa
}
const LEVEL = PUDDLES.map(([x, z]) => dry(x, z) - 0.3);

/** Contorno irregular da poça: menor que 1 dentro. */
function reachOf([px, pz, r], x, z) {
  const dx = x - px, dz = z - pz, d = Math.hypot(dx, dz);
  if (d > r * 2) return 9;
  const a = Math.atan2(dz, dx);
  return d / (r * (1 + 0.13 * Math.sin(a * 3 + px) + 0.08 * Math.sin(a * 5 + pz)));
}

/** 0 em terra firme, 1 no meio da lama. */
export function mudAt(x, z) {
  let m = 0;
  for (const p of PUDDLES) m = Math.max(m, smooth(1, 0.72, reachOf(p, x, z)));
  return m;
}

// ---------- Fenda do terremoto ----------
let crack = null;
/** nodes: [{ x, z, w }], linha quebrada com a meia largura em cada ponto; open: 0 fechada, 1 toda aberta; null fecha. */
export function setFissure(nodes, open = 1) { crack = nodes && open > 0 ? { nodes, open, box: [Math.min(...nodes.map((n) => n.x)) - 5, Math.max(...nodes.map((n) => n.x)) + 5, Math.min(...nodes.map((n) => n.z)) - 5, Math.max(...nodes.map((n) => n.z)) + 5] } : null; }

/** Profundidade da fenda neste ponto, em metros. */
export function fissureAt(x, z) {
  if (!crack) return 0;
  const { nodes, open, box } = crack;
  if (x < box[0] || x > box[1] || z < box[2] || z > box[3]) return 0;
  let deep = 0;
  for (let i = 0; i < nodes.length - 1; i++) {
    const a = nodes[i], b = nodes[i + 1], dx = b.x - a.x, dz = b.z - a.z, t = clamp(((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz), 0, 1);
    const w = lerp(a.w, b.w, t) * open, ox = x - a.x - dx * t, oz = z - a.z - dz * t, d2 = ox * ox + oz * oz;
    if (d2 >= w * w) continue;
    const d = Math.sqrt(d2);
    deep = Math.max(deep, QUAKE.depth * open * Math.min(1, w / (QUAKE.width * 0.6 * open)) * smooth(1, 0.25, d / w));
  }
  return deep;
}

export function heightAt(x, z) {
  let y = dry(x, z) - fissureAt(x, z);
  PUDDLES.forEach((p, i) => { const k = smooth(1.6, 0.85, reachOf(p, x, z)); if (k) y = lerp(y, LEVEL[i], k); }); // a lama fica nivelada
  return y;
}

/** Inclinação do chão em cada eixo (metros por metro). */
export function slopeAt(x, z, e = 0.6) {
  return [(heightAt(x + e, z) - heightAt(x - e, z)) / (2 * e), (heightAt(x, z + e) - heightAt(x, z - e)) / (2 * e)];
}

/** 0 na grama, 1 no meio da trilha de terra. */
export const dirtAt = (x, z) => 1 - clamp((Math.abs(Math.sin(x * 0.035 + Math.cos(z * 0.03) * 1.6)) - 0.05) / 0.13, 0, 1);

/** Fração da velocidade que sobra ao andar na direção (dx, dz): lama e subida seguram, descida ajuda. */
export function paceAt(x, z, dx, dz) {
  const len = Math.hypot(dx, dz) || 1, [sx, sz] = slopeAt(x, z), climb = (sx * dx + sz * dz) / len;
  return lerp(1, MUD.slow, mudAt(x, z)) * clamp(1 - climb * (climb > 0 ? SLOPE.up : SLOPE.down), SLOPE.min, 1.15);
}

/** Um morro esconde um ponto do outro? ha e hb: altura dos olhos em cada ponta. */
export function hillBetween(a, b, ha, hb) {
  const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 2.5), ya = heightAt(a.x, a.z) + ha, yb = heightAt(b.x, b.z) + hb;
  for (let i = 1; i < n; i++) { const t = i / n; if (heightAt(lerp(a.x, b.x, t), lerp(a.z, b.z, t)) > lerp(ya, yb, t)) return true; }
  return false;
}

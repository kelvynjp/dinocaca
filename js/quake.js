// Terremoto: evento raro, sorteado em poucas partidas. Treme tudo por alguns segundos e abre uma fenda, que fica até o fim da partida.
import * as THREE from '../vendor/three.module.js';
import { QUAKE, WORLD_RADIUS } from './config.js';
import { clamp, lerp } from './rules.js';
import { heightAt, setFissure, fissureAt } from './terrain.js';
import { sfx } from './audio.js';
import * as T from './textures.js';

const rand = (a, b) => a + Math.random() * (b - a);
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const force = typeof location !== 'undefined' && new URLSearchParams(location.search).has('quake'); // só para testes
// Corte da fenda, de um lado ao outro: [fração da meia largura, metros além da borda]
const CUT = [[-1, -1.0], [-1, -0.4], [-1, 0], [-0.9, 0], [-0.76, 0], [-0.62, 0], [-0.48, 0], [-0.3, 0], [0, 0], [0.3, 0], [0.48, 0], [0.62, 0], [0.76, 0], [0.9, 0], [1, 0], [1, 0.4], [1, 1.0]];
const STEP = 0.6, DUST = 110;
// Fases em fração da duração: o tremor cresce, a fenda se abre, as plantas caem e tudo se acalma antes do fim.
const S = QUAKE.seconds, GROW = 0.1 * S, CALM = 0.75 * S, OPEN = [0.08 * S, 0.75 * S], TOPPLE = [0.15 * S, 0.6 * S];

/** Linha quebrada que passa perto de `at`, na direção `yaw`. Nós: { x, z, w } com a meia largura de cada um. */
export function crackPath(at, yaw, rnd = Math.random) {
  const n = QUAKE.nodes, nodes = [], dx = Math.sin(yaw), dz = Math.cos(yaw);
  for (let i = 0; i < n; i++) {
    const s = (i / (n - 1) - 0.5) * QUAKE.length, off = (i % 2 ? 1 : -1) * (0.7 + rnd() * 1.6), end = Math.sin((i / (n - 1)) * Math.PI);
    nodes.push({ x: at.x + dx * s + dz * off, z: at.z + dz * s - dx * off, w: QUAKE.width * Math.sqrt(end) * (0.85 + rnd() * 0.3) * (end < 0.01 ? 0 : 1) });
  }
  return nodes;
}

export class Quake {
  constructor(scene, world, effects) {
    Object.assign(this, { scene, world, effects });
    this.at = force ? 4 : Math.random() < QUAKE.chance ? rand(...QUAKE.start) : Infinity;
    this.t = -1; // segundos desde o início; -1 ainda não começou
    this.power = 0; // força do tremor agora, de 0 a 1
    this.open = 0;
    this.clock = 0;
    this.nextSnap = 0;
    // Tudo já nasce na cena, escondido, para os shaders ficarem prontos na tela de carregamento
    if (this.at < Infinity) { world.prepareCrack(); this.#prepare(); }
  }

  get active() { return this.t >= 0 && this.t < QUAKE.seconds; }

  /** Devolve 'inicio' ou 'fim' quando muda de fase. */
  update(dt, time, player, camYaw, light) {
    this.clock += dt;
    if (this.t < 0) {
      if (time < this.at) return null;
      this.#begin(player, camYaw);
      return 'inicio';
    }
    if (this.dusty) this.#dust(dt, light);
    if (this.t >= QUAKE.seconds) return null;
    this.t += dt;
    const pulse = 0.72 + 0.28 * Math.sin(this.clock * 1.7) * Math.sin(this.clock * 0.63 + 1);
    this.power = smooth(0, GROW, this.t) * smooth(S, CALM, this.t) * pulse;
    this.open = smooth(...OPEN, this.t);
    setFissure(this.nodes, this.open);
    this.stale = true;
    this.#fall(dt);
    this.#debris(dt, player);
    if (this.t < QUAKE.seconds) return null;
    this.power = 0;
    return 'fim';
  }

  #begin(player, camYaw) {
    this.t = 0;
    // Abre alguns metros à frente do jogador, atravessada, para ele ver acontecer
    const at = { x: player.pos.x + Math.sin(camYaw) * 9, z: player.pos.z + Math.cos(camYaw) * 9 }, r = Math.hypot(at.x, at.z), max = WORLD_RADIUS - QUAKE.length / 2 - 3;
    if (r > max) { at.x *= max / r; at.z *= max / r; }
    this.nodes = crackPath(at, camYaw + Math.PI / 2 + rand(-0.5, 0.5));
    this.#build();
    this.falling = [];
    setFissure(this.nodes, 1); // só para medir quem está no caminho
    for (const p of this.world.plants) if (fissureAt(p.x, p.z) > 0.15) this.falling.push({ p, from: this.t + rand(...TOPPLE), k: 0, side: Math.random() < 0.5 ? 1 : -1 });
    setFissure(this.nodes, 0);
  }

  /** Uma vez por quadro, mesmo que o jogo dê vários passos de simulação. */
  draw() { if (this.stale) { this.stale = false; this.#shape(); } }

  #prepare() {
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({ map: T.dirtTex(), normalMap: T.rockNormal(), normalScale: new THREE.Vector2(1.3, 1.3), vertexColors: true, roughness: 1, side: THREE.DoubleSide }));
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    this.mesh.visible = false;
    this.scene.add(this.mesh);
    // Poeira que sobe da fenda
    this.dust = Array.from({ length: DUST }, () => ({ life: 0, max: 1, v: new THREE.Vector3() }));
    const d = new THREE.BufferGeometry();
    d.setAttribute('position', new THREE.BufferAttribute(new Float32Array(DUST * 3), 3));
    d.setAttribute('aLook', new THREE.BufferAttribute(new Float32Array(DUST * 2), 2)); // tamanho e opacidade
    this.cloud = new THREE.Points(d, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { uLight: { value: 1 }, uTall: { value: 800 } },
      vertexShader: 'attribute vec2 aLook; uniform float uTall; varying float vA; void main() { vA = aLook.y; vec4 p = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * p; gl_PointSize = min(uTall * 0.6, aLook.x * uTall / max(0.5, -p.z)); vA *= smoothstep(0.6, 3.0, -p.z); }',
      fragmentShader: 'uniform float uLight; varying float vA; void main() { float r = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(vec3(0.42, 0.34, 0.25) * uLight, vA * pow(max(0.0, 1.0 - r), 1.4)); }',
    }));
    this.cloud.frustumCulled = false;
    this.cloud.visible = false;
    this.scene.add(this.cloud);
  }

  // ---------- Paredes da fenda ----------
  #build() {
    this.rows = [];
    const N = this.nodes, dir = (i) => { const a = N[Math.max(0, i - 1)], b = N[Math.min(N.length - 1, i + 1)], l = Math.hypot(b.x - a.x, b.z - a.z); return [(b.x - a.x) / l, (b.z - a.z) / l]; };
    let run = 0;
    for (let i = 0; i < N.length - 1; i++) {
      const a = N[i], b = N[i + 1], len = Math.hypot(b.x - a.x, b.z - a.z), n = Math.ceil(len / STEP), da = dir(i), db = dir(i + 1);
      for (let k = 0; k < n + (i === N.length - 2 ? 1 : 0); k++) {
        const t = k / n, x = lerp(a.x, b.x, t), z = lerp(a.z, b.z, t), ux = lerp(da[0], db[0], t), uz = lerp(da[1], db[1], t), l = Math.hypot(ux, uz), w = lerp(a.w, b.w, t);
        this.rows.push({ x, z, nx: uz / l, nz: -ux / l, w, run: run + len * t, cut: CUT.map(([f, out]) => ({ f, out, rough: Math.abs(f) < 1 ? rand(-0.16, 0.16) : rand(-0.12, 0.12) })) });
      }
      run += len;
    }
    const W = CUT.length, uv = [], col = [], idx = [];
    for (const r of this.rows) {
      r.y0 = heightAt(r.x, r.z);
      for (const c of r.cut) {
        const o = c.f * r.w + c.out;
        c.y1 = heightAt(r.x + r.nx * o, r.z + r.nz * o);
        // Comprimento medido pela parede, para a textura não esticar
        const wall = QUAKE.depth * Math.min(1, r.w / (QUAKE.width * 0.6)) * (1 - smooth(1, 0.25, Math.abs(c.f)));
        uv.push(r.run / 2.6, (o + Math.sign(c.f) * wall) / 2.6 + 0.5);
        const deep = 1 - Math.abs(c.f), v = lerp(0.95, 0.2, smooth(0.05, 0.75, deep)) * (1 + c.rough);
        col.push(v, v * 0.9, v * 0.8);
      }
    }
    for (let i = 0; i < this.rows.length - 1; i++) for (let j = 0; j < W - 1; j++) { const a = i * W + j, b = a + W; idx.push(a, a + 1, b, a + 1, b + 1, b); }
    const g = this.mesh.geometry, spot = () => new THREE.BufferAttribute(new Float32Array(this.rows.length * W * 3), 3).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', spot());
    g.setAttribute('normal', spot());
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
  }

  #shape() {
    const p = this.mesh.geometry.attributes.position, open = this.open, on = smooth(0, 0.06, open);
    let i = 0;
    for (const r of this.rows) { const deep = QUAKE.depth * open * Math.min(1, r.w / (QUAKE.width * 0.6)); for (const c of r.cut) { // mesma conta de fissureAt
      const o = (c.f * r.w + c.out * Math.min(1, r.w)) * open, x = r.x + r.nx * o, z = r.z + r.nz * o, inside = Math.abs(c.f) < 1;
      const y = lerp(r.y0, c.y1, open) + (inside ? -deep * smooth(1, 0.25, Math.abs(c.f)) + c.rough * 1.4 * open : Math.abs(c.out) >= 1 ? -0.14 : (0.1 + c.rough * 0.7) * on);
      const a = p.array; a[i++] = x; a[i++] = y; a[i++] = z;
    } }
    // Normais pela grade: vizinhos de cada lado, sem criar objetos
    const a = p.array, nor = this.mesh.geometry.attributes.normal, n = nor.array, W = CUT.length, R = this.rows.length;
    for (let r = 0, k = 0; r < R; r++) for (let j = 0; j < W; j++, k += 3) {
      const u0 = (Math.max(0, r - 1) * W + j) * 3, u1 = (Math.min(R - 1, r + 1) * W + j) * 3, v0 = (r * W + Math.max(0, j - 1)) * 3, v1 = (r * W + Math.min(W - 1, j + 1)) * 3;
      const ux = a[u1] - a[u0], uy = a[u1 + 1] - a[u0 + 1], uz = a[u1 + 2] - a[u0 + 2], vx = a[v1] - a[v0], vy = a[v1 + 1] - a[v0 + 1], vz = a[v1 + 2] - a[v0 + 2];
      const x = vy * uz - vz * uy, y = vz * ux - vx * uz, z = vx * uy - vy * ux, l = Math.hypot(x, y, z) || 1;
      n[k] = x / l; n[k + 1] = y / l; n[k + 2] = z / l;
    }
    p.needsUpdate = nor.needsUpdate = true;
    this.mesh.visible = open > 0.002;
    this.world.setCrack(this.nodes, open);
  }

  /** Palmeiras no caminho tombam para dentro; o resto é engolido. */
  #fall(dt) {
    const m = new THREE.Matrix4(), pos = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3(), turn = new THREE.Quaternion(), a = this.nodes[0], b = this.nodes.at(-1), axis = new THREE.Vector3(b.z - a.z, 0, a.x - b.x).normalize();
    for (const f of this.falling) {
      if (f.k >= 1 || this.t < f.from) continue;
      const { p } = f;
      if (!f.home) { f.home = new THREE.Matrix4(); p.meshes[0].getMatrixAt(p.i, f.home); this.world.uproot(p); sfx.crack(0.5); }
      f.k = Math.min(1, f.k + dt / (p.tall ? 2.4 : 1.6));
      f.home.decompose(pos, q, s);
      const e = f.k * f.k;
      pos.y -= (fissureAt(p.x, p.z) + (p.tall ? 0 : 1)) * e;
      q.premultiply(turn.setFromAxisAngle(axis, f.side * 1.5 * e));
      if (!p.tall) s.multiplyScalar(Math.max(0.001, 1 - e));
      m.compose(pos, q, s);
      for (const mesh of p.meshes) { mesh.setMatrixAt(p.i, m); mesh.instanceMatrix.needsUpdate = true; }
    }
  }

  // ---------- Pedaços, poeira e estalos ----------
  #edge() {
    const r = this.rows[Math.floor(Math.random() * this.rows.length)], side = Math.random() < 0.5 ? -1 : 1, o = r.w * this.open * side;
    return new THREE.Vector3(r.x + r.nx * o, lerp(r.y0, r.y0 - 0.2, Math.random()) + 0.15, r.z + r.nz * o);
  }

  #debris(dt, player) {
    if (this.open > 0.01 && this.open < 0.995) for (let n = this.power * dt * 45; n > 0; n--) if (Math.random() < n) {
      this.effects.emit(this.#edge(), Math.random() < 0.5 ? 0x4a3622 : 0x6b5a44, { speed: 3, up: 4.5, size: rand(0.6, 2.4), life: 1, g: 13 });
      this.#puff(this.#edge(), 1);
    }
    // Poeira sacudida do chão em volta do jogador
    if (Math.random() < this.power * dt * 9) { const x = player.pos.x + rand(-14, 14), z = player.pos.z + rand(-14, 14); this.#puff(new THREE.Vector3(x, heightAt(x, z) + 0.2, z), 0.5); }
    if ((this.nextSnap -= dt) <= 0 && this.t > OPEN[0]) { this.nextSnap = rand(0.3, 1.4); sfx.crack(this.power * rand(0.5, 1)); this.jolt = Math.max(this.jolt ?? 0, this.power * rand(0.4, 1)); }
    this.jolt = Math.max(0, (this.jolt ?? 0) - dt * 2.2);
  }

  #puff(at, amount) {
    const i = this.nextPuff = ((this.nextPuff ?? 0) + 1) % DUST, d = this.dust[i];
    d.life = d.max = rand(1.8, 3.6); d.a = 0.34 * amount; d.size = rand(1.6, 3.2);
    this.dusty = this.cloud.visible = true;
    d.v.set(rand(-0.7, 0.7), rand(0.7, 2.2), rand(-0.7, 0.7));
    this.cloud.geometry.attributes.position.setXYZ(i, at.x, at.y, at.z);
  }

  #dust(dt, light) {
    const p = this.cloud.geometry.attributes.position, look = this.cloud.geometry.attributes.aLook;
    this.dust.forEach((d, i) => {
      d.life = Math.max(0, d.life - dt);
      const age = 1 - d.life / d.max;
      d.v.multiplyScalar(Math.exp(-dt * 0.7));
      p.setXYZ(i, p.getX(i) + d.v.x * dt, p.getY(i) + d.v.y * dt, p.getZ(i) + d.v.z * dt);
      look.setXY(i, (d.size ?? 1) * (0.6 + age * 1.8), d.life ? d.a * Math.min(1, age * 6) * (1 - age) : 0);
    });
    p.needsUpdate = look.needsUpdate = true;
    this.dusty = this.cloud.visible = this.dust.some((d) => d.life > 0);
    this.cloud.material.uniforms.uLight.value = light;
    this.cloud.material.uniforms.uTall.value = this.world.uniforms.uHalf.value.y * 1.7;
  }

  /** Balanço da câmera: [lado, altura, giro]. Ondas lentas, vibração rápida e trancos. */
  sway() {
    const c = this.clock, p = this.power, j = p * 0.35 + (this.jolt ?? 0) * 0.65, r = () => Math.random() - 0.5;
    return [
      p * (Math.sin(c * 7.3) * 0.1 + Math.sin(c * 12.7 + 1) * 0.06) + r() * j * 0.14,
      p * (Math.sin(c * 9.1 + 2) * 0.08 + Math.sin(c * 15.3) * 0.05) + r() * j * 0.18,
      p * Math.sin(c * 3.1) * 0.016 + r() * j * 0.012,
    ];
  }

  /** O chão se mexe sob os pés: empurra e desequilibra quem está nele. */
  rattle(a, dt) {
    if (!this.power || a.dead) return;
    const c = this.clock, k = this.power, w = a.pos.x * 0.35 + a.pos.z * 0.25; // a onda passa pelo terreno
    a.pos.x += Math.sin(c * 5.1 + w) * k * 1.1 * dt;
    a.pos.z += Math.cos(c * 4.3 + w) * k * 1.1 * dt;
    a.model.root.rotation.z += Math.sin(c * 8.7 + w) * k * 0.05;
    a.model.root.rotation.x += Math.sin(c * 7.1 + w * 1.3) * k * 0.035;
  }

  dispose() {
    setFissure(null);
    for (const o of [this.mesh, this.cloud]) if (o) { o.removeFromParent(); o.geometry.dispose(); o.material.dispose(); }
  }
}

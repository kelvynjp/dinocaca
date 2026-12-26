// Floresta: terreno, grama, palmeiras, arbustos, pedras e colisão.
import * as THREE from '../vendor/three.module.js';
import { WORLD_RADIUS, QUAKE } from './config.js';
import { clamp, lerp } from './rules.js';
import * as T from './textures.js';
import { heightAt, fissureAt, setFissure, mudAt, dirtAt, slopeAt, hillBetween } from './terrain.js';

export { heightAt };

const FIELD = (WORLD_RADIUS + 45) * 2; // lado do terreno, em metros
let field = null;
/** Terreno em textura, para a placa de vídeo: R altura, G trilha, B lama, A rocha exposta nas encostas. */
function fieldTex() {
  if (field) return field;
  const S = 512, H = new Float32Array(S * S), d = new Uint16Array(S * S * 4), at = (i) => ((i + 0.5) / S - 0.5) * FIELD, half = THREE.DataUtils.toHalfFloat, step = FIELD / S;
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) H[j * S + i] = heightAt(at(i), at(j));
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
    const h = (a, b) => H[clamp(b, 0, S - 1) * S + clamp(a, 0, S - 1)], x = at(i), z = at(j), k = (j * S + i) * 4;
    const slope = Math.hypot(h(i + 1, j) - h(i - 1, j), h(i, j + 1) - h(i, j - 1)) / (2 * step);
    d[k] = half(H[j * S + i]); d[k + 1] = half(dirtAt(x, z)); d[k + 2] = half(mudAt(x, z)); d[k + 3] = half(clamp((slope - 0.55) / 0.3, 0, 1));
  }
  field = new THREE.DataTexture(d, S, S, THREE.RGBAFormat, THREE.HalfFloatType);
  field.minFilter = field.magFilter = THREE.LinearFilter;
  field.needsUpdate = true;
  return field;
}
const FIELD_GLSL = `uniform sampler2D uField; vec4 fieldAt(vec2 p) { return texture2D(uField, p / ${FIELD.toFixed(1)} + 0.5); }
  #ifdef CRACK
  uniform vec3 uCrack[${QUAKE.nodes}]; uniform float uOpen;
  float crackGap(vec2 p) { // distância até a borda da fenda; negativa dentro
    float m = 1e3;
    if (uOpen > 0.0) for (int i = 0; i < ${QUAKE.nodes - 1}; i++) {
      vec2 a = uCrack[i].xy, d = uCrack[i + 1].xy - a; float t = clamp(dot(p - a, d) / dot(d, d), 0.0, 1.0);
      m = min(m, distance(p, a + d * t) - mix(uCrack[i].z, uCrack[i + 1].z, t) * uOpen);
    }
    return m;
  }
  #endif`;

const rand = (a, b) => a + Math.random() * (b - a);

/** Junta geometrias com posição, normal e uv (e índice). */
export function merge(list) {
  const pos = [], nor = [], uv = [], idx = [];
  for (const g of list) {
    const base = pos.length / 3;
    pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array); uv.push(...g.attributes.uv.array);
    const n = g.index ? g.index.count : g.attributes.position.count;
    for (let i = 0; i < n; i++) idx.push(base + (g.index ? g.index.getX(i) : i));
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  out.setIndex(idx);
  return out;
}

const PALM_TOP = [1.25, 7.9];
function trunkGeometry(rows = 14, sides = 9) {
  const curve = new THREE.CatmullRomCurve3([[0, -0.3], [0.12, 2], [0.5, 5], PALM_TOP].map(([x, y]) => new THREE.Vector3(x, y, 0)));
  const g = new THREE.TubeGeometry(curve, rows, 1, sides), p = g.attributes.position, uv = g.attributes.uv, c = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    const t = uv.getX(i), r = 0.17 + 0.16 * Math.pow(1 - t, 3) + 0.05 * Math.pow(t, 8);
    curve.getPointAt(Math.min(1, t), c);
    p.setXYZ(i, c.x + (p.getX(i) - c.x) * r, c.y + (p.getY(i) - c.y) * r, c.z + (p.getZ(i) - c.z) * r);
    uv.setXY(i, uv.getY(i) * 2, t * 5);
  }
  return g;
}

/** Folha curva em "V"; as normais apontam para cima e para fora para a luz ficar macia. */
function frond(len, width, lift, droop, yaw, x = 0, y = 0, rows = 6) {
  const g = new THREE.PlaneGeometry(1, 1, 2, rows), p = g.attributes.position, n = g.attributes.normal;
  for (let i = 0; i < p.count; i++) {
    const d = p.getY(i) + 0.5, side = p.getX(i) * 2;
    p.setXYZ(i, side * width * 0.5, lift * d - droop * d * d - Math.abs(side) * width * 0.16, d * len * (1 - 0.12 * droop * d / len));
    n.setXYZ(i, side * 0.35, 0.85, 0.3 + d * 0.3);
  }
  g.rotateY(yaw).translate(x, y, 0);
  return g;
}

/** Copa em duas versões com as mesmas folhas: a de perto e a de longe, com metade dos triângulos. */
function crownGeometries() {
  const list = [];
  for (let i = 0; i < 17; i++) {
    const low = i % 3; // três camadas: jovens em pé, maduras abertas, velhas caídas
    list.push([rand(3.4, 4.3), 1.5, [2.6, 1.5, 0.3][low], [2.6, 3, 3.3][low], (i / 17) * 6.283 * 2.02 + rand(-0.2, 0.2), PALM_TOP[0], PALM_TOP[1] - 0.05]);
  }
  return [6, 3].map((rows) => merge(list.map((f) => frond(...f, rows))));
}

function bushGeometry() {
  const list = [];
  for (let i = 0; i < 44; i++) {
    const a = i * 2.4, up = (i + 0.5) / 44, ring = Math.sqrt(1 - up * up), r = rand(0.62, 0.95), s = rand(1, 1.5);
    const dir = new THREE.Vector3(Math.cos(a) * ring, up, Math.sin(a) * ring);
    const g = new THREE.PlaneGeometry(s, s);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir.clone().add(new THREE.Vector3(rand(-0.5, 0.5), rand(-0.3, 0.5), rand(-0.5, 0.5))).normalize()));
    g.translate(dir.x * 1.35 * r, 0.2 + dir.y * 1.25 * r, dir.z * 1.35 * r);
    const n = g.attributes.normal;
    for (let k = 0; k < 4; k++) n.setXYZ(k, dir.x, dir.y * 0.9 + 0.35, dir.z);
    list.push(g);
  }
  return merge(list);
}

function fernGeometry() {
  return merge(Array.from({ length: 9 }, (_, i) => frond(rand(0.8, 1.15), 0.42, rand(0.9, 1.25), rand(0.8, 1.2), (i / 9) * 6.283 + rand(-0.2, 0.2))));
}

function rockGeometry() {
  const g = new THREE.SphereGeometry(1, 22, 15), p = g.attributes.position, v = new THREE.Vector3(), seed = rand(0, 50);
  const cuts = Array.from({ length: 9 }, () => [new THREE.Vector3().randomDirection(), rand(0.62, 0.9)]);
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    for (const [n, d] of cuts) { const k = v.dot(n) - d; if (k > 0) v.addScaledVector(n, -k * 0.9); } // faces de quebra
    v.multiplyScalar(1 + 0.05 * Math.sin(v.x * 7 + seed) * Math.sin(v.z * 6 + v.y * 5));
    p.setXYZ(i, v.x * 1.2, v.y * 0.85, v.z);
  }
  g.computeVertexNormals();
  return g;
}

export class World {
  /** clearing: raio livre de árvores no centro. */
  constructor(scene, clearing = 9) {
    this.clearing = clearing;
    this.group = new THREE.Group();
    setFissure(null); // terreno inteiro de novo
    this.solids = []; // {x, z, r}
    this.sectors = []; // grupos de palmeiras que trocam de versão com a distância
    this.plants = []; // tudo o que a fenda pode engolir
    this.bushes = [];
    this.uniforms = { uTime: { value: 0 }, uWind: { value: 0.3 }, uNear: { value: 0 }, uCenter: { value: new THREE.Vector2() }, uTall: { value: 1 }, uHalf: { value: new THREE.Vector2(1, 1) }, uOpen: { value: 0 }, uCrack: { value: Array.from({ length: QUAKE.nodes }, () => new THREE.Vector3()) } };
    this.#terrain();
    this.#plants();
    this.#grass();
    scene.add(this.group);
  }

  #terrain() {
    const N = 220, geo = new THREE.PlaneGeometry(2, 2, N, N).rotateX(-Math.PI / 2), near = (WORLD_RADIUS + 5) / 0.9;
    // Malha fina onde se joga e larga na mata do limite
    const spread = (v) => (Math.abs(v) < 0.9 ? v * near : Math.sign(v) * lerp(near * 0.9, FIELD / 2, (Math.abs(v) - 0.9) / 0.1));
    const p = geo.attributes.position, tint = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const x = spread(p.getX(i)), z = spread(p.getZ(i));
      p.setXYZ(i, x, heightAt(x, z), z);
      const n = Math.sin(x * 0.13 + Math.sin(z * 0.11) * 2) * 0.5 + 0.5, m = Math.sin(x * 0.041 - z * 0.057) * 0.5 + 0.5;
      tint.set([0.82 + n * 0.3 + m * 0.12, 0.84 + n * 0.24, 0.8 + n * 0.14], i * 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(tint, 3));
    geo.computeVertexNormals();
    const uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i) / 5, p.getZ(i) / 5);
    const m = this.ground = new THREE.MeshStandardMaterial({ map: T.grassTex(), normalMap: T.groundNormal(), normalScale: new THREE.Vector2(0.8, 0.8), vertexColors: true, roughness: 1 });
    m.onBeforeCompile = (s) => {
      s.uniforms.uDirt = { value: T.dirtTex() };
      s.uniforms.uRock = { value: T.rockTex() }; s.uniforms.uField = { value: fieldTex() }; Object.assign(s.uniforms, { uTime: this.uniforms.uTime, uOpen: this.uniforms.uOpen, uCrack: this.uniforms.uCrack });
      // Duas escalas da mesma textura escondem a repetição.
      s.fragmentShader = `uniform sampler2D uDirt, uRock; uniform float uTime;\n${FIELD_GLSL}\n` + s.fragmentShader.replace('#include <map_fragment>', `
        vec3 g1 = texture2D(map, vMapUv).rgb, g2 = texture2D(map, vMapUv.yx * 0.23 + 0.37).rgb;
        vec3 d1 = texture2D(uDirt, vMapUv * 0.8).rgb;
        vec2 spot = vMapUv * 5.0; vec4 land = fieldAt(spot);
        float edge = smoothstep(0.3, 0.7, land.g + (g1.g - 0.12) * 1.6);
        vec3 ground = mix(mix(g1, g2, 0.45) * 1.25, d1, edge);
        // Encosta: rocha e terra aparecem onde a grama não segura
        vec3 r1 = texture2D(uRock, vMapUv * 0.9).rgb * vec3(0.95, 0.82, 0.68);
        ground = mix(ground, mix(r1, d1, 0.35), smoothstep(0.25, 0.75, land.a + (0.3 - g2.g) * 0.8));
        #ifdef CRACK
        float gap = crackGap(spot);
        if (gap < -0.12) discard; // aqui quem aparece são as paredes da fenda
        ground = mix(ground, d1 * 0.8, smoothstep(1.7, 0.4, gap + g2.g * 2.0)); // terra revirada na borda
        #endif
        // Lama: borda de terra úmida e, no meio, barro líquido
        float wetRim = smoothstep(0.02, 0.4, land.b + (d1.g - 0.12) * 0.5), mud = smoothstep(0.42, 0.72, land.b + (d1.g - 0.12) * 0.6);
        ground = mix(ground, d1 * vec3(0.42, 0.36, 0.3), wetRim);
        ground = mix(ground, vec3(0.085, 0.052, 0.027) * (0.45 + texture2D(uDirt, vMapUv * 0.35).g * 3.4), mud);
        diffuseColor.rgb *= ground;`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(mix(roughnessFactor, 0.75, wetRim), 0.42, mud);')
        .replace('#include <normal_fragment_maps>', `vec3 smoothN = normal;
        #include <normal_fragment_maps>
        vec2 lap = vec2(sin(spot.x * 1.9 + uTime * 0.5 + sin(spot.y * 1.3)), cos(spot.y * 2.1 - uTime * 0.4 + sin(spot.x * 1.1))) * 0.035;
        normal = normalize(mix(normal, normalize(smoothN + (viewMatrix * vec4(lap.x, 0.0, lap.y, 0.0)).xyz), mud * 0.9));`)
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        // O barro reflete a claridade do céu quando visto de lado
        reflectedLight.indirectSpecular += irradiance * mud * 0.045 * pow(1.0 - saturate(dot(geometryNormal, geometryViewDir)), 3.0);`);
    };
    const mesh = new THREE.Mesh(geo, m);
    mesh.receiveShadow = true;
    this.group.add(mesh);
  }

  /** Material de planta: vento, recorte e transparência quando fica entre a câmera e o jogador. */
  #plantMaterial(params, bend) {
    const m = new THREE.MeshLambertMaterial(params);
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.uniforms);
      s.vertexShader = 'uniform float uTime, uWind;\n' + s.vertexShader.replace('#include <begin_vertex>', `
        #include <begin_vertex>
        float h = max(position.y, 0.0), ph = instanceMatrix[3].x * 0.3 + instanceMatrix[3].z * 0.2;
        float flutter = sin(uTime * 4.0 + ph * 3.0 + position.x * 2.0 + position.z * 2.0) * ${params.map === T.barkTex() ? '0.0' : '0.035'};
        transformed.x += (sin(uTime * 1.5 + ph) + 0.4) * uWind * h * h * ${bend.toFixed(4)} + flutter * uWind;
        transformed.z += cos(uTime * 1.2 + ph) * uWind * h * h * ${(bend * 0.6).toFixed(4)};
        transformed.y += flutter * uWind;`);
      s.fragmentShader = 'uniform float uNear; uniform vec2 uHalf;\n' + s.fragmentShader
        .replace('void main() {', `void main() {
          vec2 q = (gl_FragCoord.xy - uHalf) / uHalf.y;
          float veil = (1.0 - smoothstep(0.35, 0.75, length(q))) * step(vViewPosition.z, uNear);
          if (veil * 0.92 > fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))))) discard;`)
        .replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0'));
    };
    m.customProgramCacheKey = () => `planta${bend}${params.map === T.barkTex()}`;
    return m;
  }

  #scatter(parts, count, { min, max, gap, r0 = 0, r1 = WORLD_RADIUS, solid = 0, clear = this.clearing, shadow = true, sink = 0.08, tilt = 0, sector = 64 }) {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), s = new THREE.Vector3(), c = new THREE.Color();
    const placed = [];
    let tries = 0;
    while (placed.length < count && tries++ < count * 25) {
      const a = Math.random() * Math.PI * 2, r = Math.sqrt(rand(r0 * r0, r1 * r1));
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (r < clear) continue;
      if (gap && placed.some((o) => Math.hypot(o.x - x, o.z - z) < gap)) continue;
      if (gap && this.solids.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + 1.4)) continue;
      const steep = Math.hypot(...slopeAt(x, z));
      if (mudAt(x, z) > 0.01 || (steep > 0.7 && r < WORLD_RADIUS)) continue; // nada cresce na lama nem no barranco
      const k = rand(min, max);
      m.compose(v.set(x, heightAt(x, z) - (sink + Math.min(steep, 0.7) * 0.4) * k, z), q.setFromEuler(e.set(rand(-tilt, tilt), Math.random() * 6.283, rand(-tilt, tilt))), s.set(k, k * rand(0.9, 1.1), k));
      c.setHSL(0.17 + Math.random() * 0.1, 0.22, rand(0.72, 0.95));
      placed.push({ x, z, r: solid * k, k, tall: parts.length > 1, y: v.y, m: m.clone(), c: c.clone() });
    }
    // Um grupo por setor do mapa: o que está fora da tela (ou longe da sombra) nem é enviado à placa de vídeo.
    const cells = new Map();
    for (const o of placed) { const key = `${Math.floor(o.x / sector)},${Math.floor(o.z / sector)}`; if (!cells.has(key)) cells.set(key, []); cells.get(key).push(o); }
    const tall = Math.max(...parts.map(([geo]) => { geo.computeBoundingSphere(); return geo.boundingSphere.center.length() + geo.boundingSphere.radius; }));
    for (const list of cells.values()) {
      const sphere = new THREE.Sphere().setFromPoints(list.map((o) => new THREE.Vector3(o.x, o.y, o.z)));
      sphere.radius += tall * max + 2; // folga para o vento e para quem tomba
      const build = (geo, mat, twin) => {
        const mesh = new THREE.InstancedMesh(geo, mat, list.length);
        if (twin) { mesh.instanceMatrix = twin.instanceMatrix; mesh.instanceColor = twin.instanceColor; } else list.forEach((o, i) => { mesh.setMatrixAt(i, o.m); mesh.setColorAt(i, o.c); });
        mesh.boundingSphere = sphere;
        mesh.castShadow = shadow && !twin;
        mesh.receiveShadow = true;
        this.group.add(mesh);
        return mesh;
      };
      const meshes = parts.map(([geo, mat]) => build(geo, mat)), far = parts.map(([, mat, low], i) => low && build(low, mat, meshes[i])).filter(Boolean);
      if (far.length) this.sectors.push({ sphere, near: meshes, far });
      list.forEach((o, i) => { o.meshes = meshes; o.i = i; delete o.m; delete o.c; });
    }
    if (solid) this.solids.push(...placed);
    this.plants.push(...placed);
    return placed;
  }

  #plants() {
    const leaf = { side: THREE.DoubleSide, alphaTest: 0.42 };
    const bark = this.#plantMaterial({ map: T.barkTex() }, 0.0032);
    const crown = this.#plantMaterial({ ...leaf, map: T.frondTex() }, 0.0032);
    const trunk = trunkGeometry(), trunkLow = trunkGeometry(7, 6), [top, topLow] = crownGeometries();
    this.#scatter([[trunk, bark, trunkLow], [top, crown, topLow]], 150, { sector: 40, min: 0.8, max: 1.4, gap: 5.8, solid: 0.36, tilt: 0.05 });
    // Parede de mata no limite: nunca chega perto, então não projeta sombra.
    this.#scatter([[trunk, bark, trunkLow], [top, crown, topLow]], 130, { sector: 56, min: 1, max: 1.7, r0: WORLD_RADIUS + 1, r1: WORLD_RADIUS + 20, shadow: false, tilt: 0.08 });
    const rock = new THREE.MeshStandardMaterial({ map: T.rockTex(), normalMap: T.rockNormal(), roughness: 0.95 });
    for (let i = 0; i < 3; i++) this.#scatter([[rockGeometry(), rock]], 12, { min: 0.6, max: 1.9, gap: 7, solid: 1.02, sink: 0.12, tilt: 0.25 });
    this.rock = rock;
    const bush = this.#plantMaterial({ ...leaf, map: T.leavesTex() }, 0.02);
    this.bushes = this.#scatter([[bushGeometry(), bush]], 85, { min: 0.95, max: 1.5, gap: 5 });
    this.#scatter([[fernGeometry(), this.#plantMaterial({ ...leaf, map: T.frondTex() }, 0.08)]], 420, { min: 0.6, max: 1.5, clear: 2, shadow: false });
  }

  /** Tufos que acompanham o jogador; toda a conta é feita na placa de vídeo. */
  #grass() {
    const R = 25, MAX = this.maxGrass = 12000, pos = [], idx = [];
    for (let b = 0; b < 5; b++) {
      const a = b * 1.7 + 0.3, ox = Math.cos(b * 2.4) * (0.06 + b * 0.05), oz = Math.sin(b * 2.4) * (0.06 + b * 0.05), w = 0.013, dx = Math.cos(a) * w, dz = Math.sin(a) * w, lx = -Math.sin(a) * 0.17, lz = Math.cos(a) * 0.17, n = pos.length / 3;
      pos.push(ox - dx, 0, oz - dz, ox + dx, 0, oz + dz, ox - dx * 0.8 + lx * 0.3, 0.55, oz - dz * 0.8 + lz * 0.3, ox + dx * 0.8 + lx * 0.3, 0.55, oz + dz * 0.8 + lz * 0.3, ox + lx, 1, oz + lz);
      idx.push(n, n + 1, n + 2, n + 1, n + 3, n + 2, n + 2, n + 3, n + 4);
    }
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    g.setIndex(idx);
    g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(Float32Array.from({ length: MAX * 4 }, (_, i) => (i % 4 < 2 ? Math.random() * R * 2 : Math.random())), 4));
    g.instanceCount = MAX;
    const m = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.uniforms, { uField: { value: fieldTex() } });
      s.vertexShader = `attribute vec4 aSeed; uniform float uTime, uWind, uTall; uniform vec2 uCenter; varying vec3 vTint;\n${FIELD_GLSL}\n` + s.vertexShader.replace('#include <begin_vertex>', `
        vec2 w = mod(aSeed.xy - uCenter + ${R.toFixed(1)}, ${(R * 2).toFixed(1)}) - ${R.toFixed(1)} + uCenter;
        vec4 land = fieldAt(w);
        float far = 1.0 - smoothstep(${(R * 0.6).toFixed(1)}, ${R.toFixed(1)}, distance(w, uCenter));
        float size = far * (1.0 - land.g * 0.95) * (1.0 - smoothstep(0.0, 0.25, land.b)) * (1.0 - land.a * 0.85) * (0.45 + aSeed.z * 0.75) * mix(uTall, 1.0, smoothstep(1.0, 7.0, distance(w, uCenter)));
        float ca = cos(aSeed.w * 6.283), sa = sin(aSeed.w * 6.283);
        vec3 transformed = vec3(position.x * ca - position.z * sa, position.y * 0.42 * size, position.x * sa + position.z * ca);
        transformed.xz *= 0.6 + size * 0.5;
        float sway = position.y * position.y * uWind * 0.16;
        transformed.x += sin(uTime * 2.2 + w.x * 0.5 + w.y * 0.3) * sway; transformed.z += cos(uTime * 1.8 + w.y * 0.6) * sway;
        #ifdef CRACK
        transformed *= step(0.35, crackGap(w)); // a fenda engole o tufo inteiro
        #endif
        transformed += vec3(w.x, land.r - 0.02, w.y);
        vTint = mix(vec3(0.055, 0.075, 0.022), mix(vec3(0.17, 0.215, 0.06), vec3(0.27, 0.25, 0.10), aSeed.w * aSeed.w), position.y);`);
      s.fragmentShader = 'varying vec3 vTint;\n' + s.fragmentShader
        .replace('#include <color_fragment>', 'diffuseColor.rgb = vTint;')
        .replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0'));
    };
    this.grass = new THREE.Mesh(g, m);
    this.grass.frustumCulled = false;
    this.grass.receiveShadow = true;
    this.group.add(this.grass);
  }

  /** Uma planta ou pedra caiu na fenda: deixa de bloquear e de esconder. */
  uproot(p) { this.solids = this.solids.filter((o) => o !== p); this.bushes = this.bushes.filter((o) => o !== p); }

  /** Só as partidas com terremoto pagam pelo cálculo da fenda no chão e na grama. */
  prepareCrack() { for (const m of [this.ground, this.grass.material]) { m.defines = { ...m.defines, CRACK: 1 }; m.needsUpdate = true; } }

  setCrack(nodes, open) { this.uniforms.uOpen.value = open; nodes.forEach((n, i) => this.uniforms.uCrack.value[i].set(n.x, n.z, n.w)); }

  setGrass(amount) { this.grass.geometry.instanceCount = Math.floor(this.maxGrass * amount); this.grass.visible = amount > 0; }

  /** Empurra um círculo para fora dos obstáculos e do limite do mapa. */
  collide(pos, radius) {
    let hit = false;
    for (const o of this.solids) {
      const dx = pos.x - o.x, dz = pos.z - o.z, min = o.r + radius, d2 = dx * dx + dz * dz;
      if (d2 < min * min) {
        const d = Math.sqrt(d2) || 0.001;
        pos.x = o.x + (dx / d) * min;
        pos.z = o.z + (dz / d) * min;
        hit = true;
      }
    }
    const r = Math.hypot(pos.x, pos.z);
    if (r > WORLD_RADIUS) { pos.x *= WORLD_RADIUS / r; pos.z *= WORLD_RADIUS / r; hit = true; }
    return hit;
  }

  inBush(pos) {
    return this.bushes.some((b) => (b.x - pos.x) ** 2 + (b.z - pos.z) ** 2 < (1.75 * b.k) ** 2);
  }

  /** Há tronco, pedra ou morro entre dois pontos? ha e hb: altura de quem olha e de quem é visto. */
  blocked(a, b, ha = 1.6, hb = 1.6) {
    const dx = b.x - a.x, dz = b.z - a.z, len2 = dx * dx + dz * dz || 1;
    return hillBetween(a, b, Math.max(0.5, ha * 0.9), Math.max(0.5, hb * 0.9)) || this.solids.some((o) => {
      const t = ((o.x - a.x) * dx + (o.z - a.z) * dz) / len2;
      if (t < 0.04 || t > 0.96) return false;
      return (a.x + dx * t - o.x) ** 2 + (a.z + dz * t - o.z) ** 2 < (o.r * 0.9) ** 2;
    });
  }

  hitsSolid(p) {
    return this.solids.some((o) => (o.x - p.x) ** 2 + (o.z - p.z) ** 2 < o.r * o.r && p.y < heightAt(o.x, o.z) + (o.r > 0.6 ? o.r * 0.9 : 8));
  }

  /** Ponto livre, de preferência entre minDist e maxDist de alguém. */
  spawn(from = null, minDist = 0, maxDist = Infinity) {
    const p = new THREE.Vector3();
    for (let i = 0; i < 60; i++) {
      const a = Math.random() * 6.28, r = Math.sqrt(Math.random()) * (WORLD_RADIUS - 8);
      p.set(Math.cos(a) * r, 0, Math.sin(a) * r);
      const d = from ? Math.hypot(p.x - from.x, p.z - from.z) : minDist;
      if (d >= minDist && d <= maxDist && mudAt(p.x, p.z) < 0.01 && !fissureAt(p.x, p.z)) break;
    }
    this.collide(p, 1);
    p.y = heightAt(p.x, p.z);
    return p;
  }

  /** near: distância da câmera ao jogador; o que estiver antes disso fica translúcido. */
  update(dt, wind, center, near = 0, wet = 0, viewerHeight = 2) {
    for (const s of this.sectors) { // a versão simples entra a 45 m da borda do setor, onde a diferença não aparece
      const far = Math.hypot(s.sphere.center.x - center.x, s.sphere.center.z - center.z) - s.sphere.radius > 45 - 12;
      for (const m of s.near) m.visible = !far;
      for (const m of s.far) m.visible = far;
    }
    const u = this.uniforms;
    u.uTime.value += dt;
    u.uWind.value = wind;
    u.uCenter.value.set(center.x, center.z);
    u.uNear.value = near;
    u.uTall.value = clamp(viewerHeight * 0.55, 0.2, 1); // não encobre os pequenos
    this.ground.roughness = 1 - wet * 0.22;
    this.rock.roughness = 0.95 - wet * 0.5;
  }

  dispose() {
    this.group.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); if (o.isInstancedMesh) o.dispose(); });
    this.group.removeFromParent();
  }
}

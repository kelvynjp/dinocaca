// Dinossauros. A escultura é feita em tools/build-dinos.mjs; aqui o jogo carrega os modelos prontos, veste a pele e anima.
// Todos olham para +Z e têm altura ~1; quem usa multiplica pelo tamanho real.
import * as THREE from '../vendor/three.module.js';
import * as T from './textures.js';
import { lerp, smooth, addBlob, finish } from './rig.js';

const models = new Map();

/** Baixa os modelos; precisa terminar antes de buildDino. */
const pending = new Map();
async function load(id) {
  const res = await fetch(new URL(`./dinos/${id}.bin`, import.meta.url));
  if (!res.ok) throw new Error(`modelo ${id}: ${res.status}`);
  models.set(id, parse(await res.arrayBuffer()));
}
export const loadDinos = (ids) => Promise.all(ids.filter((id) => !models.has(id)).map((id) => {
  if (!pending.has(id)) pending.set(id, load(id).finally(() => pending.delete(id))); // se falhar, dá para tentar de novo
  return pending.get(id);
}));
export const hasDino = (id) => models.has(id);

function parse(buf) {
  const size = new DataView(buf).getUint32(0, true), info = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, size)));
  let at = 4 + size;
  const take = (Type, count) => { const a = new Type(buf, at, count); at += a.byteLength; return a; };
  const geometries = info.levels.map(({ n, tri, big, lo, ext }) => {
    const pos = take(Uint16Array, n * 4), nor = take(Int16Array, n * 4), tint = take(Uint8Array, n * 4), si = take(Uint8Array, n * 4), sw = take(Uint8Array, n * 4), idx = take(big ? Uint32Array : Uint16Array, big ? tri : tri + (tri % 2)).subarray(0, tri);
    const p = new Float32Array(n * 4); // xyz e, no quarto valor, quanto a pele é enrugada
    for (let i = 0; i < n * 4; i++) { const a = i % 4, v = pos[i] / 65535; p[i] = a < 3 ? lo[a] + v * ext[a] : v; }
    const g = new THREE.BufferGeometry(), shared = new THREE.InterleavedBuffer(p, 4);
    g.setAttribute('position', new THREE.InterleavedBufferAttribute(shared, 3, 0));
    g.setAttribute('wrinkle', new THREE.InterleavedBufferAttribute(shared, 1, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 4, true));
    g.setAttribute('tint', new THREE.BufferAttribute(tint, 4, true)); // cor (raiz quadrada) e brilho
    g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4, true));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(...lo.map((v, a) => v + ext[a] / 2)), Math.hypot(...ext) * 0.62 + 0.25); // com folga para a animação
    g.userData.shared = true; // usada por todos os indivíduos da espécie
    return g;
  });
  return { geometries, info };
}

// ---------- Pele ----------
// As texturas são projetadas pelos três eixos na pose original: não esticam, não têm emenda e acompanham o esqueleto.
function skinMaterial(spec) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.8 });
  m.onBeforeCompile = (s) => {
    s.uniforms.uSkin = { value: T.skinTex() };
    s.uniforms.uCrease = { value: T.creaseTex() };
    s.uniforms.uGrain = { value: 6.5 + spec.size * 0.9 };
    s.uniforms.uWet = T.wetness;
    s.vertexShader = 'attribute float wrinkle; attribute vec4 tint; varying vec4 vTint; varying float vWrinkle; varying vec3 vBind, vBindN; varying mat3 vTurn;\n' + s.vertexShader.replace('#include <skinnormal_vertex>', `#include <skinnormal_vertex>
      vTint = vec4(tint.rgb * tint.rgb, tint.a); vWrinkle = wrinkle; vBind = position; vBindN = normal;
      vTurn = normalMatrix * mat3(skinMatrix);`);
    s.fragmentShader = 'uniform sampler2D uSkin, uCrease; uniform float uGrain, uWet; varying vec4 vTint; varying float vWrinkle; varying vec3 vBind, vBindN; varying mat3 vTurn;\n' + s.fragmentShader
      .replace('#include <map_fragment>', `
        vec3 bn = normalize(vBindN), w3 = pow(abs(bn), vec3(5.0)); w3 /= w3.x + w3.y + w3.z;
        vec3 q1 = vBind * uGrain, q2 = vBind * uGrain * 0.31 + 0.37;
        vec4 sx = texture2D(uSkin, q1.zy), sy = texture2D(uSkin, q1.xz), sz = texture2D(uSkin, q1.xy);
        vec4 lx = texture2D(uCrease, q2.zy), ly = texture2D(uCrease, q2.xz), lz = texture2D(uCrease, q2.xy);
        float hide = 1.0 - smoothstep(0.02, 0.4, vTint.a), pore = dot(vec3(sx.b, sy.b, sz.b), w3), fold = dot(vec3(lx.b, ly.b, lz.b), w3), blot = dot(vec3(lx.a, ly.a, lz.a), w3);
        float relief = mix(0.4, 1.22, pore) * mix(1.0, mix(0.5, 1.1, fold), vWrinkle);
        diffuseColor.rgb = vTint.rgb * mix(1.0, 1.75, hide) * mix(1.0, relief * mix(0.78, 1.26, blot) * mix(1.0, 0.6, uWet), hide);`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(mix(0.9 - pore * 0.36, 0.28 + (1.0 - pore) * 0.35, uWet), 0.55 - vTint.a * 0.45, 1.0 - hide);`)
      .replace('#include <normal_fragment_maps>', `
        vec3 dn = (vec3(0.0, sx.g, sx.r) * 2.0 - vec3(0.0, 1.0, 1.0)) * w3.x + (vec3(sy.r, 0.0, sy.g) * 2.0 - vec3(1.0, 0.0, 1.0)) * w3.y + (vec3(sz.r, sz.g, 0.0) * 2.0 - vec3(1.0, 1.0, 0.0)) * w3.z;
        vec3 dl = (vec3(0.0, lx.g, lx.r) * 2.0 - vec3(0.0, 1.0, 1.0)) * w3.x + (vec3(ly.r, 0.0, ly.g) * 2.0 - vec3(1.0, 0.0, 1.0)) * w3.y + (vec3(lz.r, lz.g, 0.0) * 2.0 - vec3(1.0, 1.0, 0.0)) * w3.z;
        normal = normalize(vTurn * (bn + (dn * 1.05 + dl * (0.2 + 0.8 * vWrinkle)) * hide));`);
  };
  m.customProgramCacheKey = () => 'pele';
  return m;
}

/** Um indivíduo: esqueleto próprio, malha compartilhada. */
function assemble(spec, mat) {
  const { geometries, info } = models.get(spec.id), at = info.bones.map(([, , ...p]) => new THREE.Vector3(...p)), J = {};
  const list = info.bones.map(([name, parent], i) => { const b = new THREE.Bone(); b.name = name; b.position.copy(at[i]); if (parent >= 0) b.position.sub(at[parent]); J[name] = b; return b; });
  info.bones.forEach(([, parent], i) => { if (parent >= 0) list[parent].add(list[i]); });
  // Dois níveis de detalhe dividem o mesmo esqueleto; o simples entra a poucas alturas de distância
  const mesh = new THREE.LOD();
  mesh.add(list[0]);
  mesh.updateMatrixWorld(true); // antes do esqueleto, que guarda a pose de repouso
  const skeleton = new THREE.Skeleton(list);
  geometries.forEach((g, i) => {
    const m = new THREE.SkinnedMesh(g, mat);
    m.bind(skeleton, m.matrixWorld);
    m.castShadow = m.receiveShadow = true;
    m.boundingSphere = g.boundingSphere;
    mesh.addLevel(m, i * (6 + spec.size * 3.5), 0.1);
  });
  const legs = spec.quad
    ? ['L', 'R'].flatMap((s, i) => [{ j: [1, 2, 3].map((n) => J[`h${s}${n}`]), at: i * Math.PI }, { j: [1, 2, 3].map((n) => J[`f${s}${n}`]), front: true, at: i * Math.PI + Math.PI + 0.7 }])
    : ['L', 'R'].map((s, i) => ({ j: ['th', 'sh', 'ft', 'to'].map((n) => J[n + s]), at: i * Math.PI }));
  return { mesh, J, legs, info, list };
}

// ---------- Animação ----------
export function buildDino(spec) {
  const mat = skinMaterial(spec), root = new THREE.Group(), tilt = new THREE.Group();
  const { mesh, J, legs, info, list } = assemble(spec, mat), { girth, hip, amp, gape } = info, long = spec.length / spec.size;
  tilt.add(mesh);
  root.add(tilt);
  addBlob(root, long * 0.13, long * 0.36);

  const tail = [J.t1, J.t2, J.t3, J.t4], necks = spec.quad ? [J.n1, J.n2] : [J.neck], quad = !!spec.quad;
  let phase = Math.random() * 6, idle = Math.random() * 9, blink = 1 + Math.random() * 3;
  J.lid.scale.setScalar(0.4);
  // Comprimentos dos ossos da perna, para manter sempre um pé apoiado no chão.
  for (const l of legs) {
    const at = l.j.map((b) => info.bones[list.indexOf(b)].slice(2)); // [x, y, z] na pose original
    l.top = at[0][1]; l.foot = at[at.length - 1][1];
    l.bones = at.slice(1).map((p, i) => [p[1] - at[i][1], p[2] - at[i][2]]);
  }
  const footY = (l) => {
    let a = 0, y = l.top;
    l.bones.forEach(([by, bz], i) => { a += l.j[i].rotation.x; y += by * Math.cos(a) - bz * Math.sin(a); });
    return y - l.foot * Math.cos(a + l.j[l.j.length - 1].rotation.x);
  };
  return {
    root, mat, bite: 0, graze: 0, // graze: abaixa a cabeça para comer frutas
    /** speed: 0 parado, 1 correndo. sleep: 0..1 tombado. */
    animate(dt, speed, sleep = 0) {
      // A passada acompanha o tamanho: os pés cobrem o chão percorrido e os gigantes parecem pesados.
      const stride = 4 * Math.sin(amp) * hip * root.scale.x;
      phase += dt * Math.min(12.5, (speed * spec.speed * Math.PI * 2) / stride);
      idle += dt;
      const k = Math.min(1, speed * 1.4) * (1 - sleep), still = (1 - k) * (1 - sleep), slow = 1.7 / (0.7 + root.scale.x * 0.12), breath = Math.sin(idle * slow) * still, run = smooth(0.5, 1.2, speed);
      for (const { j: [th, sh, ft, to], at, front } of legs) {
        const p = phase + at, swing = Math.sin(p), lift = Math.max(0, Math.cos(p)), load = Math.max(0, -Math.cos(p)); // load: joelho cede ao receber o peso
        if (front) {
          th.rotation.x = (-swing * amp * 0.9 + lift * 0.22) * k + sleep * 0.4;
          sh.rotation.x = (-lift * 0.75 - load * 0.08) * k - sleep * 0.5;
          ft.rotation.x = (lift * 1.05 + swing * 0.2) * k + sleep * 0.4;
        } else {
          th.rotation.x = (-swing * amp - lift * 0.25 - load * 0.06) * k - sleep * (at ? 0.6 : 0.3);
          sh.rotation.x = (lift * (quad ? 0.8 : 0.98) + load * 0.13) * k + sleep * 0.6;
          ft.rotation.x = (swing * amp * 0.7 - lift * 0.5 - load * 0.07) * k + sleep * 0.3;
          // Dedos: planos enquanto apoiam, dobrados quando o pé sobe
          if (to) to.rotation.x = -(th.rotation.x + sh.rotation.x + ft.rotation.x) * (1 - lift) * k + lift * 0.75 * k + sleep * 0.4;
        }
      }
      this.bite = Math.max(0, this.bite - dt * (spec.attack === 'cauda' ? 1.9 : 2.8));
      this.graze = Math.max(0, this.graze - dt * 1.1);
      const munch = Math.sin(this.graze * Math.PI);
      const a = 1 - this.bite, active = this.bite > 0, snap = active ? Math.sin(a * Math.PI) : 0;
      const jawed = spec.attack === 'mordida' ? snap : 0, butt = active && spec.attack === 'chifres' ? Math.sin(a * Math.PI * 2) * (a < 0.5 ? 0.55 : 0.8) : 0, whip = active && spec.attack === 'cauda' ? Math.sin(a * Math.PI * 2) * (1 - a * 0.3) : 0;
      tail.forEach((t, i) => {
        t.rotation.y = (Math.sin(phase * 0.5 - i * 0.75) * 0.07 * k + Math.sin(idle * 0.8 - i * 0.8) * 0.09 * still) - whip * (0.42 + i * 0.12);
        t.rotation.x = Math.sin(phase * 2 - i * 0.7) * 0.022 * k + sleep * 0.05 - (quad ? 0 : run * 0.02);
      });
      const roll = Math.sin(phase);
      J.hips.rotation.set(Math.sin(phase * 2 + 0.6) * 0.018 * k, roll * 0.055 * k, -Math.cos(phase) * 0.03 * k);
      J.chest.rotation.set(breath * 0.014 + jawed * 0.12 - Math.sin(phase * 2) * 0.015 * k, -roll * 0.06 * k, Math.cos(phase) * 0.035 * k);
      const look = Math.sin(idle * 0.37) * Math.sin(idle * 0.13 + 1) * 0.55 * still, nod = Math.sin(phase * 2 + 0.9) * 0.045 * k;
      for (const n of necks) n.rotation.set((nod + breath * 0.025 + jawed * 0.42 + sleep * 0.3 + run * (quad ? 0.05 : 0.09)) / necks.length + butt * 0.4 + munch * 0.35, look / necks.length + whip * 0.12, 0);
      J.head.rotation.set(-nod * 1.1 - jawed * 0.28 - run * 0.07 + butt * 0.35, look * 0.45, Math.sin(idle * 0.29) * 0.06 * still);
      J.jaw.rotation.x = -gape + (quad ? -0.03 : 0.045) + (breath * 0.5 + 0.5) * 0.035 * still + k * (quad ? 0.03 : 0.05) + jawed * 0.44 + snap * (quad ? 0.18 : 0) + munch * (0.12 + 0.12 * Math.sin(idle * 16));
      if (J.arL) { J.arL.rotation.x = roll * 0.15 * k + breath * 0.04; J.arR.rotation.x = -roll * 0.15 * k + breath * 0.04; }
      if ((blink -= dt) < -0.14) blink = 1.5 + Math.random() * 4;
      J.lid.scale.setScalar(blink < 0 || sleep > 0.5 ? 1 : 0.4);

      const drop = -Math.min(...legs.map(footY)) * k;
      tilt.position.set(sleep * hip * 0.95, drop + sleep * girth, snap * 0.09 * (1 - Math.abs(whip)));
      tilt.rotation.set(0, whip * 0.45, sleep * 1.38); // derrotado, deita de lado
    },
    dispose() { finish(root, [mat]); },
  };
}

// Chuva calculada na placa de vídeo: riscos que caem no mundo e respingos no chão.
import * as THREE from '../vendor/three.module.js';
import { heightAt } from './world.js';

const DROPS = 5200, SPLASHES = 320, BOX = [34, 20, 34], SPLASH_LIFE = 0.32;

export class Rain {
  constructor(scene) {
    this.scene = scene;
    const quad = (pts) => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)); g.setIndex([0, 1, 2, 2, 1, 3]); return g; };
    const shared = { transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide };

    const g = quad([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0]);
    g.setAttribute('seed', new THREE.InstancedBufferAttribute(Float32Array.from({ length: DROPS * 4 }, Math.random), 4));
    this.u = { uTime: { value: 0 }, uDrift: { value: new THREE.Vector2() }, uSlant: { value: 0 }, uColor: { value: new THREE.Color() }, uAlpha: { value: 0 } };
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      ...shared, uniforms: this.u,
      vertexShader: `attribute vec4 seed; uniform float uTime, uSlant; uniform vec2 uDrift; varying vec2 vUv; varying float vFade;
        void main() {
          vec3 box = vec3(${BOX.map((v) => v.toFixed(1)).join(',')});
          float v = mix(15.0, 23.0, seed.w);
          vec3 p = seed.xyz * box; p.y -= uTime * v; p.xz += uDrift * (0.8 + seed.w * 0.4);
          vec3 c = cameraPosition + vec3(0.0, 2.0, 0.0);
          p = mod(p - c + box * 0.5, box) - box * 0.5 + c; // o volume acompanha a câmera, mas as gotas são do mundo
          vec3 dir = normalize(vec3(-uSlant, 1.0, -uSlant * 0.4)), eye = p - cameraPosition; float d = length(eye);
          vec3 side = normalize(cross(dir, eye));
          p += dir * position.y * (0.32 + seed.w * 0.38) + side * position.x * (0.0022 + d * 0.0009);
          vUv = position.xy; vFade = smoothstep(0.5, 2.2, d) * smoothstep(17.0, 7.0, d) * (0.45 + 0.55 * seed.w);
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: `uniform vec3 uColor; uniform float uAlpha; varying vec2 vUv; varying float vFade;
        void main() { gl_FragColor = vec4(uColor, uAlpha * vFade * (1.0 - vUv.x * vUv.x) * smoothstep(1.0, 0.25, vUv.y) * smoothstep(0.0, 0.12, vUv.y)); }`,
    }));

    const s = quad([-1, 0, -1, -1, 0, 1, 1, 0, -1, 1, 0, 1]);
    this.spots = new THREE.InstancedBufferAttribute(new Float32Array(SPLASHES * 4).fill(-99), 4).setUsage(THREE.DynamicDrawUsage);
    s.setAttribute('spot', this.spots); // x, y, z, instante em que caiu
    this.splash = new THREE.Mesh(s, new THREE.ShaderMaterial({
      ...shared, uniforms: this.u, polygonOffset: true, polygonOffsetFactor: -3,
      vertexShader: `attribute vec4 spot; uniform float uTime; varying vec2 vUv; varying float vAge;
        void main() { vAge = (uTime - spot.w) / ${SPLASH_LIFE}; vUv = position.xz; float r = (0.05 + 0.1 * vAge) * step(vAge, 1.0);
          gl_Position = projectionMatrix * viewMatrix * vec4(spot.xyz + position * r, 1.0); }`,
      fragmentShader: `uniform vec3 uColor; uniform float uAlpha; varying vec2 vUv; varying float vAge;
        void main() { float d = length(vUv); float ring = smoothstep(0.22, 0.0, abs(d - 0.72)) + smoothstep(0.4, 0.0, d) * (1.0 - vAge) * 1.4;
          gl_FragColor = vec4(uColor, uAlpha * 1.5 * ring * (1.0 - vAge) * step(vAge, 1.0)); }`,
    }));
    for (const m of [this.mesh, this.splash]) { m.frustumCulled = false; m.renderOrder = 5; scene.add(m); }
    this.next = 0; this.due = 0;
  }

  /** amount: 0..1; wind inclina a chuva; light: cor visível das gotas; alpha: opacidade. */
  update(dt, amount, wind, color, alpha, center, quality) {
    this.mesh.visible = this.splash.visible = amount > 0.01;
    if (!this.mesh.visible) return;
    const u = this.u, slant = wind * 0.13;
    u.uTime.value += dt;
    u.uSlant.value = slant;
    u.uDrift.value.x += slant * 19 * dt; u.uDrift.value.y += slant * 7.6 * dt;
    u.uColor.value.copy(color); u.uAlpha.value = alpha;
    this.mesh.geometry.instanceCount = Math.floor(DROPS * amount * quality);
    this.due += dt * (SPLASHES / SPLASH_LIFE) * amount * quality;
    const a = this.spots.array;
    for (; this.due >= 1; this.due--) {
      const r = 1.5 + Math.random() ** 1.4 * 15, k = Math.random() * 6.28, x = center.x + Math.cos(k) * r, z = center.z + Math.sin(k) * r, i = this.next * 4;
      a[i] = x; a[i + 1] = heightAt(x, z) + 0.05; a[i + 2] = z; a[i + 3] = u.uTime.value;
      this.next = (this.next + 1) % SPLASHES;
    }
    this.spots.needsUpdate = true;
  }

  dispose() { for (const m of [this.mesh, this.splash]) { m.removeFromParent(); m.geometry.dispose(); m.material.dispose(); } }
}

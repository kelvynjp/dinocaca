// Água na visão do jogador: gotas que grudam, escorrem e distorcem a imagem atrás delas.
import * as THREE from '../vendor/three.module.js';
import { clamp } from './rules.js';

export class Lens {
  constructor() {
    this.wet = 0;
    this.tex = null;
    this.u = { uScreen: { value: null }, uTime: { value: 0 }, uWet: { value: 0 }, uAspect: { value: 1 } };
    this.camera = new THREE.Camera();
    this.scene = new THREE.Scene();
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      uniforms: this.u, transparent: true, depthTest: false, depthWrite: false, fog: false,
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: `uniform sampler2D uScreen; uniform float uTime, uWet, uAspect; varying vec2 vUv;
        vec4 hash(vec2 p) { vec4 q = fract(vec4(p.xyxy) * vec4(0.1031, 0.1030, 0.0973, 0.1099)); q += dot(q, q.wzxy + 33.33); return fract((q.xxyz + q.yzzw) * q.zywx); }
        // xy: inclinação da água; z: cobertura
        vec3 still(vec2 uv, float scale, float rate, float chance) {
          vec2 g = uv * scale, id = floor(g); vec4 h = hash(id + scale);
          float clock = uTime * rate * (0.6 + h.w * 0.8) + h.x * 7.0, life = fract(clock); h = hash(id + floor(clock) * 17.0 + scale);
          float r = mix(0.07, 0.25, h.z * h.z) * smoothstep(0.0, 0.03, life) * (1.0 - smoothstep(0.55, 1.0, life)) * step(h.w, chance);
          vec2 d = fract(g) - 0.5 - (h.xy - 0.5) * 0.4; d.x *= 1.0 + d.y * 0.7 + 0.08 * sin(d.y * 14.0 + h.x * 6.0); d.y *= 0.84;
          float l = length(d) / max(r, 1e-3);
          return vec3(d / max(r, 1e-3) * l, smoothstep(1.0, 0.82, l));
        }
        vec3 slide(vec2 uv, float scale, float speed, float chance) {
          vec2 g = uv * vec2(scale, scale * 0.28); float col = floor(g.x); vec4 c = hash(vec2(col, scale));
          float t = uTime * speed * (0.6 + c.x * 0.7) + c.y * 9.0; g.y += t + sin(t * 5.0 + c.z * 6.0) * 0.14; // para e escorrega
          vec2 id = vec2(col, floor(g.y)); vec4 h = hash(id + 3.7); vec2 f = fract(g);
          float on = step(h.w, chance), wob = sin(uv.y * 26.0 + h.x * 9.0) * 0.07, x = f.x - 0.5 - (h.x - 0.5) * 0.4 - wob, y = f.y - 0.22;
          vec2 d = vec2(x, y * 3.2); float r = 0.1 + 0.1 * h.z, l = length(d * vec2(1.0, d.y > 0.0 ? 0.62 : 1.0)) / r;
          vec3 head = vec3(d / r * l, smoothstep(1.0, 0.8, l));
          float up = smoothstep(0.0, 0.05, y) * smoothstep(0.75, 0.1, y), w = r * 0.5 * up; // rastro que afina
          vec3 trail = vec3(x / max(w, 1e-3) * 0.5, 0.0, smoothstep(1.0, 0.5, abs(x) / max(w, 1e-3)) * 0.55 * up);
          return (head.z > trail.z ? head : trail) * vec3(1.0, 1.0, on);
        }
        void main() {
          vec2 uv = vec2(vUv.x * uAspect, vUv.y); float w = uWet * mix(0.5, 1.0, smoothstep(0.1, 0.45, length(vUv - 0.5))); // centro mais limpo, para enxergar e mirar
          vec3 a = still(uv, 7.0, 0.16, w * 0.42), b = still(uv + 3.1, 17.0, 0.24, w * 0.5), s = slide(uv, 6.0, 0.2, w * 0.5), m = slide(uv + 1.7, 11.0, 0.3, w * 0.35);
          vec3 q = a; if (b.z > q.z) q = b; if (m.z > q.z) q = m; if (s.z > q.z) q = s;
          float k = q.z; if (k < 0.01) discard;
          vec2 off = -q.xy * vec2(0.055 / uAspect, 0.055);          // a gota funciona como lente e inverte a cena
          vec3 c = texture2D(uScreen, clamp(vUv + off, 0.002, 0.998)).rgb;
          float edge = dot(q.xy, q.xy);
          c *= mix(1.12, 0.62, smoothstep(0.35, 1.0, edge));         // borda escura
          vec2 spec = q.xy - vec2(-0.34, 0.4); c += c * 1.6 * exp(-dot(spec, spec) * 22.0) + 0.05 * exp(-dot(spec, spec) * 40.0);
          gl_FragColor = vec4(c, k);
        }`,
    }));
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
  }

  /** Molha em poucos segundos e seca devagar quando a chuva para. */
  update(dt, rain) {
    const to = clamp(rain * 1.15, 0, 1);
    this.wet += (to - this.wet) * (1 - Math.exp(-dt * (to > this.wet ? 0.5 : 0.22)));
    this.u.uTime.value += dt;
  }

  render(renderer) {
    if (this.wet < 0.03) return;
    const { width, height } = renderer.domElement;
    if (!this.tex || this.tex.image.width !== width || this.tex.image.height !== height) {
      this.tex?.dispose();
      this.tex = new THREE.FramebufferTexture(width, height);
      this.tex.minFilter = this.tex.magFilter = THREE.LinearFilter;
      this.u.uScreen.value = this.tex;
      this.u.uAspect.value = width / height;
    }
    this.u.uWet.value = this.wet;
    renderer.copyFramebufferToTexture(this.tex);
    const auto = renderer.autoClear;
    renderer.autoClear = false;
    renderer.render(this.scene, this.camera);
    renderer.autoClear = auto;
  }

  reset() { this.wet = 0; }

  prepare(renderer) { return renderer.compileAsync(this.scene, this.camera); }
}

// Céu com nuvens e a luz principal (sol ou lua) com sombra que acompanha o jogador.
import * as THREE from '../vendor/three.module.js';

export class Sky {
  constructor(scene) {
    this.scene = scene;
    scene.fog = new THREE.Fog(0xffffff, 14, 100);
    this.uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
      uTop: { value: new THREE.Color() }, uGlow: { value: new THREE.Color() }, uSun: { value: new THREE.Vector3(0, 1, 0) },
      uCloud: { value: new THREE.Color() }, uCover: { value: 0.4 }, uTime: { value: 0 }, uHaze: { value: 0 }, uFlash: { value: new THREE.Vector4(0, 1, 0, 0) },
    }]);
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(170, 32, 20), new THREE.ShaderMaterial({
      uniforms: this.uniforms, side: THREE.BackSide, depthWrite: false, fog: true,
      vertexShader: `varying vec3 vDir;
        void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `
        uniform vec3 uTop, uGlow, uSun, uCloud, fogColor; uniform vec4 uFlash; uniform float uCover, uTime, uHaze; varying vec3 vDir;
        float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
        float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
        float fbm(vec2 p) { float v = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { v += a * noise(p); p = p * 2.03 + 7.1; a *= 0.5; } return v; }
        void main() {
          vec3 d = normalize(vDir); float h = max(d.y, 0.0), s = max(dot(d, uSun), 0.0);
          vec3 col = uTop + uGlow * (pow(s, 6.0) * 0.35 + pow(s, 260.0) * 3.0 * (1.0 - uCover));
          vec2 p = d.xz / (h + 0.12) * 1.1 + uTime * 0.012;
          float n = fbm(p), c = smoothstep(0.78 - uCover * 0.62, 1.02 - uCover * 0.5, n + 0.12);
          col = mix(col, uCloud * (0.62 + 0.6 * fbm(p * 1.7 + 3.0)) + uGlow * pow(s, 4.0) * 0.2, c * 0.92);
          // Relâmpago: acende o miolo das nuvens na direção da descarga.
          float lit = max(dot(d, uFlash.xyz), 0.0);
          col += vec3(0.62, 0.7, 1.0) * uFlash.w * (pow(lit, 9.0) * 1.5 + pow(lit, 2.0) * 0.25) * (0.15 + 1.5 * n * n);
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          // Mesma cor da névoa no horizonte, para a mata sumir sem emenda.
          gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, max(uHaze, 1.0 - smoothstep(0.02, 0.3, d.y)));
        }`,
    }));
    this.dome.frustumCulled = false;
    this.dome.renderOrder = -10;

    this.hemi = new THREE.HemisphereLight(0xffffff, 0x4a4a30, 1);
    this.sun = new THREE.DirectionalLight(0xffffff, 2);
    const cam = this.sun.shadow.camera;
    cam.left = cam.bottom = -30; cam.right = cam.top = 30; cam.near = 1; cam.far = 150;
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.05;
    this.offset = new THREE.Vector3(38, 52, 24);
    scene.add(this.dome, this.hemi, this.sun, this.sun.target);
    this.shadowSize = 0;
    this.every = 1; // desenha o mapa de sombras a cada tantos quadros
    this.sun.shadow.autoUpdate = false;
  }

  setShadows(size) {
    if (size === this.shadowSize) return;
    this.shadowSize = size;
    this.sun.castShadow = size > 0;
    this.sun.shadow.map?.dispose();
    this.sun.shadow.map = null;
    this.turn = 0; // o mapa novo precisa ser desenhado já
    if (size) this.sun.shadow.mapSize.set(size, size);
  }

  /** Chamado antes de cada quadro desenhado. */
  frame() { this.sun.shadow.needsUpdate = (this.turn = (this.turn ?? 0) - 1) < 0; if (this.turn < 0) this.turn = this.every - 1; }

  update(dt, center) {
    this.uniforms.uTime.value += dt;
    this.uniforms.uSun.value.copy(this.offset).normalize();
    this.dome.position.set(center.x, 0, center.z);
    // Anda em passos para a sombra não tremer.
    const q = 2, x = Math.round(center.x / q) * q, z = Math.round(center.z / q) * q;
    this.sun.target.position.set(x, 0, z);
    this.sun.position.set(x, 0, z).add(this.offset);
  }

  dispose() {
    this.dome.geometry.dispose(); this.dome.material.dispose();
    this.sun.shadow.map?.dispose(); this.sun.dispose(); this.hemi.dispose();
    this.scene.remove(this.dome, this.hemi, this.sun, this.sun.target);
  }
}

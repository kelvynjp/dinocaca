// Raios que caem no chão e relâmpagos dentro das nuvens. Aqui só se decide quando e como; a luz é aplicada em weather.js.
import * as THREE from '../vendor/three.module.js';
import { lerp } from './rules.js';

const SOUND = 60; // metros por segundo: mais lento que o real, para o trovão chegar logo depois

export class Lightning {
  constructor(scene, { gentle, onThunder }) {
    this.gentle = gentle; // opção "reduzir clarões"
    this.onThunder = onThunder;
    this.geo = new THREE.BufferGeometry();
    this.power = { value: 0 };
    this.bolt = new THREE.Mesh(this.geo, new THREE.ShaderMaterial({
      uniforms: { uPower: this.power }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
      vertexShader: 'attribute vec2 across; varying vec2 vA; void main() { vA = across; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform float uPower; varying vec2 vA;
        void main() { float x = abs(vA.x), core = smoothstep(0.075, 0.03, x), glow = pow(1.0 - x, 3.5) * 0.4;
          gl_FragColor = vec4((vec3(0.9, 0.94, 1.0) * core * 1.5 + vec3(0.42, 0.5, 1.0) * glow) * uPower * vA.y, 1.0); }`,
    }));
    this.bolt.visible = false;
    this.bolt.frustumCulled = false;
    scene.add(this.bolt);
    this.dir = new THREE.Vector3(0, 1, 0);
    this.strokes = [];
    this.age = 99;
    this.next = 6;
    this.thunders = [];
    this.flash = 0;
  }

  /** No máximo três clarões por segundo, por segurança de quem é sensível a luz piscando. */
  #ignite(peak, n) {
    this.age = 0;
    this.strokes = [];
    for (let i = 0, t = 0; i < (this.gentle ? 1 : n); i++, t += 0.1 + Math.random() * 0.16) this.strokes.push([t, peak * (i ? 0.45 + Math.random() * 0.5 : 1)]);
  }

  #ribbon(points, width, light, across, pos, light2 = light) {
    for (let i = 0; i < points.length - 1; i++) {
      const [ax, ay] = points[i], [bx, by] = points[i + 1], l = Math.hypot(bx - ax, by - ay) || 1, nx = (by - ay) / l * width, ny = -(bx - ax) / l * width;
      const v = (x, y, s, t) => { pos.push(this.#x + x * this.#px, y, this.#z + x * this.#pz); across.push(s, lerp(light, light2, t)); };
      const t0 = i / (points.length - 1), t1 = (i + 1) / (points.length - 1);
      v(ax - nx, ay - ny, -1, t0); v(ax + nx, ay + ny, 1, t0); v(bx - nx, by - ny, -1, t1);
      v(ax + nx, ay + ny, 1, t0); v(bx + nx, by + ny, 1, t1); v(bx - nx, by - ny, -1, t1);
    }
  }
  #x = 0; #z = 0; #px = 1; #pz = 0;

  /** Caminho quebrado por deslocamento do ponto médio. */
  #path(a, b, rough) {
    let pts = [a, b];
    for (let k = 0, r = rough; k < 5; k++, r *= 0.55) pts = pts.flatMap((p, i) => (i ? [[(pts[i - 1][0] + p[0]) / 2 + (Math.random() - 0.5) * r, (pts[i - 1][1] + p[1]) / 2 + (Math.random() - 0.5) * r * 0.5], p] : [p]));
    return pts;
  }

  strike(center, distance = 28 + Math.random() ** 0.7 * 60, angle = Math.random() * 6.28) {
    this.#x = center.x + Math.sin(angle) * distance; this.#z = center.z + Math.cos(angle) * distance;
    this.#px = Math.cos(angle); this.#pz = -Math.sin(angle); // de frente para o jogador
    const pos = [], across = [], main = this.#path([(Math.random() - 0.5) * 34, 64], [0, -3], 17);
    this.#ribbon(main, 2.1, 1, across, pos);
    for (let i = 0; i < 7; i++) {
      const at = main[2 + Math.floor(Math.random() * (main.length * 0.7))], s = Math.random() < 0.5 ? -1 : 1, len = 7 + Math.random() * 17;
      const twig = this.#path(at, [at[0] + s * len * (0.5 + Math.random() * 0.5), at[1] - len], 6);
      this.#ribbon(twig, 1.05, 0.65, across, pos, 0.05);
      const q = twig[Math.floor(twig.length * 0.5)];
      this.#ribbon(this.#path(q, [q[0] - s * len * 0.35, q[1] - len * 0.5], 3), 0.65, 0.35, across, pos, 0);
    }
    this.geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    this.geo.setAttribute('across', new THREE.Float32BufferAttribute(across, 2));
    this.dir.set(Math.sin(angle), 0.55, Math.cos(angle)).normalize();
    this.isBolt = true;
    const near = 1 - (distance - 28) / 60;
    this.#ignite(lerp(0.7, 1, near), 3);
    this.thunders.push({ in: distance / SOUND, near });
  }

  /** Relâmpago: só a nuvem acende. */
  sheet() {
    const a = Math.random() * 6.28;
    this.dir.set(Math.sin(a), 0.25 + Math.random() * 0.6, Math.cos(a)).normalize();
    this.isBolt = false;
    this.#ignite(0.35 + Math.random() * 0.25, 2 + Math.round(Math.random()));
    this.thunders.push({ in: 1.6 + Math.random() * 2, near: -Math.random() * 0.6 });
  }

  update(dt, storm, rain, center) {
    if (rain > 0.35 || storm > 0) {
      if ((this.next -= dt) <= 0) {
        if (Math.random() < storm * 0.62) this.strike(center); else this.sheet();
        this.next = lerp(13, 4.5, storm) * (0.6 + Math.random() * 0.8);
      }
    }
    this.age += dt;
    let f = 0;
    for (const [t, p] of this.strokes) if (this.age >= t) f = Math.max(f, p * Math.exp(-(this.age - t) * (this.gentle ? 3 : 6.5)));
    this.flash = f < 0.01 ? 0 : f;
    this.power.value = Math.min(1, f * 1.6);
    this.bolt.visible = this.isBolt && f > 0.06;
    for (const t of this.thunders) if ((t.in -= dt) <= 0) this.onThunder?.(t.near);
    this.thunders = this.thunders.filter((t) => t.in > 0);
  }

  dispose() { this.bolt.removeFromParent(); this.geo.dispose(); this.bolt.material.dispose(); }
}

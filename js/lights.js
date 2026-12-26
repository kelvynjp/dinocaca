// Lanternas reais: poucas luzes, sempre emprestadas aos caçadores mais próximos.
import * as THREE from '../vendor/three.module.js';

export class Lamps {
  constructor(scene, count) {
    this.lights = Array.from({ length: count }, () => {
      const l = new THREE.SpotLight(0xffe9b8, 0, 46, 0.44, 0.65, 1.15);
      scene.add(l, l.target);
      return l;
    });
  }

  update(humans, level, viewer) {
    const near = humans.filter((h) => !h.dead).sort((a, b) => a.distTo(viewer) - b.distTo(viewer));
    this.lights.forEach((l, i) => {
      const h = near[i];
      l.intensity = h ? level * 95 : 0;
      if (!h) return;
      const s = Math.sin(h.yaw), c = Math.cos(h.yaw);
      l.position.set(h.pos.x + s, h.pos.y + 1.4, h.pos.z + c);
      l.target.position.set(h.pos.x + s * 12, h.pos.y + 0.4 - Math.tan(h.lampPitch ?? 0) * 12, h.pos.z + c * 12);
    });
  }

  dispose() { for (const l of this.lights) { l.target.removeFromParent(); l.removeFromParent(); l.dispose(); } }
}

// Partículas simples em uma única malha instanciada.
import * as THREE from '../vendor/three.module.js';

const MAX = 160;

export class Effects {
  constructor(scene) {
    this.mesh = new THREE.InstancedMesh(new THREE.TetrahedronGeometry(0.1), new THREE.MeshBasicMaterial(), MAX);
    this.mesh.frustumCulled = false;
    this.items = Array.from({ length: MAX }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), life: 0, max: 1, size: 1, g: 0 }));
    this.next = 0;
    this.m = new THREE.Matrix4();
    this.c = new THREE.Color();
    for (let i = 0; i < MAX; i++) this.mesh.setColorAt(i, this.c);
    scene.add(this.mesh);
  }

  emit(pos, color, { speed = 3, up = 2, size = 1, life = 0.7, g = 6 } = {}) {
    const i = this.next, it = this.items[i];
    this.next = (i + 1) % MAX;
    it.p.copy(pos);
    it.v.set((Math.random() - 0.5) * speed, Math.random() * up, (Math.random() - 0.5) * speed);
    it.life = it.max = life * (0.7 + Math.random() * 0.6);
    it.size = size; it.g = g;
    this.mesh.setColorAt(i, this.c.set(color));
    this.mesh.instanceColor.needsUpdate = true;
  }

  burst(pos, color, n, opts) { for (let i = 0; i < n; i++) this.emit(pos, color, opts); }

  update(dt) {
    this.items.forEach((it, i) => {
      it.life = Math.max(0, it.life - dt);
      it.v.y -= it.g * dt;
      it.p.addScaledVector(it.v, dt);
      const s = (it.life / it.max) * it.size;
      this.m.makeScale(s, s, s).setPosition(it.p);
      this.mesh.setMatrixAt(i, this.m);
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose() { this.mesh.geometry.dispose(); this.mesh.material.dispose(); this.mesh.dispose(); this.mesh.removeFromParent(); }
}

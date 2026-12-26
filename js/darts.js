// Dardos tranquilizantes, com reaproveitamento de malhas.
import * as THREE from '../vendor/three.module.js';
import { HOMING_SECONDS } from './config.js';
import { heightAt } from './world.js';

const FORWARD = new THREE.Vector3(0, 0, 1);
const TURN_RATE = 2.6; // rad/s: curva limitada, dá para escapar com uma boa esquiva
const MAX_LIFE = 5;

export class Darts {
  constructor(scene, world, effects) {
    this.scene = scene; this.world = world; this.effects = effects;
    this.live = []; this.pool = [];
    this.geo = new THREE.ConeGeometry(0.075, 0.6, 5).rotateX(Math.PI / 2);
    const first = new THREE.Mesh(this.geo, new THREE.MeshBasicMaterial()); // na cena desde o início, para o shader ficar pronto
    first.position.y = -60;
    scene.add(first);
    this.pool.push(first);
    this.tmp = new THREE.Vector3(); this.want = new THREE.Vector3();
  }

  /** shot: { from, dir, speed, damage, color, homing, target, owner } */
  fire(shot) {
    const mesh = this.pool.pop() ?? new THREE.Mesh(this.geo, new THREE.MeshBasicMaterial());
    mesh.material.color.set(shot.color);
    mesh.position.copy(shot.from);
    this.scene.add(mesh);
    this.live.push({
      mesh, pos: mesh.position, vel: shot.dir.clone().normalize().multiplyScalar(shot.speed),
      speed: shot.speed, damage: shot.damage, color: shot.color, owner: shot.owner,
      target: shot.homing ? shot.target ?? null : null, homingLeft: shot.homing ? HOMING_SECONDS : 0,
      age: 0, trail: 0, falling: false,
    });
  }

  /** Dardos perseguindo alguém neste momento. */
  homingAt(actor) { return this.live.filter((d) => d.target === actor); }

  /** Quem esquiva quebra a perseguição dos dardos já próximos. */
  shake(actor, range = 9) {
    let n = 0;
    for (const d of this.homingAt(actor)) {
      if (d.pos.distanceTo(actor.pos) < range) { d.target = null; d.homingLeft = 0; d.falling = true; n++; }
    }
    return n;
  }

  update(dt, victims, onHit) {
    for (let i = this.live.length - 1; i >= 0; i--) {
      const d = this.live[i];
      d.age += dt;
      if (d.target) {
        d.homingLeft -= dt;
        if (d.homingLeft <= 0 || d.target.dead) {
          d.target = null; d.falling = true; // acabou o tempo: perde a força
        } else {
          this.want.copy(d.target.pos).setY(d.target.pos.y + d.target.height * 0.5).sub(d.pos).normalize().multiplyScalar(d.speed);
          const ang = d.vel.angleTo(this.want);
          if (ang > 1e-3) d.vel.lerp(this.want, Math.min(1, (TURN_RATE * dt) / ang)).setLength(d.speed);
          if ((d.trail -= dt) <= 0) { d.trail = 0.04; this.effects.emit(d.pos, d.color, { speed: 0.4, up: 0.3, size: 0.8, life: 0.4, g: 0 }); }
        }
      }
      if (d.falling || (!d.homingLeft && d.age > 0.7)) d.vel.y -= 14 * dt;
      this.tmp.copy(d.pos);
      d.pos.addScaledVector(d.vel, dt);
      d.mesh.quaternion.setFromUnitVectors(FORWARD, this.want.copy(d.vel).normalize());

      const hit = victims(d).find((v) => !v.dead && this.#touches(this.tmp, d.pos, v));
      if (hit) {
        if (hit.invulnerable > 0) { if (d.target === hit) { d.target = null; d.falling = true; } continue; }
        onHit(d, hit);
        this.#remove(i);
      } else if (d.age > MAX_LIFE || d.pos.y < heightAt(d.pos.x, d.pos.z) || this.world.hitsSolid(d.pos)) {
        this.effects.burst(d.pos, 0xb9a37a, 3, { speed: 1.5, up: 1.5, size: 0.6, life: 0.35 });
        this.#remove(i);
      }
    }
  }

  #touches(a, b, v) {
    const dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz || 1e-6;
    const span = v.hitSpan ?? 0;
    for (const o of span ? [0, -span, span] : [0]) { // corpo comprido: três cilindros ao longo do eixo
      const cx = v.pos.x + Math.sin(v.yaw) * o, cz = v.pos.z + Math.cos(v.yaw) * o;
      const t = Math.min(1, Math.max(0, ((cx - a.x) * dx + (cz - a.z) * dz) / l2)), y = a.y + (b.y - a.y) * t - v.pos.y;
      if (Math.hypot(a.x + dx * t - cx, a.z + dz * t - cz) < v.radius + 0.18 && y > -0.2 && y < v.height + 0.25) return true;
    }
    return false;
  }

  #remove(i) {
    const [d] = this.live.splice(i, 1);
    d.mesh.removeFromParent();
    this.pool.push(d.mesh);
  }

  dispose() {
    for (const m of [...this.live.map((d) => d.mesh), ...this.pool]) { m.removeFromParent(); m.material.dispose(); }
    this.geo.dispose();
  }
}

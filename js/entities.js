// Personagens: vida, movimento, esquiva e sono.
import * as THREE from '../vendor/three.module.js';
import { MUD, STAGES, STAMINA, HUMAN, ADULT_STAGE } from './config.js';
import { clamp, stageIndexAt, scaleAt, heightAtAge } from './rules.js';
import { heightAt, mudAt, slopeAt, paceAt, fissureAt } from './terrain.js';
import { buildHuman } from './models.js';
import { buildDino } from './dinos.js';

const angleDelta = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

class Actor {
  constructor(scene, model, pos) {
    this.model = model;
    this.pos = pos.clone();
    this.vel = new THREE.Vector3();
    this.yaw = Math.random() * 6.28;
    this.stamina = STAMINA.max;
    this.dodgeT = 0;
    this.invulnerable = 0;
    this.sinceHit = 99;
    this.cooldown = 0;
    this.sleep = 0;
    this.dead = false;
    this.deadFor = 0;
    this.bump = false;
    this.sizeScale = 1;
    this.mud = 0; // 0 em terra firme, 1 no meio da lama
    this.sunk = 0; // quanto já afundou; parado afunda mais, mas sempre dá para sair
    this.pitch = this.roll = 0; // corpo acompanha a ladeira
    model.root.rotation.order = 'YXZ';
    scene.add(model.root);
    this.sync();
  }

  setMaxHp(max) {
    const gain = Math.max(0, max - (this.maxHp ?? 0));
    this.maxHp = max;
    this.hp = Math.min(max, (this.hp ?? 0) + gain);
  }

  get moving() { return Math.hypot(this.vel.x, this.vel.z) > 0.6; }

  distTo(o) { return Math.hypot(this.pos.x - o.pos.x, this.pos.z - o.pos.z); }

  /** Direção (não precisa estar normalizada) e velocidade desejadas. */
  move(dx, dz, speed, dt, world) {
    if (this.dead) { this.vel.set(0, 0, 0); this.pos.y = this.ground(); return; }
    const len = Math.hypot(dx, dz), v = Math.hypot(this.vel.x, this.vel.z);
    const pace = len > 0.05 || v > 0.05 ? paceAt(this.pos.x, this.pos.z, len > 0.05 ? dx : this.vel.x, len > 0.05 ? dz : this.vel.z) : 1;
    speed *= pace;
    if (this.dodgeT > 0) {
      this.dodgeT -= dt;
      const top = this.runSpeed * 2.3 * pace; // a esquiva também perde força na lama
      if (v > top) this.vel.multiplyScalar(top / v);
    } else {
      const k = 1 - Math.exp(-dt * 9), s = len > 0.05 ? speed / len : 0;
      this.vel.x += (dx * s - this.vel.x) * k;
      this.vel.z += (dz * s - this.vel.z) * k;
    }
    this.pos.x += this.vel.x * dt;
    this.pos.z += this.vel.z * dt;
    this.bump = world.collide(this.pos, Math.min(this.radius, 1.1));
    this.mud = mudAt(this.pos.x, this.pos.z);
    this.sunk += (this.mud * (this.moving ? 0.6 : 1) - this.sunk) * (1 - Math.exp(-dt * (this.mud > this.sunk ? 1.6 : 4)));
    this.pos.y = this.ground() - this.sunk * Math.min(MUD.deepest, this.height * MUD.sink);
    if (!this.lockYaw && len > 0.05) this.turnTo(Math.atan2(dx, dz), dt, 9);
  }

  /** Altura do chão; os muito compridos passam por cima da fenda em vez de caber nela. */
  ground() { return heightAt(this.pos.x, this.pos.z) + fissureAt(this.pos.x, this.pos.z) * clamp(((this.bodyLength ?? 0) - 4) / 10, 0, 0.8); }

  turnTo(yaw, dt, rate) { this.yaw += angleDelta(this.yaw, yaw) * (1 - Math.exp(-dt * rate)); }

  dodge(dx, dz, speed) {
    if (this.dead || this.dodgeT > 0 || this.stamina < STAMINA.dodgeCost) return false;
    let len = Math.hypot(dx, dz);
    if (len < 0.05) { dx = Math.sin(this.yaw); dz = Math.cos(this.yaw); len = 1; }
    this.stamina -= STAMINA.dodgeCost;
    this.dodgeT = 0.3;
    this.invulnerable = Math.max(this.invulnerable, 0.34);
    this.vel.set((dx / len) * speed * 2.3, 0, (dz / len) * speed * 2.3);
    return true;
  }

  hurt(damage) {
    if (this.dead || this.invulnerable > 0) return false;
    this.hp = Math.max(0, this.hp - damage);
    this.sinceHit = 0;
    if (this.hp <= 0) this.dead = true;
    return true;
  }

  tick(dt) {
    this.invulnerable = Math.max(0, this.invulnerable - dt);
    this.cooldown = Math.max(0, this.cooldown - dt);
    this.sinceHit += dt;
    if (this.dead) { this.deadFor += dt; this.sleep = clamp(this.deadFor / 0.7, 0, 1); }
    const speed = Math.hypot(this.vel.x, this.vel.z) / this.runSpeed;
    this.lean(dt);
    this.model.animate(dt, speed, this.sleep);
    this.model.mat.emissive.setHex(this.sinceHit < 0.14 ? 0x774466 : 0);
    this.sync();
  }

  /** Inclina o corpo conforme o chão sob ele; a sombra de contato sempre encosta no chão. */
  lean(dt) {
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw), [sx, sz] = slopeAt(this.pos.x, this.pos.z, Math.max(0.5, (this.bodyLength ?? 0) * 0.2));
    const tip = (v) => clamp(Math.atan(v), -0.6, 0.6), along = tip(sx * s + sz * c), across = tip(sx * c - sz * s), hold = this.uphill ?? 0, k = 1 - Math.exp(-dt * 8);
    this.pitch += (-along * hold - this.pitch) * k;
    this.roll += (across * hold * 0.8 - this.roll) * k;
    this.model.root.userData.blob?.rotation.set(-along - this.pitch, 0, across - this.roll);
  }

  sync() {
    this.model.root.position.copy(this.pos);
    this.model.root.rotation.set(this.pitch, this.yaw, this.roll);
    this.model.root.scale.setScalar(this.sizeScale);
  }

  dispose() { this.model.root.removeFromParent(); this.model.dispose(); }
}

export class Dino extends Actor {
  constructor(scene, spec, pos, age = 0, hpBase = null) {
    super(scene, buildDino(spec), pos);
    this.spec = spec;
    this.kind = 'dino';
    this.uphill = spec.quad ? 1 : 0.6; // bípedes compensam parte da ladeira com as pernas
    this.hpBase = hpBase; // modo humano: vida total do adulto
    this.setAge(age);
  }

  /** Idade em segundos de partida. Devolve true se mudou de fase. */
  setAge(age) {
    const stage = stageIndexAt(age), changed = stage !== this.stage;
    this.stage = stage;
    const g = scaleAt(age);
    this.sizeScale = heightAtAge(this.spec, age);
    this.height = this.sizeScale;
    this.bodyLength = this.spec.length * this.sizeScale / this.spec.size;
    this.radius = Math.max(0.3, this.sizeScale * 0.27, this.bodyLength * 0.11);
    // Corpo comprido: os dardos acertam da anca ao peito. Os jovens são poupados, para poderem crescer.
    this.hitSpan = this.spec.quad && stage >= ADULT_STAGE ? this.bodyLength * 0.2 : 0;
    this.runSpeed = this.spec.speed * STAGES[stage].speed;
    if (changed) this.setMaxHp(this.hpBase ? Math.round(this.hpBase * (0.4 + 0.6 * g)) : Math.round(STAGES[stage].hp * this.spec.hp));
    return changed;
  }

  get reach() { return 1.3 + (this.spec.quad ? this.bodyLength * 0.42 : this.sizeScale * 0.55); }

  /** Morde quem estiver na frente. Devolve o alvo atingido, `null` se errou. */
  bite(targets, damage) {
    this.model.bite = 1;
    let best = null, bd = this.reach;
    for (const t of targets) {
      if (t.dead) continue;
      const d = this.distTo(t) - t.radius;
      const facing = Math.abs(angleDelta(this.yaw, Math.atan2(t.pos.x - this.pos.x, t.pos.z - this.pos.z)));
      if (d < bd && (facing < 1.25 || this.spec.attack === 'cauda' || d < this.radius)) { bd = d; best = t; }
    }
    return best && best.hurt(damage) ? best : null;
  }
}

export class Human extends Actor {
  constructor(scene, pos, look) {
    super(scene, buildHuman(look), pos);
    this.kind = 'human';
    this.height = HUMAN.height;
    this.radius = 0.42;
    this.runSpeed = HUMAN.speed;
    this.setMaxHp(HUMAN.hp);
  }

  muzzle(out = new THREE.Vector3()) {
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    return out.set(this.pos.x + s * 1.1 - c * 0.11, this.pos.y + 1.28, this.pos.z + c * 1.1 + s * 0.11);
  }
}

// Comportamento dos personagens controlados pelo computador.
import * as THREE from '../vendor/three.module.js';
import { WORLD_RADIUS, ALLY, WHISTLE, PACK } from './config.js';
import { canAttack, lerp, SightTimer } from './rules.js';

const rand = (a, b) => a + Math.random() * (b - a);
const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

/** Contorna obstáculos: ao esbarrar, anda de lado por um instante. */
function steer(brain, actor, dx, dz, speed, dt, world) {
  if (actor.bump && brain.sideT <= 0) { brain.sideT = rand(0.4, 0.9); brain.side = Math.random() < 0.5 ? -1 : 1; }
  brain.sideT -= dt;
  if (brain.sideT > 0) [dx, dz] = [dx * 0.35 - dz * brain.side, dz * 0.35 + dx * brain.side];
  actor.move(dx, dz, speed, dt, world);
}

/** Direção de tiro com antecipação do movimento do alvo e erro de mira. */
export function aimAt(from, target, dartSpeed, spread, lead = 1) {
  const p = target.pos, t = (Math.hypot(p.x - from.x, p.z - from.z) / dartSpeed) * lead;
  const dir = new THREE.Vector3(p.x + target.vel.x * t, p.y + target.height * 0.55, p.z + target.vel.z * t).sub(from).normalize();
  dir.x += rand(-spread, spread); dir.y += rand(-spread, spread) * 0.35; dir.z += rand(-spread, spread);
  return dir.normalize();
}

/** Caçador inimigo do modo dinossauro. */
export class HunterBrain {
  constructor(actor) {
    this.a = actor; this.state = 'patrulha'; this.goal = null; this.goalT = 0;
    this.lastSeen = null; this.lostT = 0; this.react = 0; this.sideT = 0; this.strafe = 1;
    this.sight = new SightTimer();
    actor.cooldown = 1.5;
  }

  sees(prey, hidden, skill, night, world) {
    const d = this.a.distTo(prey);
    if (hidden) return d < 2.3;
    if (d > skill.vision * lerp(1, 0.7, night)) return false;
    const to = Math.atan2(prey.pos.x - this.a.pos.x, prey.pos.z - this.a.pos.z);
    const off = Math.abs(Math.atan2(Math.sin(to - this.a.yaw), Math.cos(to - this.a.yaw)));
    if (off > lerp(1.15, 0.5, night) && d > 7 && this.state !== 'caça') return false;
    return !world.blocked(this.a.pos, prey.pos, this.a.height, prey.height);
  }

  update(dt, g) {
    const { a } = this, { prey, hidden, skill, night, world, alert, pack = [] } = g;
    if (a.dead) { a.move(0, 0, 0, dt, world); return; }
    a.runSpeed = skill.speed * (alert ? WHISTLE.boost : 1);
    const d = a.distTo(prey), sees = !prey.dead && this.sees(prey, hidden, skill, night, world);

    this.sight.update(dt, sees && !alert); // a contagem recomeça depois do alerta
    if (sees && alert) alert.pos.copy(prey.pos); // quem vê mantém o grupo informado
    if (this.sight.ready && !alert) { g.whistle(this); return; }

    if (sees) {
      if (this.state !== 'caça') { this.state = 'caça'; this.react = rand(0.4, 0.8); g.onSpotted?.(this); }
      this.lastSeen = prey.pos.clone(); this.lostT = 0;
    } else if (this.state === 'caça') {
      this.lostT += dt;
      if (this.lostT > (hidden ? 0.6 : 2.2)) { this.state = 'busca'; this.goal = this.lastSeen; this.goalT = 7; }
    }

    if (this.state === 'caça') {
      const dx = prey.pos.x - a.pos.x, dz = prey.pos.z - a.pos.z;
      const beast = pack.find((b) => a.distTo(b) < 8 + b.radius);
      const danger = beast || (canAttack(prey.stage) && d < 8 + prey.radius);
      a.lockYaw = true;
      a.turnTo(Math.atan2(dx, dz), dt, 7);
      if ((this.strafeT = (this.strafeT ?? 0) - dt) <= 0) { this.strafeT = rand(1, 2.4); this.strafe = Math.random() < 0.5 ? -1 : 1; }
      if (beast) steer(this, a, a.pos.x - beast.pos.x, a.pos.z - beast.pos.z, a.runSpeed, dt, world);
      else if (danger) steer(this, a, -dx - dz * 0.4 * this.strafe, -dz + dx * 0.4 * this.strafe, skill.speed, dt, world);
      else if (d > 11 || !sees) steer(this, a, dx, dz, a.runSpeed, dt, world);
      else steer(this, a, -dz * this.strafe, dx * this.strafe, skill.speed * 0.45, dt, world);
      this.react -= dt;
      if (sees && this.react <= 0 && a.cooldown <= 0 && d < 30) {
        a.cooldown = skill.cooldown * rand(0.85, 1.25);
        g.shoot(a, Math.random() < skill.homingChance);
      }
      return;
    }

    a.lockYaw = false;
    if (alert) { // chamado pelo apito: corre até o último ponto conhecido
      this.goal = alert.pos.clone(); this.goalT = 5; this.state = 'busca';
      if (flat(a.pos, this.goal) < 3) this.goal.add(new THREE.Vector3(rand(-9, 9), 0, rand(-9, 9)));
      steer(this, a, this.goal.x - a.pos.x, this.goal.z - a.pos.z, a.runSpeed, dt, world);
      return;
    }
    this.goalT -= dt;
    if (!this.goal || this.goalT <= 0 || flat(a.pos, this.goal) < 2) {
      // Rondas passam com frequência perto da presa, sem saber o ponto exato.
      this.goal = Math.random() < 0.6
        ? new THREE.Vector3(prey.pos.x + rand(-28, 28), 0, prey.pos.z + rand(-28, 28))
        : world.spawn();
      this.goalT = rand(6, 11);
      this.state = 'patrulha';
    }
    steer(this, a, this.goal.x - a.pos.x, this.goal.z - a.pos.z, skill.speed * (this.state === 'busca' ? 0.85 : 0.6), dt, world);
  }
}

/** Dinossauro do modo humano: pasta, foge e, se for adulto, contra-ataca. */
export class PreyBrain {
  /** Ao virar adulto, a maioria passa a contra-atacar. */
  matured() { this.brave = canAttack(this.a.stage) && Math.random() < 0.8; }

  constructor(actor) {
    this.a = actor; this.goal = null; this.goalT = 0; this.alert = 0; this.sideT = 0; this.wind = rand(2, 4); this.tired = 0; this.checked = new WeakSet(); this.foeSight = new SightTimer();
    this.matured();
  }

  update(dt, g) {
    const { a } = this, { humans, world, darts } = g;
    if (a.dead) { a.move(0, 0, 0, dt, world); return; }
    let foe = null, fd = 1e9;
    for (const h of humans) if (!h.dead && a.distTo(h) < fd) { fd = a.distTo(h); foe = h; }
    const adult = canAttack(a.stage), rally = adult && g.pack ? g.pack.target : null;
    this.foeSight.update(dt, !g.pack && adult && !!foe && fd < 32 && !world.blocked(a.pos, foe.pos, a.height, foe.height));
    if (this.foeSight.ready) { this.foeSight.reset(); g.gather(a, foe); }
    if (rally) { foe = rally; fd = a.distTo(rally); this.alert = 1; }
    if (a.sinceHit < 0.1) this.alert = 6;
    if (foe && fd < 17 && !world.blocked(a.pos, foe.pos, a.height, foe.height)) this.alert = Math.max(this.alert, 2.5);
    this.alert -= dt;
    a.stamina = Math.min(100, a.stamina + dt * 10);

    // Uma chance de esquivar de cada dardo perseguidor que se aproxima.
    for (const d of darts.homingAt(a)) {
      if (this.checked.has(d) || d.pos.distanceTo(a.pos) > 6) continue;
      this.checked.add(d);
      if (Math.random() < 0.18 + a.spec.difficulty * 0.2 && a.dodge(d.vel.z, -d.vel.x, a.runSpeed)) darts.shake(a);
    }

    if (foe && this.alert > 0) {
      const dx = foe.pos.x - a.pos.x, dz = foe.pos.z - a.pos.z;
      if (rally || (this.brave && a.hp > a.maxHp * 0.3 && fd < 26)) {
        steer(this, a, dx, dz, fd < a.reach * 0.7 ? 0 : a.runSpeed * (rally ? PACK.boost : 0.92), dt, world);
        if (fd < a.reach + foe.radius && a.cooldown <= 0) { a.cooldown = 1.4; g.onBite(a); }
        return;
      }
      if (this.tired > 0) this.tired -= dt;
      else if ((this.wind -= dt) <= 0) { this.tired = rand(2.5, 4); this.wind = rand(2.5, 4.5); }
      let fx = -dx / fd, fz = -dz / fd;
      const r = Math.hypot(a.pos.x, a.pos.z);
      if (r > WORLD_RADIUS - 22) { // não fica preso na borda
        const k = ((r - WORLD_RADIUS + 22) / 22) * 1.6;
        fx -= (a.pos.x / r) * k + (a.pos.z / r) * 0.6 * k; fz -= (a.pos.z / r) * k - (a.pos.x / r) * 0.6 * k;
      }
      steer(this, a, fx, fz, a.runSpeed * (this.tired > 0 ? 0.68 : 1.02), dt, world);
      return;
    }

    this.goalT -= dt;
    if (!this.goal || this.goalT <= 0) { const r = Math.random();
      // Sem radar, parte dos passeios cruza a região do jogador para haver encontros.
      this.goal = r < 0.3 ? a.pos.clone() : r < 0.65 ? world.spawn(humans[0].pos, 14, 45) : world.spawn();
      this.goalT = rand(4, 9); }
    const gd = flat(a.pos, this.goal);
    steer(this, a, this.goal.x - a.pos.x, this.goal.z - a.pos.z, gd < 2 ? 0 : a.runSpeed * 0.35, dt, world);
  }
}

/** Adulto que atende ao chamado do jogador dinossauro. */
export class PackBrain {
  constructor(actor) { this.a = actor; this.sideT = 0; this.leaving = 0; }

  update(dt, g) {
    const { a } = this, { target, hunters, home, world } = g;
    if (a.dead) { a.move(0, 0, 0, dt, world); return; }
    let t = target && !target.dead ? target : null;
    if (g.active && !t) for (const h of hunters) if (!h.dead && (!t || a.distTo(h) < a.distTo(t))) t = h;
    if (!g.active || !t) { // terminou: volta para a mata
      if (!g.active) this.leaving += dt;
      steer(this, a, a.pos.x - home.x, a.pos.z - home.z, g.active ? 0 : a.runSpeed, dt, world);
      return;
    }
    const d = a.distTo(t);
    steer(this, a, t.pos.x - a.pos.x, t.pos.z - a.pos.z, d < a.reach * 0.6 ? 0 : a.runSpeed * PACK.boost, dt, world);
    if (d < a.reach + t.radius && a.cooldown <= 0) { a.cooldown = 0.9; g.onBite(a, t); }
  }
}

/** Bot aliado do modo humano. */
export class AllyBrain {
  constructor(actor, slot) { this.a = actor; this.slot = slot; this.sideT = 0; this.strafe = slot % 2 ? 1 : -1; this.baseSpeed = actor.runSpeed; }

  update(dt, g) {
    const { a } = this, { prey, leader, world, called } = g;
    if (a.dead) { a.move(0, 0, 0, dt, world); return; }
    let t = null, td = 42;
    for (const p of prey) if (!p.dead && a.distTo(p) < td) { td = a.distTo(p); t = p; }
    if (called && !called.dead) { t = called; td = a.distTo(called); } // apito do jogador
    a.runSpeed = this.baseSpeed * (called ? WHISTLE.boost * 1.25 : 1);
    const far = !called && a.distTo(leader) > 38;
    a.lockYaw = false;
    if (t && !far) {
      const dx = t.pos.x - a.pos.x, dz = t.pos.z - a.pos.z;
      const clear = !world.blocked(a.pos, t.pos, a.height, t.height);
      if (td < 7 + t.radius && canAttack(t.stage)) steer(this, a, -dx, -dz, a.runSpeed * 1.05, dt, world);
      else if (td > 14 || !clear) steer(this, a, dx, dz, a.runSpeed, dt, world);
      else steer(this, a, -dz * this.strafe, dx * this.strafe, a.runSpeed * 0.35, dt, world);
      if (clear && td < 26 && a.cooldown <= 0) {
        a.cooldown = ALLY.cooldown * rand(0.85, 1.3);
        a.yaw = Math.atan2(dx, dz);
        g.shoot(a, t);
      }
      return;
    }
    const ang = leader.yaw + Math.PI + (this.slot - 2) * 0.6;
    const gx = leader.pos.x + Math.sin(ang) * 5 - a.pos.x, gz = leader.pos.z + Math.cos(ang) * 5 - a.pos.z, gd = Math.hypot(gx, gz);
    steer(this, a, gx, gz, gd < 1.5 ? 0 : a.runSpeed * (gd > 12 ? 1.35 : 0.9), dt, world);
  }
}

// Base comum às partidas: cenário, câmera, relógio e movimento do jogador.
import * as THREE from '../../vendor/three.module.js';
import { MATCH_SECONDS, STAMINA, WHISTLE } from '../config.js';
import { clamp, StaminaRefill } from '../rules.js';
import { World, heightAt } from '../world.js';
import { fissureAt } from '../terrain.js';
import { Weather } from '../weather.js';
import { Darts } from '../darts.js';
import { Effects } from '../effects.js';
import { Quake } from '../quake.js';
import { Lamps } from '../lights.js';
import { sfx } from '../audio.js';

export class Match {
  constructor({ camera, save, ui, touch, lamps }) {
    Object.assign(this, { camera, save, ui, touch });
    this.scene = new THREE.Scene();
    this.world = new World(this.scene);
    this.weather = new Weather(this.scene, { reduceFlash: save.reduceFlash, onThunder: (near) => { sfx.thunder(near); if (near > 0.5) this.shake = Math.max(this.shake, near * 1.4); } });
    this.effects = new Effects(this.scene);
    this.darts = new Darts(this.scene, this.world, this.effects);
    this.lamps = new Lamps(this.scene, lamps);
    this.quake = new Quake(this.scene, this.world, this.effects);
    this.time = 0;
    this.kills = 0;
    this.over = null; // { survived }
    this.endT = 0;
    this.exhausted = false;
    this.refill = new StaminaRefill();
    this.camYaw = Math.random() * 6.28;
    this.camPitch = 0.3;
    this.camDist = null;
    this.camPos = new THREE.Vector3();
    this.look = new THREE.Vector3();
    this.shake = 0;
  }

  setQuality(q) {
    this.weather.quality = q.rain;
    this.weather.sky.every = q.shadowEvery ?? 1;
    this.weather.sky.setShadows(q.shadow);
    this.world.setGrass(q.grass);
  }

  get lampLevel() { return clamp((this.weather.night - 0.25) * 2.2, 0, 1); }
  get done() { return this.over && this.endT <= 0; }

  finish(survived) {
    if (this.over) return;
    sfx.whistleStop();
    this.over = { survived };
    this.endT = survived ? 1.2 : 2.6;
  }

  turnCamera(cmd) {
    this.camYaw -= cmd.lookX;
    this.camPitch = clamp(this.camPitch + cmd.lookY, -0.25, 1.15);
  }

  step(dt, cmd) {
    if (this.over) this.endT -= dt;
    else {
      this.time = Math.min(MATCH_SECONDS, this.time + dt);
      if (this.time >= MATCH_SECONDS) this.finish(true);
    }
    this.weather.set(this.time / MATCH_SECONDS);
    this.control(dt, this.over ? { x: 0, y: 0 } : cmd);
    this.simulate(dt);
    this.#mud(dt);
    this.#shakeGround(dt);
    this.effects.update(dt);
    this.world.update(dt, this.weather.wind + this.quake.power * 1.8, this.player.pos, Math.max(0, (this.camDist ?? 0) - 0.6), this.weather.rain, this.player.height);
    this.weather.update(dt, this.player.pos);
  }

  /** Terremoto: avisa, sacode todo mundo e acompanha quem cai na fenda. */
  #shakeGround(dt) {
    const q = this.quake, p = this.player, now = q.update(dt, this.over ? -1 : this.time, p, this.camYaw, 1 - this.weather.night * 0.93);
    if (now === 'inicio') this.ui.toast('Terremoto! O chão vai se abrir!');
    if (now === 'fim') this.ui.toast('O tremor passou. A fenda continua aberta, cuidado.');
    if (q.power) for (const a of this.actors()) if (a.pos) q.rattle(a, dt);
    if (!this.fell && !p.dead && fissureAt(p.pos.x, p.pos.z) > 1.5) { this.fell = true; this.shake = Math.max(this.shake, 1.2); this.ui.toast('Você caiu na fenda! Continue andando para subir.'); }
  }

  /** Respingos, som e aviso para quem atravessa a lama. */
  #mud(dt) {
    for (const a of this.actors()) {
      if (!a.pos || a.dead || a.mud < 0.35 || !a.moving) continue;
      if ((a.splash = (a.splash ?? 0) - dt) > 0) continue;
      const big = Math.min(2.2, 0.5 + a.height * 0.3), me = a === this.player;
      a.splash = 0.3 + big * 0.08;
      if (a.distTo(this.player) > 45) continue;
      this.effects.burst(this.look.set(a.pos.x, heightAt(a.pos.x, a.pos.z) + 0.1, a.pos.z), 0x3a2817, me ? 6 : 4, { speed: 2.2 * big, up: 2.6 * big, size: 0.7 * big, life: 0.55, g: 11 });
      if (me) sfx.squelch(big);
      if (me && !this.muddy) { this.muddy = true; this.ui.toast('Lama! Você anda mais devagar, mas não fica preso.'); }
    }
  }

  /** Movimento relativo à câmera, corrida e esquiva. */
  control(dt, cmd) {
    const p = this.player, s = Math.sin(this.camYaw), c = Math.cos(this.camYaw);
    const dx = s * cmd.y - c * cmd.x, dz = c * cmd.y + s * cmd.x;
    const mag = Math.hypot(dx, dz);
    if (p.stamina <= 1) this.exhausted = true;
    if (p.stamina > 25) this.exhausted = false;
    const run = cmd.sprint && mag > 0.1 && !this.exhausted;
    this.running = run;
    if (run) p.stamina = Math.max(0, p.stamina - STAMINA.sprintCost * dt);
    const before = p.stamina;
    p.stamina = this.refill.update(dt, before);
    if (p.stamina > before) this.ui.toast('Fôlego recarregado!');
    if (cmd.dodge && p.dodge(dx, dz, p.runSpeed)) {
      sfx.dodge();
      this.effects.burst(p.pos, 0xcdbb8f, 6, { speed: 3, up: 1.5 });
      if (this.darts.shake(p)) this.ui.toast('Desviou do dardo!');
    }
    p.move(dx, dz, p.runSpeed * Math.min(1, mag) * (run ? STAMINA.sprintMult : 1), dt, this.world);
    this.act(dt, cmd);
  }

  updateCamera(dt, { dist, height, shoulder = 0 }) {
    this.quake.draw();
    this.weather.sky.frame();
    const p = this.player.pos;
    this.camDist = this.camDist === null ? dist : this.camDist + (dist - this.camDist) * Math.min(1, dt * 2);
    const s = Math.sin(this.camYaw), c = Math.cos(this.camYaw), cp = Math.cos(this.camPitch);
    const tx = p.x - c * shoulder, tz = p.z + s * shoulder, ty = p.y + height;
    this.camPos.set(tx - s * cp * this.camDist, ty + Math.sin(this.camPitch) * this.camDist, tz - c * cp * this.camDist);
    const low = this.camPos.y, floor = heightAt(this.camPos.x, this.camPos.z) + 0.45;
    let want = Math.max(low, floor);
    // Se um morro ou a borda da fenda ficar entre a câmera e o personagem, a câmera sobe até enxergar por cima.
    for (const t of [0.25, 0.5, 0.75]) want = Math.max(want, ty + (heightAt(tx + (this.camPos.x - tx) * t, tz + (this.camPos.z - tz) * t) + 0.3 - ty) / t);
    want = Math.max(floor, Math.min(want, ty + this.camDist * 1.2 + fissureAt(p.x, p.z) + 1));
    this.lift = (this.lift ?? 0) + (want - low - (this.lift ?? 0)) * Math.min(1, dt * 7);
    this.camPos.y = Math.max(floor, low + this.lift);
    this.shake = Math.max(0, this.shake - dt * 2.5);
    const j = this.shake * 0.18;
    this.camera.position.copy(this.camPos).add(this.look.set((Math.random() - 0.5) * j, (Math.random() - 0.5) * j, 0));
    const [qx, qy, qr] = this.quake.sway(), far = Math.min(2.5, 0.7 + this.camDist * 0.12); // bichos grandes têm câmera longe: treme mais para parecer igual
    this.camera.position.x -= c * qx * far; this.camera.position.z += s * qx * far; this.camera.position.y += qy * far;
    this.camera.lookAt(this.look.set(tx + s * 8 * cp - c * qx * 0.4, ty - Math.sin(this.camPitch) * 8 - qy * 0.5, tz + c * 8 * cp + s * qx * 0.4));
    this.camera.rotateZ(qr);
  }

  /** O jogador está vendo este personagem: na tela, perto e sem tronco na frente. */
  sees(a) {
    if (this.player.dead || a.dead || a.distTo(this.player) > WHISTLE.range) return false;
    const v = this.look.set(a.pos.x, a.pos.y + a.height * 0.55, a.pos.z).project(this.camera);
    return v.z < 1 && Math.abs(v.x) < 0.95 && Math.abs(v.y) < 0.95 && !this.world.blocked(this.player.pos, a.pos, this.player.height, a.height);
  }

  /** Continuação do apito depois de uma pausa. */
  resumeSound() { if (this.whistling) sfx.whistleStart(0.4); }

  /** "Soninho" de quem foi derrotado. */
  snooze(a, dt) {
    a.zz = (a.zz ?? 0) - dt;
    if (a.dead && a.zz <= 0) {
      a.zz = 0.35;
      this.effects.emit(this.look.set(a.pos.x, a.pos.y + 0.8, a.pos.z), 0xb9d4ff, { speed: 0.6, up: 1.4, g: -1, size: 1.3, life: 1 });
    }
  }

  dispose() {
    for (const a of this.actors()) a.dispose();
    this.quake.dispose();
    this.lamps.dispose(); this.darts.dispose(); this.effects.dispose(); this.weather.dispose(); this.world.dispose();
  }
}

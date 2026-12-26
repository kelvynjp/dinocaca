// Modo humano: caçar dinossauros com a ajuda de bots.
import * as THREE from '../../vendor/three.module.js';
import { WEAPONS, STAGES, ALLY, HUMAN, PREY, WHISTLE, VETERAN_BONUS, MATCH_SECONDS } from '../config.js';
import * as R from '../rules.js';
import { Match } from './match.js';
import { Dino, Human } from '../entities.js';
import { PreyBrain, AllyBrain, aimAt } from '../ai.js';
import { heightAt } from '../world.js';
import { sfx } from '../audio.js';

const ALLY_COLORS = [0x3d6f8e, 0x7a4e8a, 0x3f7d5b, 0x9a7a2e, 0x8a3f4e];

export class HumanMode extends Match {
  constructor(ctx) {
    super(ctx);
    this.kind = 'human';
    this.weapon = WEAPONS.find((w) => w.id === this.save.weapon);
    this.player = new Human(this.scene, this.world.spawn(), { shirt: 0xd2552f, hat: 0xe3c27a, dart: this.weapon.color });
    this.player.lockYaw = true;
    this.camPitch = 0.16;
    this.allies = [];
    this.prey = [];
    this.respawns = [];
    this.score = new R.HuntScore();
    this.pack = null; // adultos reunidos contra um caçador: { target, left }
    this.call = null; // apito em andamento: { target, left }
    this.ready = null; // dinossauro visto por tempo suficiente
    this.aim = new THREE.Vector3();
    this.#allies();
    this.#prey();
    this.ui.toast('Procure os dinossauros. Veja um por 5s para apitar e abrir o mapa.');
  }

  actors() { return [this.player, ...this.allies.map((b) => b.a), ...this.prey.map((b) => b.a)]; }

  #allies() {
    const want = R.allyCount(this.kills);
    while (this.allies.length < want) {
      const i = this.allies.length, p = this.player.pos.clone();
      p.x += Math.cos(i * 1.7) * 3.5; p.z += Math.sin(i * 1.7) * 3.5;
      this.world.collide(p, 0.5);
      this.allies.push(new AllyBrain(new Human(this.scene, p, { shirt: ALLY_COLORS[i], hat: 0x8c8a6a }), i));
    }
  }

  /** Aviso de que um dinossauro acabou de virar adulto: a tela treme e escurece. */
  #terror(a) {
    this.shake = 1.2 + a.sizeScale * 0.3;
    this.ui.fear();
    this.ui.toast(`Um ${a.spec.name} adulto está à solta...`);
  }

  /** Dinossauros crescem durante a caçada; perto de um adulto, o coração dispara. */
  #dread(dt) {
    let nd = 70;
    for (const b of this.prey) {
      const a = b.a;
      if (a.dead) continue;
      b.age = Math.min(MATCH_SECONDS, b.age + dt * R.growthRate(a.moving));
      if (a.setAge(b.age) && R.canAttack(a.stage)) { b.matured(); this.#terror(a); }
      if (R.canAttack(a.stage) && a.distTo(this.player) < nd) nd = a.distTo(this.player);
    }
    this.nextBeat = (this.nextBeat ?? 0) - dt;
    if (this.over) return;
    if (nd < 26 && this.nextBeat <= 0) { this.nextBeat = 0.42 + nd / 40; sfx.heartbeat(1 - nd / 34); }
  }

  #prey() {
    const want = Math.min(PREY.max, PREY.start + Math.floor(this.kills / PREY.killsPerExtra));
    while (this.prey.length + this.respawns.length < want) {
      const spec = R.pickPrey(this.kills), r = Math.random();
      const stage = r < 0.2 ? 1 : r < 0.5 ? 2 : r < 0.88 ? 3 : 4;
      this.prey.push(new PreyBrain(new Dino(this.scene, spec, this.world.spawn(this.player.pos, 28, 70), STAGES[stage].start, spec.huntHp)));
      const b = this.prey.at(-1);
      b.sight = new R.SightTimer();
      b.age = Math.min(MATCH_SECONDS, STAGES[stage].start + Math.random() * 40);
      b.a.setAge(b.age);
      if (R.canAttack(b.a.stage)) this.#terror(b.a);
    }
  }

  /** Alvo mais próximo do centro da tela, dentro de um cone. */
  #target(maxAngle, range = 48) {
    const dir = this.camera.getWorldDirection(new THREE.Vector3()), v = new THREE.Vector3();
    let best = null, ba = maxAngle;
    for (const { a } of this.prey) {
      if (a.dead || a.distTo(this.player) > range) continue;
      v.set(a.pos.x, a.pos.y + a.height * 0.55, a.pos.z).sub(this.camera.position);
      // Dinossauros próximos ocupam mais a tela, então contam como mais centrais.
      const ang = Math.max(0, dir.angleTo(v) - Math.atan(a.radius / v.length()));
      if (ang < ba && !this.world.blocked(this.player.pos, a.pos, this.player.height, a.height)) { ba = ang; best = a; }
    }
    return best;
  }

  /** Mesma regra dos caçadores: 5s vendo um dinossauro na tela liberam o apito. */
  #watch(dt, cmd) {
    const p = this.player;
    if (this.call && ((this.call.left -= dt) <= 0 || this.call.target.dead)) { this.call = null; sfx.whistleStop(); }
    this.ready = null;
    for (const b of this.prey) {
      const a = b.a;
      b.sight.update(dt, !this.call && this.sees(a));
      if (b.sight.ready && (!this.ready || a === this.locked || (this.ready !== this.locked && a.distTo(p) < this.ready.distTo(p)))) this.ready = a;
    }
    if (!cmd.whistle || this.over) return;
    cmd.whistle = false;
    if (this.call) return;
    if (!this.ready) { this.ui.toast('Para apitar, olhe para um dinossauro por 5 segundos.'); return; }
    this.call = { target: this.ready, left: WHISTLE.duration };
    for (const b of this.prey) b.sight.reset();
    this.ready = null;
    sfx.whistleStart();
    this.ui.toast(`Apito! O grupo vai atrás do ${this.call.target.spec.name}.`);
  }

  act(dt, cmd) {
    const p = this.player, w = this.weapon;
    p.lampPitch = this.camPitch - 0.12;
    p.turnTo(this.camYaw, dt, 16);
    this.#watch(dt, cmd);
    this.locked = this.#target(this.touch() ? 0.2 : 0.045);
    if (!cmd.attack || p.cooldown > 0 || p.dead) return;
    p.cooldown = w.cooldown;
    p.yaw = this.camYaw;
    p.model.recoil = 1;
    sfx.dart();
    const from = p.muzzle();
    let dir;
    if (this.locked) dir = aimAt(from, this.locked, w.speed, 0);
    else {
      // Sem alvo: o dardo vai até onde a mira aponta.
      const cam = this.camera.position, look = this.camera.getWorldDirection(new THREE.Vector3());
      this.aim.copy(cam);
      for (let i = 0; i < 50; i++) { this.aim.add(look); if (i > 8 && this.aim.y < heightAt(this.aim.x, this.aim.z)) break; }
      dir = this.aim.clone().sub(from);
    }
    const target = w.homing ? this.locked ?? this.#target(0.45) : null;
    this.darts.fire({ from, dir, speed: w.speed, damage: w.damage, color: w.color, homing: w.homing && !!target, target, owner: p });
  }

  simulate(dt) {
    const p = this.player, humans = [p, ...this.allies.map((b) => b.a)], dinos = this.prey.map((b) => b.a);
    if (p.sinceHit > 5 && !p.dead) p.hp = Math.min(p.maxHp, p.hp + 3 * dt);

    this.#dread(dt);
    if (!this.over) {
      const gain = this.score.tick(dt);
      if (gain) {
        sfx.evolve();
        this.ui.stageUp(`+${gain.toLocaleString('pt-BR')} XP`, `${this.score.bonuses * VETERAN_BONUS.every}s como Veterano: XP multiplicado por ${VETERAN_BONUS.mult}!`);
      }
    }
    if (this.pack && ((this.pack.left -= dt) <= 0 || this.pack.target.dead)) this.pack = null;
    const pg = {
      humans, world: this.world, darts: this.darts, pack: this.pack,
      // Mesma regra do apito: o adulto que vê um caçador por 5s chama os outros adultos.
      gather: (who, target) => {
        const others = this.prey.filter((b) => b.a !== who && !b.a.dead && R.canAttack(b.a.stage));
        if (!others.length || this.over) return false;
        this.pack = pg.pack = { target, left: WHISTLE.duration };
        this.ui.toast(target === p ? 'Os dinossauros adultos se uniram contra você!' : 'Os dinossauros adultos se uniram contra o seu grupo!');
        this.shake = 1.5;
        return true;
      },
      onBite: (d) => {
        const hit = d.bite(humans, 9 + d.spec.bite * 0.16);
        if (!hit) return;
        this.effects.burst(hit.pos.clone().setY(hit.pos.y + 1), 0xffe08a, 8, { speed: 4, up: 4 });
        if (hit === p && !this.over) {
          this.shake = 1; this.ui.hurt(); sfx.hurt();
          if (p.dead) { this.ui.toast('Você foi derrotado...'); this.finish(false); }
        }
      },
    };
    for (const b of this.prey) { b.update(dt, pg); b.a.tick(dt); this.snooze(b.a, dt); }

    const ag = {
      prey: dinos, leader: p, world: this.world, called: this.call?.target ?? null,
      shoot: (a, t) => {
        const from = a.muzzle();
        a.model.recoil = 1;
        sfx.dart(0.35);
        this.darts.fire({ from, dir: aimAt(from, t, 30, 0.05), speed: 30, damage: ALLY.damage, color: 0x9be7ff, homing: false, owner: a });
      },
    };
    for (const b of this.allies) {
      b.update(dt, ag);
      b.a.model.setLamp(this.lampLevel);
      b.a.tick(dt);
      this.snooze(b.a, dt);
      if (b.a.deadFor > HUMAN.respawn) Object.assign(b.a, { dead: false, deadFor: 0, sleep: 0, hp: b.a.maxHp, invulnerable: 2 }); // acorda
    }

    this.darts.update(dt, () => dinos, (d, v) => {
      if (this.over || !v.hurt(R.dartDamage(d.damage, v.stage, 'prey'))) return;
      this.effects.burst(d.pos, d.color, 7);
      if (d.owner === p) { sfx.hit(); this.ui.hitmark(v.dead); }
      if (!v.dead) return;
      const before = R.allyCount(this.kills), gain = this.score.kill(v.spec, v.stage, d.owner === p);
      this.kills = this.score.kills;
      sfx.sleep();
      this.ui.toast(`${v.spec.name}${R.canAttack(v.stage) ? ' adulto' : ''} adormeceu! +${gain.toLocaleString('pt-BR')} XP${d.owner === p ? '' : ' (bot)'}`);
      if (this.kills === VETERAN_BONUS.kills) {
        sfx.evolve();
        this.ui.stageUp('Veterano', `A cada ${VETERAN_BONUS.every}s vivo, seu XP dobra!`);
      }
      if (R.allyCount(this.kills) > before) { this.#allies(); this.ui.toast('Um novo caçador entrou no grupo!'); }
    });
    this.prey = this.prey.filter((b) => { if (b.a.deadFor < 4) return true; b.a.dispose(); this.respawns.push(PREY.respawn); return false; });
    this.respawns = this.respawns.map((t) => t - dt).filter((t) => t > 0);
    this.#prey();
    p.model.setLamp(this.lampLevel * 0.25);
    this.lamps.update(humans, this.lampLevel, p);
    p.tick(dt);
    this.snooze(p, dt);
  }

  get whistling() { return !!this.call && !this.over; }

  frame(dt) { this.updateCamera(dt, { dist: 4.2, height: 1.75, shoulder: 0.85 }); }

  get xp() { return this.score.xp; }

  hud() {
    const p = this.player, t = this.locked;
    return {
      time: this.time, xp: this.xp, hp: p.hp, maxHp: p.maxHp, stamina: p.stamina, refill: this.refill.left, canAttack: true, canCall: true,
      status: t && !t.dead ? [`${t.spec.name} ${STAGES[t.stage].name.toLowerCase()} · ${Math.ceil(t.hp)}/${t.maxHp}`, 'bad'] : [this.weapon.name, ''],
      whistle: this.call ? { text: `📣 Grupo chamado: ${Math.ceil(this.call.left)}s`, fill: this.call.left / WHISTLE.duration, on: false }
        : this.ready ? { text: `📣 ${this.touch() ? 'Toque em Apito' : 'Aperte F'} para chamar o grupo`, fill: 1, on: true } : null,
      locked: !!t && !t.dead, info: `🦖 ${this.kills}   🤠 ${this.allies.length}/${ALLY.max}   ${!this.score.veteran ? `Veterano ${this.kills}/${VETERAN_BONUS.kills}` : this.score.nextBonus === null ? `XP x${this.score.factor}` : `XP x${VETERAN_BONUS.mult} em ${Math.ceil(this.score.nextBonus)}s`}`,
      radar: this.call ? [...this.prey.filter((b) => !b.a.dead).map((b) => [b.a.pos, 'dino', R.canAttack(b.a.stage) ? '#ff6a5c' : '#ffc46b']), ...this.allies.filter((b) => !b.a.dead).map((b) => [b.a.pos, 'human', '#7fd1ff'])] : null,
    };
  }

  result() {
    const s = !!this.over?.survived, defeated = !!this.over && !s;
    return {
      mode: 'human', win: s, xp: this.score.payout(defeated), title: s ? 'Fim da caçada!' : 'Os dinossauros venceram',
      rows: [['Arma', this.weapon.name], ['Tempo de caçada', this.ui.clock(this.time)], ['Dinossauros derrotados', this.kills], ['Bots no grupo', this.allies.length], ['Bônus de Veterano', this.score.bonuses ? `XP x${this.score.factor}` : 'Nenhum'],
        ...(defeated ? [['XP perdido', this.xp.toLocaleString('pt-BR')]] : [])],
    };
  }
}

// Modo dinossauro: fugir, crescer e, quando adulto, contra-atacar.
import { DINOS, STAGES, HUMAN, WEAPONS, WHISTLE, MEAT, FRUITS, PACK, ADULT_BONUS, MATCH_SECONDS } from '../config.js';
import * as R from '../rules.js';
import { Match } from './match.js';
import { Dino, Human } from '../entities.js';
import { HunterBrain, PackBrain, aimAt } from '../ai.js';
import { buildEgg, buildMeat, buildFruit } from '../models.js';
import { heightAt } from '../world.js';
import { sfx } from '../audio.js';

const HOMING = WEAPONS.find((w) => w.id === 'perseguidor');
const HATS = [0xb89b5e, 0x5f7046, 0x8c4a32, 0x4d5a68];

const between = ([a, b]) => a + Math.random() * (b - a);

export class DinoMode extends Match {
  constructor(ctx) {
    super(ctx);
    this.kind = 'dino';
    this.spec = DINOS.find((d) => d.id === this.save.dino);
    this.player = new Dino(this.scene, this.spec, this.world.spawn(), 0);
    this.player.invulnerable = 3;
    this.egg = buildEgg();
    this.egg.root.position.copy(this.player.pos);
    this.egg.root.scale.setScalar(Math.max(0.42, this.player.sizeScale * 0.95));
    this.scene.add(this.egg.root);
    this.hunters = [];
    this.respawns = [];
    this.hidden = false;
    this.age = 0; // avança com o tempo e com a comida
    this.alert = null; // apito em andamento: { pos, left }
    this.score = new R.DinoScore(this.spec);
    this.call = null; // chamado em andamento: { target, left }
    this.ready = null; // caçador visto por tempo suficiente
    this.pack = [];
    this.meats = [];
    this.nextMeat = between(MEAT.first);
    this.#refill();
    this.ui.toast('Você nasceu! Fuja dos humanos.');
  }

  actors() { return [this.player, ...this.hunters.map((h) => h.a), ...this.pack.map((b) => b.a), { dispose: () => { this.egg.dispose(); this.meats.forEach((m) => m.model.dispose()); } }]; }

  #refill() {
    const want = R.hunterCount(this.spec, this.player.stage);
    while (this.hunters.length + this.respawns.length < want) this.#spawn();
  }

  #spawn() {
    const a = new Human(this.scene, this.world.spawn(this.player.pos, 38), {
      shirt: [0x9c5a33, 0x59673c, 0x70543a, 0x3f5866][Math.floor(Math.random() * 4)], hat: HATS[Math.floor(Math.random() * 4)],
    });
    const h = new HunterBrain(a);
    h.watched = new R.SightTimer(); // há quanto tempo o jogador o vê
    this.hunters.push(h);
  }

  /** Comida rara, carne ou frutas conforme a espécie: aparece longe da vista e nunca entra no radar. */
  #food(dt) {
    const p = this.player;
    if ((this.nextMeat -= dt) <= 0) {
      this.nextMeat = between(MEAT.every);
      if (this.meats.length < MEAT.max) {
        const fruit = this.spec.herbivore ? FRUITS[Math.floor(Math.random() * FRUITS.length)] : null;
        const model = fruit ? buildFruit(fruit.id) : buildMeat(), pos = this.world.spawn(p.pos, MEAT.near, MEAT.far);
        model.root.position.set(pos.x, heightAt(pos.x, pos.z), pos.z);
        model.root.rotation.y = Math.random() * 6.28;
        model.root.scale.setScalar(1.25);
        this.scene.add(model.root);
        this.meats.push({ model, pos, name: fruit?.name ?? 'Carne', color: fruit?.color ?? 0x9c3a2e, left: MEAT.lasts });
      }
    }
    this.meats = this.meats.filter((m) => {
      m.left -= dt;
      m.model.root.position.y = heightAt(m.pos.x, m.pos.z);
      const eaten = !p.dead && !this.over && Math.hypot(m.pos.x - p.pos.x, m.pos.z - p.pos.z) < p.radius + 0.9;
      if (eaten) this.#eat(m);
      if (!eaten && m.left > 0) return true;
      m.model.root.removeFromParent();
      m.model.dispose();
      return false;
    });
  }

  #eat(m) {
    this.age = R.ageAfterMeal(this.age, MEAT.growth);
    this.player.model[this.spec.herbivore ? 'graze' : 'bite'] = 1;
    this.effects.burst(m.pos.clone().setY(m.pos.y + 0.4), m.color, 14, { speed: 3, up: 3 });
    this.ui.toast(`${m.name}! Você cresceu 5%`);
  }

  /** Espelho do apito: adulto que vê um caçador por 5s pode chamar outros adultos por 10s. */
  #watch(dt, cmd) {
    const p = this.player, adult = R.canAttack(p.stage);
    if (this.call && (this.call.left -= dt) <= 0) this.call = null;
    this.ready = null;
    for (const h of this.hunters) {
      h.watched.update(dt, adult && !this.call && this.sees(h.a));
      if (h.watched.ready && (!this.ready || h.a.distTo(p) < this.ready.distTo(p))) this.ready = h.a;
    }
    if (!cmd.whistle || this.over) return;
    cmd.whistle = false;
    if (this.call) return;
    if (!adult) { this.ui.toast('Só o adulto pode chamar o bando.'); return; }
    if (!this.ready) { this.ui.toast('Para chamar o bando, olhe para um caçador por 5 segundos.'); return; }
    this.call = { target: this.ready, left: WHISTLE.duration };
    this.ready = null;
    for (const h of this.hunters) h.watched.reset();
    for (let i = 0; i < PACK.size; i++) this.pack.push(new PackBrain(new Dino(this.scene, this.spec, this.world.spawn(p.pos, PACK.near, PACK.far), MATCH_SECONDS)));
    this.shake = 1;
    this.ui.toast('O bando atendeu ao seu chamado!');
  }

  /** Efeitos e XP de uma mordida, do jogador ou do bando. */
  #bitten(hit) {
    this.effects.burst(hit.pos.clone().setY(hit.pos.y + 1), 0xffe08a, 10, { speed: 5, up: 4 });
    if (!hit.dead) { sfx.hit(); return; }
    this.kills++;
    if (!this.over) this.score.kill();
    sfx.sleep();
    this.ui.toast(`Caçador derrotado! +${this.score.killXp.toLocaleString('pt-BR')} XP`);
  }

  act(dt, cmd) {
    const p = this.player;
    this.#watch(dt, cmd);
    if (!cmd.attack || p.cooldown > 0 || p.dead) return;
    if (!R.canAttack(p.stage)) {
      p.cooldown = 1.5;
      this.ui.toast('Só o adulto consegue atacar. Continue fugindo!');
      return;
    }
    p.cooldown = 0.55;
    // Vira para o humano mais próximo para facilitar a mordida.
    const near = this.hunters.map((h) => h.a).filter((a) => !a.dead && a.distTo(p) < p.reach + 2).sort((a, b) => a.distTo(p) - b.distTo(p))[0];
    if (near) p.yaw = Math.atan2(near.pos.x - p.pos.x, near.pos.z - p.pos.z);
    const hit = p.bite(this.hunters.map((h) => h.a), this.spec.bite);
    if (!hit) return;
    this.shake = 0.6;
    this.#bitten(hit);
  }

  simulate(dt) {
    const p = this.player;
    this.#food(dt);
    if (!this.over) this.age = Math.min(MATCH_SECONDS, this.age + dt * R.growthRate(p.moving));
    if (!this.over && p.setAge(this.age)) {
      p.hp = Math.min(p.maxHp, p.hp + p.maxHp * 0.25);
      sfx.evolve();
      if (R.canAttack(p.stage)) this.shake = 2.5;
      this.effects.burst(p.pos.clone().setY(p.pos.y + p.height * 0.6), 0xffd166, 26, { speed: 7, up: 6, size: 1.6 });
      this.ui.stageUp(STAGES[p.stage].name, R.canAttack(p.stage) ? 'Ataque os humanos! Os dardos quase não fazem efeito.' : R.canHide(p.height) ? 'Você cresceu.' : 'Grande demais para os arbustos.');
      this.#refill();
    }
    if (!this.over) {
      const gain = this.score.tick(dt, R.canAttack(p.stage));
      if (gain) {
        sfx.evolve();
        this.ui.stageUp(`+${gain.toLocaleString('pt-BR')} XP`, `${this.score.bonuses * ADULT_BONUS.every}s vivo como adulto: XP multiplicado por ${ADULT_BONUS.mult}!`);
      }
    }
    if (p.sinceHit > 6 && !p.dead) p.hp = Math.min(p.maxHp, p.hp + p.maxHp * 0.02 * dt);
    this.hidden = R.canHide(p.height) && !this.running && p.dodgeT <= 0 && this.world.inBush(p.pos);

    if (this.alert && ((this.alert.left -= dt) <= 0 || p.dead)) { this.alert = null; sfx.whistleStop(); }
    const skill = R.hunterSkill(this.spec, p.stage);
    const g = {
      prey: p, hidden: this.hidden, skill, night: this.weather.night, world: this.world, alert: this.alert, pack: this.pack.map((b) => b.a),
      whistle: (who) => {
        if (this.over) return;
        this.alert = g.alert = { pos: p.pos.clone(), left: WHISTLE.duration };
        for (const h of this.hunters) h.sight.reset();
        sfx.whistleStart(Math.max(0.35, 1 - who.a.distTo(p) / 60));
        this.ui.toast('Apito! Todos os caçadores estão vindo.');
      },
      onSpotted: () => { if (!this.over) sfx.spotted(); },
      shoot: (a, homing) => {
        const from = a.muzzle(), speed = homing ? HOMING.speed : 27;
        a.model.recoil = 1;
        sfx.dart(0.7);
        this.darts.fire({ from, dir: aimAt(from, p, speed, skill.spread, 0.8), speed, damage: skill.damage, color: homing ? HOMING.color : 0xffd166, homing, target: p, owner: a });
      },
    };
    for (const h of this.hunters) {
      h.update(dt, g);
      h.a.model.setLamp(this.lampLevel);
      h.a.tick(dt);
      this.snooze(h.a, dt);
    }
    const pg = {
      active: !!this.call && !this.over, target: this.call?.target, hunters: this.hunters.map((h) => h.a), home: p.pos, world: this.world,
      onBite: (d) => { const hit = d.bite(pg.hunters, this.spec.bite); if (hit) this.#bitten(hit); },
    };
    for (const b of this.pack) { b.update(dt, pg); b.a.tick(dt); this.snooze(b.a, dt); }
    this.pack = this.pack.filter((b) => {
      if (b.leaving < PACK.leave && b.a.deadFor < 4) return true;
      b.a.dispose();
      return false;
    });
    this.hunters = this.hunters.filter((h) => {
      if (h.a.deadFor < 4) return true;
      h.a.dispose();
      this.respawns.push(HUMAN.respawn - 4);
      return false;
    });
    this.respawns = this.respawns.map((t) => t - dt).filter((t) => { if (t > 0) return true; this.#spawn(); return false; });
    this.lamps.update(this.hunters.map((h) => h.a), this.lampLevel, p);
    this.sighted = Math.max(0, ...this.hunters.map((h) => (h.a.dead ? 0 : h.sight.seen)));
    this.chased = this.hunters.some((h) => h.state === 'caça' && !h.a.dead);

    this.darts.update(dt, () => [p, ...this.pack.map((b) => b.a)], (d, v) => {
      if (v !== p) { v.hurt(R.dartDamage(d.damage, v.stage)); return; }
      if (this.over || !p.hurt(R.dartDamage(d.damage, p.stage))) return;
      this.shake = 1;
      this.ui.hurt();
      sfx.hurt();
      this.effects.burst(d.pos, d.color, 8);
      if (p.dead) { sfx.sleep(); this.ui.toast('Você adormeceu...'); this.finish(false); }
    });
    p.tick(dt);
    this.snooze(p, dt);
  }

  get whistling() { return !!this.alert && !this.over; }

  frame(dt) {
    const h = this.player.sizeScale;
    this.updateCamera(dt, { dist: 1.25 + h * 1.95, height: 0.22 + h * 0.8 });
  }

  finish(survived) {
    if (survived && !this.over) this.score.survive();
    super.finish(survived);
  }

  get xp() { return this.score.xp; }

  hud() {
    const p = this.player;
    return {
      time: this.time, xp: this.xp, hp: p.hp, maxHp: p.maxHp, stamina: p.stamina, refill: this.refill.left,
      evolution: R.evolutionProgress(this.age), stage: p.stage, canAttack: R.canAttack(p.stage),
      status: this.alert ? [`📣 Alerta geral! ${Math.ceil(this.alert.left)}s`, 'bad'] : this.hidden ? ['🌿 Escondido', 'ok'] : this.sighted > 0 ? [`👁 Te viram! Apito em ${Math.max(1, Math.ceil(WHISTLE.seconds - this.sighted))}s`, 'bad'] : this.chased ? ['Estão te procurando', 'warn'] : ['Ninguém te viu', ''],
      homing: this.darts.homingAt(p).length > 0, info: `💤 ${this.kills}${R.canAttack(p.stage) ? `   XP x${ADULT_BONUS.mult} em ${Math.ceil(this.score.nextBonus)}s` : ''}`,
      canCall: R.canAttack(p.stage),
      whistle: this.call ? { text: `🦖 Bando chamado: ${Math.ceil(this.call.left)}s`, fill: this.call.left / WHISTLE.duration, on: false }
        : this.ready ? { text: `🦖 ${this.touch() ? 'Toque em Chamar' : 'Aperte F'} para chamar o bando`, fill: 1, on: true } : null,
      // O minimapa só existe enquanto um apito ou um chamado está valendo.
      radar: this.alert || this.call ? [...this.pack.map((b) => [b.a.pos, 'dino', '#7fd1ff']), ...this.hunters.filter((h) => !h.a.dead).map((h) => [h.a.pos, 'human', h.state === 'caça' ? '#ff6a5c' : '#ffc46b'])] : null,
    };
  }

  result() {
    const s = this.over?.survived, defeated = !!this.over && !s;
    return {
      mode: 'dino', win: !!s, xp: this.score.payout(defeated), title: s ? 'Você sobreviveu!' : 'O dardo te pegou',
      rows: [['Dinossauro', `${this.spec.name} (${this.spec.mult.toLocaleString('pt-BR')}x)`], ['Tempo de fuga', this.ui.clock(this.time)], ['Fase alcançada', STAGES[this.player.stage].name], ['Caçadores derrotados', this.kills], ['Bônus de adulto', this.score.bonuses ? `XP x${this.score.factor}` : 'Nenhum'],
        ...(defeated ? [['XP perdido', this.xp.toLocaleString('pt-BR')]] : [])],
    };
  }
}

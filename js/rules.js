// Regras puras do jogo: sem Three.js e sem DOM, para poderem ser testadas.
import { STAGES, DINOS, WEAPONS, XP, ALLY, PREY, WHISTLE, STAMINA, MATCH_SECONDS, ADULT_STAGE, ADULT_DART, GROWTH, ADULT_BONUS, VETERAN_BONUS, ADULT_PREY_MULT, HIDE_HEIGHT } from './config.js';

export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;

export function stageIndexAt(t) {
  let i = 0;
  while (i + 1 < STAGES.length && t >= STAGES[i + 1].start) i++;
  return i;
}

export function scaleAt(t) {
  const i = stageIndexAt(t);
  const next = STAGES[i + 1];
  if (!next) return STAGES[i].scale;
  return lerp(STAGES[i].scale, next.scale, (t - STAGES[i].start) / (next.start - STAGES[i].start));
}

/** 0..1 ao longo da barra, em que cada fase ocupa uma fatia igual. */
export function evolutionProgress(t) {
  const i = stageIndexAt(t);
  const end = STAGES[i + 1]?.start ?? MATCH_SECONDS;
  return clamp((i + (t - STAGES[i].start) / (end - STAGES[i].start)) / STAGES.length, 0, 1);
}

/** Inverso de evolutionProgress: idade correspondente a um ponto da barra. */
export function ageAtProgress(p) {
  const x = clamp(p, 0, 1) * STAGES.length, i = Math.min(STAGES.length - 1, Math.floor(x));
  return lerp(STAGES[i].start, STAGES[i + 1]?.start ?? MATCH_SECONDS, x - i);
}

/** Idade depois de comer: avança uma fração da barra. */
export const ageAfterMeal = (age, growth) => ageAtProgress(evolutionProgress(age) + growth);

/** Recarga do fôlego: conta a partir do primeiro uso e devolve tudo de uma vez. */
export class StaminaRefill {
  constructor() { this.left = 0; } // 0: cheio, nada a recarregar
  update(dt, stamina) {
    if (stamina >= STAMINA.max) { this.left = 0; return stamina; }
    if (this.left <= 0) this.left = STAMINA.refillSeconds;
    this.left -= dt;
    if (this.left > 0) return stamina;
    this.left = 0;
    return STAMINA.max;
  }
}

/** Tempo contínuo de visão; zera se o alvo ficar oculto além da tolerância. */
export class SightTimer {
  constructor() { this.seen = 0; this.gap = 0; }
  update(dt, visible) {
    if (visible) { this.seen += dt; this.gap = 0; }
    else if ((this.gap += dt) > WHISTLE.grace) this.seen = 0;
  }
  reset() { this.seen = 0; }
  get ready() { return this.seen >= WHISTLE.seconds; }
}

export const canAttack = (stage) => stage >= ADULT_STAGE;
/** Efeito real de um dardo no dinossauro. */
export const dartDamage = (damage, stage, who = 'player') => damage * (stage >= ADULT_STAGE ? ADULT_DART[who] : 1);
export const canHide = (height) => height <= HIDE_HEIGHT;

/** Altura em metros ao longo do crescimento; o recém-nascido tem um mínimo visível na grama. */
export function heightAtAge(dino, age) {
  const birth = Math.max(dino.size * 0.15, Math.min(dino.size * 0.45, 0.35));
  return lerp(birth, dino.size, (scaleAt(age) - STAGES[0].scale) / (1 - STAGES[0].scale));
}

/** Placar com bônus: enquanto ativo, multiplica todo o XP da partida a cada `every` segundos. */
class Score {
  constructor(bonus) { this.bonus = bonus; this.total = 0; this.activeFor = 0; this.bonuses = 0; }
  get xp() { return Math.floor(this.total + 1e-6); }
  get factor() { return this.bonus.mult ** this.bonuses; }
  /** Derrotado perde o XP da partida; o saldo guardado não muda. */
  payout(defeated) { return defeated ? 0 : this.xp; }
  /** Segundos até o próximo bônus; null se já chegou ao limite. */
  get nextBonus() { return this.bonuses >= this.bonus.max ? null : (this.bonuses + 1) * this.bonus.every - this.activeFor; }

  /** Devolve quanto o bônus rendeu neste passo (0 na maioria das vezes). */
  advance(dt, active) {
    if (!active || this.nextBonus === null) return 0;
    this.activeFor += dt;
    if (this.nextBonus > 1e-6) return 0;
    this.bonuses++;
    const before = this.xp;
    this.total *= this.bonus.mult;
    return this.xp - before;
  }
}

/** Dinossauro: tempo, sobrevivência e caçadores derrotados usam o multiplicador da espécie. */
export class DinoScore extends Score {
  constructor(dino) { super(ADULT_BONUS); this.dino = dino; }
  tick(dt, adult) {
    this.total += dt * XP.perSecond * this.dino.mult;
    return this.advance(dt, adult);
  }
  /** Cada caçador vale mais para as espécies mais caras. */
  get killXp() { return Math.round(XP.perHuman * this.dino.mult); }
  kill() { this.total += this.killXp; }
  survive() { this.total += XP.survive * this.dino.mult; }
}

/** Caçador: XP por dinossauro; vira Veterano depois de VETERAN_BONUS.kills derrotas do grupo. */
export class HuntScore extends Score {
  constructor() { super(VETERAN_BONUS); this.kills = 0; }
  get veteran() { return this.kills >= VETERAN_BONUS.kills; }
  tick(dt) { return this.advance(dt, this.veteran); }
  /** Devolve o XP ganho. */
  kill(dino, stage, byPlayer) {
    const gain = huntXp(dino, stage, byPlayer);
    this.kills++;
    this.total += gain;
    return gain;
  }
}

export const growthRate = (moving) => (moving ? GROWTH.moving : GROWTH.still);

export function huntXp(dino, stage, byPlayer) {
  return Math.round(dino.huntXp * (stage >= ADULT_STAGE ? ADULT_PREY_MULT : 1) * (byPlayer ? 1 : XP.botKillShare));
}

export function allyCount(kills) {
  return Math.min(ALLY.max, ALLY.start + Math.floor(kills / ALLY.killsPerBot));
}

export function hunterCount(dino, stage) {
  const [a, b] = dino.humans;
  return Math.round(lerp(a, b, stage / (STAGES.length - 1)));
}

/** Habilidade dos caçadores: sobe com a espécie e com a fase. */
export function hunterSkill(dino, stage) {
  const d = clamp(dino.difficulty * 0.6 + (stage / (STAGES.length - 1)) * 0.4, 0, 1);
  return {
    vision: lerp(20, 38, d),
    speed: lerp(6.2, 9.0, d),
    spread: lerp(0.16, 0.035, d),
    cooldown: lerp(3.0, 1.3, d),
    damage: lerp(8, 15, d),
    homingChance: dino.homing && stage >= 2 ? lerp(0.1, 0.35, d) : 0,
  };
}

/** Espécie que surge no modo humano: as maiores aparecem com o avanço da caçada. */
export function pickPrey(kills, rnd = Math.random) {
  const top = Math.min(DINOS.length - 1, 1 + Math.floor(kills / PREY.killsPerTier));
  return DINOS[Math.min(top, Math.floor(Math.pow(rnd(), 0.8) * (top + 1)))];
}

/** Compra um item sem alterar o save recebido. */
export function buy(save, kind, id) {
  const item = (kind === 'dinos' ? DINOS : WEAPONS).find((x) => x.id === id);
  if (!item) return { ok: false, reason: 'inexistente', save };
  if (save[kind].includes(id)) return { ok: false, reason: 'ja-tem', save };
  if (save.xp < item.price) return { ok: false, reason: 'sem-xp', save };
  return { ok: true, save: { ...save, xp: save.xp - item.price, [kind]: [...save[kind], id] } };
}

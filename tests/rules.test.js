import test from 'node:test';
import assert from 'node:assert/strict';
import { DINOS, WEAPONS, STAGES } from '../js/config.js';
import * as R from '../js/rules.js';
import * as T from '../js/terrain.js';
import { DAY_SECONDS, MUD, QUAKE } from '../js/config.js';
import { parseSave, defaults } from '../js/save.js';

const dino = (id) => DINOS.find((d) => d.id === id);

test('fases mudam exatamente nos limites', () => {
  for (const [t, i] of [[0, 0], [29.9, 0], [30, 1], [89.9, 1], [90, 2], [160, 3], [229.9, 3], [230, 4], [300, 4]]) {
    assert.equal(R.stageIndexAt(t), i, `t=${t}`);
  }
});

test('crescimento é contínuo e nunca diminui', () => {
  let last = 0;
  for (let t = 0; t <= 300; t += 0.5) {
    const s = R.scaleAt(t);
    assert.ok(s >= last && s - last < 0.02 || t === 0);
    last = s;
  }
  assert.equal(last, 1);
  assert.equal(R.evolutionProgress(0), 0);
  assert.equal(R.evolutionProgress(300), 1);
});

test('só adulto ataca; esconder depende da altura real', () => {
  assert.deepEqual(STAGES.map((_, i) => R.canAttack(i)), [false, false, false, false, true]);
  assert.ok(R.canHide(R.heightAtAge(dino('velociraptor'), 300)), 'velociraptor adulto cabe');
  assert.ok(R.canHide(R.heightAtAge(dino('trex'), 0)), 'filhote de T-Rex cabe');
  assert.ok(!R.canHide(R.heightAtAge(dino('trex'), 90)), 'T-Rex juvenil não cabe');
  for (const d of DINOS) assert.ok(Math.abs(R.heightAtAge(d, 300) - d.size) < 1e-9);
});

test('XP do dinossauro: tempo, humanos e sobrevivência', () => {
  const s = new R.DinoScore(dino('trex'));
  for (let i = 0; i < 100; i++) assert.equal(s.tick(1, false), 0);
  assert.equal(s.xp, 80); // 100s x 0,2 x 4
  s.kill();
  assert.equal(s.xp, 2080, 'caçador vale 500 x 4 com o T-Rex');
  s.survive();
  assert.equal(s.xp, 2160);
});

test('adulto: XP total x2 a cada 30s, informando o ganho', () => {
  const s = new R.DinoScore(dino('compsognato'));
  s.kill();
  const gains = [];
  for (let i = 1; i <= 65; i++) { const g = s.tick(1, true); if (g) gains.push([i, g]); }
  assert.deepEqual(gains, [[30, 506], [60, 1018]]); // 506 -> 1012 -> (1012+6) x2
  assert.equal(s.xp, 2037);
  assert.equal(s.factor, 4);
  assert.equal(s.nextBonus, 25);
});

test('caçador vira Veterano com 8 derrotas e dobra o XP até 3 vezes', () => {
  const s = new R.HuntScore();
  for (let i = 0; i < 7; i++) s.kill(dino('compsognato'), 2, true);
  for (let i = 0; i < 100; i++) assert.equal(s.tick(1), 0, 'antes de Veterano não há bônus');
  s.kill(dino('compsognato'), 2, true);
  assert.equal(s.xp, 800);
  const gains = [];
  for (let i = 1; i <= 200; i++) { const g = s.tick(1); if (g) gains.push([i, g]); }
  assert.deepEqual(gains, [[30, 800], [60, 1600], [90, 3200]]);
  assert.equal(s.nextBonus, null);
});

test('parado cresce na metade da velocidade', () => {
  assert.equal(R.growthRate(true), 1);
  assert.equal(R.growthRate(false), 0.5);
});

test('XP de caça: adulto vale o dobro e bot rende 25%', () => {
  assert.equal(R.huntXp(dino('giganotossauro'), 3, true), 1600);
  assert.equal(R.huntXp(dino('giganotossauro'), 4, true), 3200);
  assert.equal(R.huntXp(dino('giganotossauro'), 4, false), 800);
});

test('bots aliados crescem até 5', () => {
  assert.deepEqual([0, 1, 2, 4, 6, 8, 10, 100].map(R.allyCount), [1, 1, 2, 3, 4, 5, 5, 5]);
});

test('dificuldade cresce com a espécie e a fase', () => {
  for (let i = 1; i < DINOS.length; i++) {
    assert.ok(R.hunterSkill(DINOS[i], 0).vision > R.hunterSkill(DINOS[i - 1], 0).vision);
    assert.ok(R.hunterCount(DINOS[i], 4) >= R.hunterCount(DINOS[i - 1], 4));
  }
  assert.ok(R.hunterSkill(DINOS[0], 4).cooldown < R.hunterSkill(DINOS[0], 0).cooldown);
  assert.equal(R.hunterSkill(dino('carnotauro'), 4).homingChance, 0);
  assert.equal(R.hunterSkill(dino('trex'), 1).homingChance, 0, 'filhotes são poupados');
  assert.ok(R.hunterSkill(dino('trex'), 2).homingChance > 0);
});

test('presas: sempre uma espécie válida', () => {
  for (const k of [0, 5, 50]) for (const r of [0, 0.5, 0.999999]) assert.ok(DINOS.includes(R.pickPrey(k, () => r)));
  assert.ok(DINOS.indexOf(R.pickPrey(0, () => 0.999)) <= 1);
});

test('compra: saldo, repetição e id inválido', () => {
  const s = { ...defaults(), xp: 10000 };
  const ok = R.buy(s, 'dinos', 'velociraptor');
  assert.ok(ok.ok);
  assert.equal(ok.save.xp, 0);
  assert.ok(ok.save.dinos.includes('velociraptor'));
  assert.equal(s.xp, 10000, 'não altera o original');
  assert.equal(R.buy({ ...s, xp: 9999 }, 'dinos', 'velociraptor').reason, 'sem-xp');
  assert.equal(R.buy(ok.save, 'dinos', 'velociraptor').reason, 'ja-tem');
  assert.equal(R.buy(s, 'weapons', 'nada').reason, 'inexistente');
});

test('preços pedidos', () => {
  assert.deepEqual(DINOS.map((d) => d.price), [0, 10000, 25000, 50000, 75000, 100000, 150000, 200000, 250000, 400000, 500000, 1000000]);
  assert.deepEqual(WEAPONS.map((w) => w.price), [0, 50000, 100000, 500000, 1000000]);
});

test('save corrompido vira um save válido', () => {
  for (const bad of [null, '', '{', '42', 'null', '[]', '{"xp":-5}', '{"xp":"9","dinos":7}']) {
    assert.deepEqual(parseSave(bad), defaults(), String(bad));
  }
  const s = parseSave('{"xp":50,"dinos":["trex","falso"],"dino":"giganotossauro"}');
  assert.deepEqual(s.dinos, ['compsognato', 'trex']);
  assert.equal(s.dino, 'compsognato');
  const full = { ...defaults(), xp: 7, dinos: ['compsognato', 'trex'], dino: 'trex', sound: false };
  assert.deepEqual(parseSave(JSON.stringify(full)), full);
});

test('comida avança exatamente 5% da barra, em qualquer fase', () => {
  for (const age of [0, 29, 30, 100, 200, 235]) {
    const before = R.evolutionProgress(age), after = R.evolutionProgress(R.ageAfterMeal(age, 0.05));
    assert.ok(Math.abs(after - before - 0.05) < 1e-9, `idade ${age}`);
  }
  assert.equal(R.ageAfterMeal(299, 0.05), 300, 'não passa do máximo');
  for (let t = 0; t <= 300; t += 7) assert.ok(Math.abs(R.ageAtProgress(R.evolutionProgress(t)) - t) < 1e-6);
});

test('apito só depois de 5s vendo sem parar', () => {
  const s = new R.SightTimer();
  for (let i = 0; i < 49; i++) s.update(0.1, true);
  assert.equal(s.ready, false);
  s.update(0.3, false); // tronco na frente: tolerado
  s.update(0.11, true);
  assert.equal(s.ready, true);
  s.update(0.6, false);
  assert.equal(s.ready, false);
  assert.equal(s.seen, 0);
});

test('dardo no adulto: 1% no jogador, metade nas presas', () => {
  assert.deepEqual([0, 1, 2, 3].map((i) => R.dartDamage(20, i)), [20, 20, 20, 20]);
  assert.ok(Math.abs(R.dartDamage(20, 4) - 0.2) < 1e-9);
  assert.equal(R.dartDamage(20, 4, 'prey'), 10);
});

test('fôlego só volta, inteiro, 2 minutos depois do primeiro uso', () => {
  const r = new R.StaminaRefill();
  assert.equal(r.update(1, 100), 100);
  assert.equal(r.left, 0);
  let s = 40;
  for (let i = 0; i < 119; i++) s = r.update(1, s);
  assert.equal(s, 40, 'nada volta antes da hora');
  s = 10; // gastar mais não reinicia a contagem
  assert.equal(r.update(1, s), 100);
  assert.equal(r.left, 0);
});

test('derrotado perde o XP da partida, nos dois modos', () => {
  const h = new R.HuntScore();
  h.kill(dino('trex'), 4, true);
  assert.deepEqual([h.payout(true), h.payout(false)], [0, 1600]);
  const s = new R.DinoScore(dino('compsognato'));
  s.kill();
  assert.equal(s.payout(true), 0);
  assert.equal(s.payout(false), 500);
});

test('lama deixa lento, mas nunca prende', () => {
  for (const [x, z] of T.PUDDLES) {
    assert.ok(T.mudAt(x, z) > 0.99, 'o meio é lama');
    for (let a = 0; a < 6.28; a += 0.4) {
      const p = T.paceAt(x, z, Math.cos(a), Math.sin(a));
      assert.ok(p < 0.5 && p > MUD.slow * 0.9, `ritmo ${p}`);
    }
  }
  assert.equal(T.mudAt(0, 0), 0);
  // de qualquer ponto, o mais lento dos humanos sai da maior poça em poucos segundos
  assert.ok(Math.max(...T.PUDDLES.map((p) => p[2])) * 1.25 / (6 * MUD.slow) < 4);
});

test('morros: subir é mais lento que descer, poças ficam fora deles e o centro é plano', () => {
  for (const [x, z, r, h] of T.HILLS) {
    assert.ok(T.heightAt(x, z) > h - 3.1, 'há um morro');
    assert.ok(T.paceAt(x + r * 0.55, z, -1, 0) < T.paceAt(x + r * 0.55, z, 1, 0));
    for (const [px, pz, pr] of T.PUDDLES) assert.ok(Math.hypot(px - x, pz - z) > r + pr * 0.6, `poça ${px},${pz} no morro ${x},${z}`);
  }
  for (let a = 0; a < 6.28; a += 0.3) assert.ok(Math.hypot(...T.slopeAt(Math.cos(a) * 15, Math.sin(a) * 15)) < 0.3);
});

test('morro tapa a visão; gigantes aparecem por cima dos pequenos', () => {
  const [x, z, r] = T.HILLS[0], a = { x: x - r, z }, b = { x: x + r, z };
  assert.ok(T.hillBetween(a, b, 1.6, 1.6));
  assert.ok(!T.hillBetween({ x: 0, z: 0 }, { x: 8, z: 4 }, 1.6, 1.6));
});

test('fenda: abre, dá para sair de qualquer ponto e o terreno volta ao normal', () => {
  const at = (s, n) => n[Math.floor(s)], before = T.heightAt(0, 0);
  const nodes = Array.from({ length: QUAKE.nodes }, (_, i) => ({ x: (i / (QUAKE.nodes - 1) - 0.5) * QUAKE.length, z: i % 2 ? 2 : -2, w: QUAKE.width * Math.sqrt(Math.sin((i / (QUAKE.nodes - 1)) * Math.PI)) }));
  T.setFissure(nodes, 1);
  const mid = at(QUAKE.nodes / 2, nodes);
  assert.ok(T.fissureAt(mid.x, mid.z) > QUAKE.depth * 0.95);
  for (const n of nodes.slice(1, -1)) for (const side of [-1, 1]) {
    let z = n.z, t = 0;
    while (T.fissureAt(n.x, z) > 0.01 && t < 10) { z += side * 6 * T.paceAt(n.x, z, 0, side) / 30; t += 1 / 30; }
    assert.ok(t < 3, `saiu em ${t}s`);
  }
  T.setFissure(null);
  assert.equal(T.fissureAt(mid.x, mid.z), 0);
  assert.equal(T.heightAt(0, 0), before);
  assert.ok(QUAKE.start[1] + QUAKE.seconds <= DAY_SECONDS, 'termina antes de escurecer');
});

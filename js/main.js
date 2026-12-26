// Laço principal e troca de telas.
import * as THREE from '../vendor/three.module.js';
import { DINOS, WEAPONS } from './config.js';
import { buy } from './rules.js';
import { loadSave, storeSave } from './save.js';
import { World, heightAt } from './world.js';
import { buildHuman } from './models.js';
import { buildDino, loadDinos, hasDino } from './dinos.js';
import { Sky } from './sky.js';
import { Lens } from './lens.js';
import { Input } from './input.js';
import { UI } from './ui.js';
import { DinoMode } from './modes/dino.js';
import { HumanMode } from './modes/human.js';
import * as audio from './audio.js';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const SPEED = Math.min(20, Math.max(1, Number(params.get('speed')) || 1)); // só para testes
const MAX_STEP = 1 / 30;
const ORIGIN = new THREE.Vector3();

let save = loadSave();
let state = 'home', match = null, stage = null, shopKind = 'dinos', selected = null;

const renderer = new THREE.WebGLRenderer({ canvas: $('game'), antialias: devicePixelRatio < 2, powerPreference: 'high-performance' });
renderer.debug.checkShaderErrors = params.has('debug'); // conferir shaders trava a placa de vídeo
// Lanterna apagada ou fora do facho: pula a conta de luz em vez de somar zero.
THREE.ShaderChunk.lights_fragment_begin = THREE.ShaderChunk.lights_fragment_begin.replace(/(NUM_SPOT_LIGHTS > 0 \) && defined\( RE_Direct \)[\s\S]*?)(RE_Direct\( directLight)/, '$1if ( directLight.visible ) $2');
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
const camera = new THREE.PerspectiveCamera(62, 1, 0.1, 230);
const lens = new Lens();
const ui = new UI();
const input = new Input($('game'), () => pause());
input.setTouch(input.touch);
audio.setEnabled(save.sound);

// ---------- Qualidade automática ----------
const LEVELS = [
  { ratio: 1.5, rain: 1, shadow: 2048, grass: 1, lamps: 4, lens: true },
  { ratio: 1.25, rain: 0.8, shadow: 1024, grass: 0.6, lamps: 3, lens: true },
  { ratio: 1, rain: 0.6, shadow: 1024, grass: 0.3, lamps: 2, lens: true },
  { ratio: 0.85, rain: 0.4, shadow: 0, grass: 0.2, lamps: 2 },
  { ratio: 0.65, rain: 0.25, shadow: 0, grass: 0, lamps: 2 },
];
if (input.touch) for (const l of LEVELS) l.shadowEvery = 2; // sombras a 30 por segundo: mesma imagem, metade do custo
let level = input.touch ? 1 : 0, times = [], elapsed = 0, fps = 60, trial = null, floor = 42, settle = 0, good = 0, ceiling = 0, later = false, dirty = true;

function resize() {
  dirty = true;
  renderer.setPixelRatio(Math.min(devicePixelRatio, LEVELS[level].ratio));
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  const world = match?.world ?? stage?.world;
  world?.uniforms.uHalf.value.set(renderer.domElement.width / 2, renderer.domElement.height / 2);
}
addEventListener('resize', resize);
resize();

/** Mede sem se enganar com engasgos isolados: usa o ritmo dos 85% melhores quadros de cada janela de 2s. */
function measure(dt) {
  if (state !== 'play') { trial = null; settle = 2; times = []; elapsed = 0; return; }
  if (settle > 0) { settle -= dt; return; } // os primeiros segundos não contam
  times.push(dt); elapsed += dt;
  if (elapsed < 2) return;
  times.sort((a, b) => a - b);
  const best = times.slice(0, Math.max(1, Math.floor(times.length * 0.85)));
  fps = best.length / best.reduce((a, b) => a + b, 0); times = []; elapsed = 0;
  const change = (to) => { level = to; resize(); match.setQuality(LEVELS[level]); settle = 0.6; good = 0; };
  if (trial) {
    const { from, was, up } = trial;
    trial = null;
    if (up) { if (fps < was * 0.9) { ceiling = from; change(from); } return; } // não aguentou subir: fica onde estava
    // Baixar a qualidade ajudou? Se não, o limite é do navegador (economia de bateria), não do jogo.
    if (fps < was * 1.12) { floor = was * 0.8; change(from); return; }
  }
  if (fps < floor && level < LEVELS.length - 1) { trial = { from: level, was: fps }; change(level + 1); return; }
  good = fps > 55 ? good + 1 : 0;
  if (good < 4 || level <= ceiling) return;
  // Religar as sombras recompila os shaders e travaria a fuga: fica para o início da próxima partida.
  if (!LEVELS[level].shadow && LEVELS[level - 1].shadow) later = true;
  else { trial = { from: level, was: fps, up: true }; change(level - 1); } // sobrando fôlego: melhora a imagem
}

// ---------- Vitrine 3D do menu ----------
function openStage() {
  if (stage) return;
  const scene = new THREE.Scene(), sky = new Sky(scene), u = sky.uniforms;
  scene.fog.color.set(0xd9a878);
  scene.fog.far = 95;
  u.uTop.value.set(0x4a6f96); u.uGlow.value.set(0xffb066); u.uCloud.value.set(0xe8b792); u.uCover.value = 0.45;
  sky.sun.color.set(0xffc98a); sky.sun.intensity = 3.8;
  sky.hemi.color.set(0xcfd8ee); sky.hemi.intensity = 2;
  sky.offset.set(-18, 40, 40);
  sky.setShadows(LEVELS[level].shadow);
  stage = { scene, sky, world: new World(scene, 17), models: [], spin: 0 };
  stage.world.setGrass(LEVELS[level].grass);
  resize();
}

function setModels(list) { // [modelo, escala, x, z, ângulo, gira?]
  for (const m of stage.models) { m.model.root.removeFromParent(); m.model.dispose(); }
  stage.models = list.map(([model, scale, x, z, yaw, spins]) => {
    model.root.scale.setScalar(scale);
    model.root.position.set(x, heightAt(x, z), z);
    model.root.rotation.y = yaw;
    stage.scene.add(model.root);
    return { model, yaw, spins };
  });
}

function closeStage() { if (!stage) return; setModels([]); stage.world.dispose(); stage.sky.dispose(); stage = null; }

function stageFrame(dt) {
  const s = stage, home = state === 'home';
  s.spin += dt;
  s.world.update(dt, 0.35, ORIGIN, 0, 0, home || shopKind !== 'dinos' ? 2 : DINOS.find((d) => d.id === selected).size);
  s.sky.update(dt, ORIGIN);
  s.sky.frame();
  for (const m of s.models) {
    m.model.root.rotation.y = m.yaw + (m.spins ? s.spin * 0.5 : 0);
    m.model.animate(dt, m.spins ? 0.35 : 0);
  }
  const wide = innerWidth > 640, y0 = heightAt(0, 0);
  const size = shopKind === 'dinos' ? Math.max(1.7, DINOS.find((d) => d.id === selected)?.size ?? 3) : 1.8;
  const long = shopKind === 'dinos' ? DINOS.find((d) => d.id === selected)?.length ?? 0 : 0;
  const dist = home ? 9.5 : 2.6 + Math.max(size * 1.6, long * 0.85), side = wide ? (home ? 3.4 : dist * 0.2) : 0;
  camera.position.set(Math.sin(s.spin * 0.15) * 0.5 - side, y0 + (home ? 2.4 : size * 0.6), dist);
  camera.lookAt(-side, y0 + (home ? 2.7 : size * (wide ? 0.42 : 0.3)), 0);
  renderer.render(s.scene, camera);
}

// ---------- Telas ----------
function goHome() {
  state = 'home';
  openStage();
  setModels([
    [buildDino(DINOS.find((d) => d.id === 'trex')), DINOS.find((d) => d.id === 'trex').size, 2.2, -5, -0.5],
    [buildHuman({ shirt: 0xd2552f, hat: 0xe3c27a }), 1, -0.9, 2, 0.35],
  ]);
  ui.wallet(save);
  ui.show('home');
}

function goShop(kind) {
  state = 'shop';
  shopKind = kind;
  openStage();
  pick(kind === 'dinos' ? save.dino : save.weapon);
  ui.show('shop');
}

/** Garante o modelo antes de usar; quase sempre já chegou em segundo plano. */
async function need(ids, then) {
  if (!ids.every(hasDino)) {
    ui.loading(true);
    try { await loadDinos(ids); } catch { ui.loading(false); ui.toast('Sem conexão para baixar o dinossauro.'); return; }
    ui.loading(false);
  }
  then();
}

function pick(id) {
  selected = id;
  if (shopKind === 'dinos' && !hasDino(id)) { need([id], () => { if (state === 'shop' && selected === id) pick(id); }); return; }
  if (save[shopKind].includes(id)) { save[shopKind === 'dinos' ? 'dino' : 'weapon'] = id; storeSave(save); }
  const dino = DINOS.find((d) => d.id === id), weapon = WEAPONS.find((w) => w.id === id);
  setModels(shopKind === 'dinos'
    // Um caçador ao lado serve de régua: tudo está em escala real.
    ? [[buildDino(dino), dino.size, 0, 0, 0.7, true], [buildHuman({ shirt: 0xd2552f, hat: 0xe3c27a }), 1, dino.length * 0.58 + 0.5, dino.length * 0.12, -0.3]]
    : [[buildHuman({ shirt: 0xd2552f, hat: 0xe3c27a, dart: weapon.color }), 1, 0, 0, 0.7, true]]);
  ui.wallet(save);
  ui.shop(shopKind, id, save, (x) => { audio.sfx.click(); pick(x); });
}

function play() {
  if (!save[shopKind].includes(selected)) {
    const r = buy(save, shopKind, selected);
    if (!r.ok) return;
    save = r.save;
    audio.sfx.buy();
    pick(selected);
    return;
  }
  need(shopKind === 'dinos' ? [selected] : DINOS.map((d) => d.id), () => { if (state === 'shop') start(shopKind === 'dinos' ? DinoMode : HumanMode); });
}

function start(Mode) {
  state = 'loading';
  ui.show('');
  ui.loading(true);
  if (!input.touch) input.lock(); // precisa ocorrer dentro do clique
  setTimeout(async () => {
    closeStage();
    match?.dispose();
    match = null;
    match = new Mode({ camera, save, ui, touch: () => input.touch, lamps: LEVELS[level].lamps });
    match.Mode = Mode;
    lens.reset();
    if (later) { level--; later = false; }
    match.setQuality(LEVELS[level]);
    resize();
    // Prepara todos os shaders agora, para nada engasgar no meio da partida (chuva, raios, dardos, fenda...)
    await Promise.race([Promise.all([renderer.compileAsync(match.scene, camera), lens.prepare(renderer)]), new Promise((r) => setTimeout(r, 8000))]);
    ui.startHud(match.kind);
    ui.loading(false);
    ui.show('play');
    input.start();
    state = 'play';
  }, 40);
}

function pause() {
  if (state !== 'play') return;
  state = 'pause';
  input.stop();
  audio.sfx.whistleStop();
  ui.show('pause');
}

function resume() { if (state === 'pause') { state = 'play'; ui.show('play'); input.start(); match.resumeSound(); } }

function end() {
  state = 'result';
  input.stop();
  audio.sfx.whistleStop();
  const r = match.result(), record = r.xp > save.best[r.mode];
  save = { ...save, xp: save.xp + r.xp, best: { ...save.best, [r.mode]: Math.max(r.xp, save.best[r.mode]) } };
  storeSave(save);
  if (match.over?.survived) audio.sfx.evolve();
  ui.result(r, save, record);
  ui.show('result');
}

function leave() { match?.dispose(); match = null; goHome(); }

const on = (id, fn) => $(id).addEventListener('click', () => { audio.unlock(); audio.sfx.click(); fn(); });
document.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', () => { audio.unlock(); audio.sfx.click(); goShop(b.dataset.go); }));
on('back', goHome);
on('play', play);
on('btn-pause', pause);
on('resume', resume);
on('quit', end);
on('again', () => start(match.Mode));
on('menu', leave);
$('opt-sound').addEventListener('change', (e) => { save.sound = e.target.checked; audio.unlock(); audio.setEnabled(save.sound); storeSave(save); });
$('opt-flash').addEventListener('change', (e) => { save.reduceFlash = e.target.checked; storeSave(save); });

// ---------- Laço ----------
let last = performance.now();
function loop(now) {
  requestAnimationFrame(loop);
  const real = Math.min(0.25, (now - last) / 1000);
  last = now;
  measure(real);
  audio.sfx.rain(state === 'play' && match ? match.weather.rain : 0);
  audio.sfx.quake(state === 'play' && match ? match.quake.power : 0);
  if (stage) { stageFrame(Math.min(real, 0.05)); return; }
  if (!match || state === 'loading') return;
  if (state !== 'play' && !dirty) return; // pausado ou no resultado: a imagem não muda, então poupa bateria
  dirty = false;
  if (state === 'play') {
    const cmd = input.read();
    match.turnCamera(cmd);
    let left = Math.min(real, 0.1) * SPEED;
    while (left > 1e-5 && !match.done) {
      const dt = Math.min(left, MAX_STEP);
      match.step(dt, cmd);
      cmd.dodge = cmd.whistle = false; // valem uma vez por quadro
      left -= dt;
    }
    match.frame(Math.min(real, 0.05));
    lens.update(real, match.weather.rain);
    ui.hud(match.hud(), match);
    if (match.done) end();
  }
  renderer.render(match.scene, camera);
  if (LEVELS[level].lens) lens.render(renderer);
}

// Com a aba escondida o laço para; o som da chuva precisa parar junto.
document.addEventListener('visibilitychange', () => { if (document.hidden) { audio.sfx.rain(0); audio.sfx.quake(0); } });

ui.show('');
ui.loading(true);
await loadDinos(['trex']); // o menu só precisa dele; o resto vem em segundo plano
ui.loading(false);
goHome();
requestAnimationFrame(loop);
const rest = (async () => { for (const id of [...new Set([save.dino, ...DINOS.map((d) => d.id)])]) await loadDinos([id]).catch(() => {}); })();

// App instalável e offline. Só no site publicado: em casa o cache esconderia as mudanças (use ?pwa para testar).
if ('serviceWorker' in navigator && (location.protocol === 'https:' || params.has('pwa'))) {
  // Só depois dos modelos, para não disputar a internet com eles
  rest.then(() => navigator.serviceWorker.register('sw.js')).catch((e) => console.warn('Modo offline indisponível:', e));
}

if (params.has('debug')) window.__game = { get match() { return match; }, get save() { return save; }, get state() { return state; }, get fps() { return fps; }, get level() { return level; }, renderer, input, audio };

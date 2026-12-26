// Telas, loja e HUD.
import { DINOS, WEAPONS, STAGES, MATCH_SECONDS } from './config.js';

const $ = (id) => document.getElementById(id);
const fmt = (n) => n.toLocaleString('pt-BR');
const RADAR_RANGE = 70;
const ICONS = {
  // Busto com chapéu de aba larga
  human: new Path2D('M8 8 L8.6 3.6 Q12 1.6 15.4 3.6 L16 8 Q20 8.2 22.5 7.4 Q21 11 16.4 11 Q16 15 14.4 16 Q20.5 17 21 23 L3 23 Q3.5 17 9.6 16 Q8 15 7.6 11 Q3 11 1.5 7.4 Q4 8.2 8 8 Z'),
  // Terópode de perfil, olhando para a direita
  dino: new Path2D('M0.5 9.5 Q6 12.5 9.5 9 Q12.5 6.5 14 4 Q15.5 1.6 19 2 L23.4 3.6 L23.4 6 L19.4 6.4 L22.6 7.6 L22 8.6 L17.8 8.4 Q17.6 11 16.2 12.6 L18.4 13.8 L17.8 15 L15 14 Q14.6 15.4 13.8 16 L14.6 19 L13.6 21.4 L16.4 22.8 L11.4 22.8 L11.8 19.4 L10.4 17 L8.6 19 L8.8 21.4 L11 22.8 L6 22.8 L6.4 18.4 L7.4 15 Q3 14.6 0.5 9.5 Z'),
};

export class UI {
  constructor() {
    this.cache = {};
    $('evo-names').replaceChildren(...STAGES.map((s) => Object.assign(document.createElement('li'), { textContent: s.name })));
    this.radar = $('radar').getContext('2d');
  }

  show(name) {
    for (const id of ['home', 'shop', 'pause', 'result']) $(id).hidden = id !== name;
    $('hud').hidden = !['play', 'pause'].includes(name);
    document.body.classList.toggle('playing', name === 'play');
  }

  loading(on) { $('loading').classList.toggle('on', on); }
  clock(t) { const s = Math.floor(t); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }

  wallet(save) {
    document.querySelectorAll('[data-xp]').forEach((e) => { e.textContent = fmt(save.xp); });
    $('best-dino').textContent = fmt(save.best.dino);
    $('best-human').textContent = fmt(save.best.human);
    $('opt-sound').checked = save.sound;
    $('opt-flash').checked = save.reduceFlash;
  }

  shop(kind, id, save, onPick) {
    const items = kind === 'dinos' ? DINOS : WEAPONS, item = items.find((x) => x.id === id), owned = save[kind].includes(id);
    $('item-name').textContent = item.name;
    $('item-blurb').textContent = item.blurb;
    const dec = (n, d = 1) => n.toLocaleString('pt-BR', { maximumFractionDigits: d });
    const stats = kind === 'dinos'
      ? [['Altura', `${dec(item.size)} m`], ['Comprimento', `${dec(item.length)} m`], ['XP ganho', `${dec(item.mult)}x`], ['Velocidade', dec(item.speed)], ['Resistência', `${dec(item.hp, 2)}x`], [item.attack[0].toUpperCase() + item.attack.slice(1), item.bite], ['Humanos', `${item.humans[0]} a ${item.humans[1]}`], ['Dardos perseguidores', item.homing ? 'Sim' : 'Não']]
      : [['Força', item.damage], ['Recarga', `${dec(item.cooldown, 2)} s`], ['Persegue o alvo', item.homing ? '3 s' : 'Não']];
    $('item-stats').replaceChildren(...this.#rows(stats));
    $('cards').replaceChildren(...items.map((x) => {
      const b = document.createElement('button'), has = save[kind].includes(x.id);
      b.className = 'card' + (has ? '' : ' locked');
      b.setAttribute('aria-pressed', x.id === id);
      b.append(Object.assign(document.createElement('b'), { textContent: x.name }), Object.assign(document.createElement('span'), { textContent: has ? 'Liberado' : `${fmt(x.price)} XP` }));
      b.onclick = () => onPick(x.id);
      return b;
    }));
    const play = $('play'), missing = item.price - save.xp;
    play.disabled = !owned && missing > 0;
    play.textContent = owned ? 'Jogar' : missing > 0 ? `Faltam ${fmt(missing)} XP` : `Comprar por ${fmt(item.price)} XP`;
    document.querySelector('.card[aria-pressed=true]')?.scrollIntoView({ inline: 'nearest', block: 'nearest' });
  }

  #rows(list) {
    return list.flatMap(([a, b]) => [Object.assign(document.createElement('dt'), { textContent: a }), Object.assign(document.createElement('dd'), { textContent: b })]);
  }

  startHud(kind) {
    this.cache = {};
    document.body.classList.toggle('human-mode', kind === 'human');
    $('btn-whistle').textContent = kind === 'human' ? 'Apito' : 'Chamar';
    $('btn-attack').textContent = kind === 'human' ? 'Atirar' : 'Atacar';
    $('toasts').replaceChildren();
    $('stage').className = '';
    $('whistle').hidden = true;
    $('radar').classList.remove('on');
    $('help').textContent = `WASD anda · Mouse olha · Shift corre · Espaço esquiva · Clique ${kind === 'human' ? 'atira · F apita' : 'ataca · F chama o bando (adulto)'} · Esc pausa`;
    $('help').style.opacity = 1;
    clearTimeout(this.helpT);
    this.helpT = setTimeout(() => { $('help').style.opacity = 0; }, 12000);
  }

  /** Só mexe na página quando o valor muda. */
  #set(key, value, apply) { if (this.cache[key] !== value) { this.cache[key] = value; apply(value); } }

  hud(h, match) {
    const text = (id, v) => this.#set(id, v, (x) => { $(id).textContent = x; });
    const bar = (id, v) => this.#set(id, Math.round(v * 200) / 200, (x) => { $(id).style.transform = `scaleX(${x})`; });
    text('clock', this.clock(Math.ceil(MATCH_SECONDS - h.time)));
    text('hud-xp', fmt(h.xp));
    text('info', h.info);
    text('weather', match.weather.label.join(' '));
    text('hp-text', `Vida ${Math.ceil(h.hp)}/${h.maxHp}`);
    bar('hp', h.hp / h.maxHp);
    bar('st', h.stamina / 100);
    text('st-text', h.refill > 0 ? `Fôlego · recarrega em ${this.clock(Math.ceil(h.refill))}` : 'Fôlego');
    this.#set('status', h.status.join('|'), () => { $('status').textContent = h.status[0]; $('status').className = h.status[1]; });
    this.#set('atk', h.canAttack, (v) => $('btn-attack').classList.toggle('off', !v));
    this.#set('whistle', h.whistle ? h.whistle.text : '', (v) => { $('whistle').hidden = !v; $('whistle-text').textContent = v; });
    if (h.whistle) bar('whistle-fill', h.whistle.fill);
    this.#set('whistle-on', !!h.whistle?.on, (v) => { $('btn-whistle').classList.toggle('ready', v); $('whistle').classList.toggle('ready', v); });
    this.#set('call', !!h.canCall, (v) => { $('btn-whistle').hidden = !v; });
    this.#set('homing', !!h.homing, (v) => $('homing').classList.toggle('on', v));
    this.#set('lock', !!h.locked, (v) => $('cross').classList.toggle('lock', v));
    if (h.stage !== undefined) {
      bar('evo-fill', h.evolution);
      this.#set('stage', h.stage, (v) => [...$('evo-names').children].forEach((li, i) => li.classList.toggle('on', i === v)));
    }
    this.#radar(h.radar, match);
  }

  /** Minimapa do apito: silhuetas de caçador e de dinossauro. */
  #radar(items, match) {
    this.#set('radar', !!items, (v) => $('radar').classList.toggle('on', v));
    if (!items) return;
    const c = this.radar, M = 160, p = match.player.pos, s = Math.sin(match.camYaw), k = Math.cos(match.camYaw);
    const icon = (x, y, kind, color, size, flip) => {
      c.save();
      c.translate(x, y); c.scale((flip ? -size : size) / 24, size / 24); c.translate(-12, -12);
      c.lineWidth = 3.5; c.lineJoin = 'round'; c.strokeStyle = '#0d1410'; c.stroke(ICONS[kind]);
      c.fillStyle = color; c.fill(ICONS[kind]);
      c.restore();
    };
    c.clearRect(0, 0, 320, 320);
    c.fillStyle = 'rgba(19,28,23,.82)';
    c.beginPath(); c.arc(M, M, 154, 0, 7); c.fill();
    c.strokeStyle = 'rgba(243,234,214,.4)'; c.lineWidth = 4; c.stroke();
    c.lineWidth = 1.5; c.beginPath(); c.arc(M, M, 77, 0, 7); c.stroke();
    c.fillStyle = 'rgba(243,234,214,.16)'; // para onde a câmera aponta
    c.beginPath(); c.moveTo(M, M); c.arc(M, M, 150, -Math.PI / 2 - 0.5, -Math.PI / 2 + 0.5); c.fill();
    for (const [pos, kind, color] of items) {
      const dx = pos.x - p.x, dz = pos.z - p.z, d = Math.hypot(dx, dz) || 1, m = (Math.min(d, RADAR_RANGE) / RADAR_RANGE) * 130 / d;
      const x = (-k * dx + s * dz) * m;
      c.globalAlpha = d > RADAR_RANGE ? 0.6 : 1;
      icon(M + x, M - (s * dx + k * dz) * m, kind, color, 40, kind === 'dino' && x > 0);
    }
    c.globalAlpha = 1;
    icon(M, M, match.kind, '#fff6df', 46);
  }

  toast(msg) {
    const box = $('toasts'), el = Object.assign(document.createElement('div'), { textContent: msg });
    if ([...box.children].some((x) => x.textContent === msg)) return;
    while (box.children.length > 2) box.firstChild.remove();
    box.append(el);
    setTimeout(() => el.remove(), 3000);
  }

  #replay(el, cls) { el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); }
  stageUp(name, note) { const s = $('stage'); s.children[0].textContent = name; s.children[1].textContent = note; this.#replay(s, 'on'); }
  fear() { this.#replay($('dread'), 'on'); }
  hurt() { this.#replay($('vignette'), 'on'); }
  hitmark() { $('cross').classList.add('hit'); clearTimeout(this.hitT); this.hitT = setTimeout(() => $('cross').classList.remove('hit'), 120); }

  result(r, save, record) {
    $('res-title').textContent = r.title;
    $('res-xp').textContent = `+${fmt(r.xp)} XP`;
    $('res-rows').replaceChildren(...this.#rows([...r.rows, ['Saldo', `${fmt(save.xp)} XP`]]));
    const next = [...DINOS, ...WEAPONS].filter((x) => x.price && x.price <= save.xp && !save.dinos.includes(x.id) && !save.weapons.includes(x.id)).pop();
    $('res-note').textContent = [record ? 'Novo recorde!' : '', next ? `Você já pode comprar: ${next.name}.` : ''].filter(Boolean).join(' ');
  }
}

// Sons sintetizados: nenhum arquivo de áudio.

let ctx = null, master = null, noise = null, thunderBus = null, whistle = null, rain = null, enabled = true;
const VOLUME = 0.6;

/** Precisa ser chamado a partir de um clique ou toque. */
export function unlock() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    // O compressor segura os picos: trovões não estouram o alto-falante.
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -10; limiter.ratio.value = 12; limiter.attack.value = 0.003; limiter.release.value = 0.2;
    limiter.connect(ctx.destination);
    master = ctx.createGain();
    master.gain.value = enabled ? VOLUME : 0;
    master.connect(limiter);

    noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

    // Eco longo do vale: é ele que faz o trovão rolar.
    const room = ctx.createConvolver();
    room.buffer = echo();
    thunderBus = ctx.createGain();
    const wet = ctx.createGain(); wet.gain.value = 0.55;
    prepareThunder();
    thunderBus.connect(master); thunderBus.connect(room).connect(wet).connect(master);
  }
  if (ctx.state === 'suspended') ctx.resume();
}

export function setEnabled(on) { enabled = on; if (master) master.gain.setTargetAtTime(on ? VOLUME : 0, ctx.currentTime, 0.05); }
/** Só para testes: acesso ao grafo de áudio. */
export const inspect = () => ({ ctx, master });

function loopNoise() { const s = ctx.createBufferSource(); s.buffer = noise; s.loop = true; return s; }

function buffer(seconds, fill) {
  const b = ctx.createBuffer(1, Math.floor(seconds * ctx.sampleRate), ctx.sampleRate);
  fill(b.getChannelData(0), ctx.sampleRate);
  return b;
}

/** Trovões prontos, feitos aos poucos depois do primeiro clique, para o jogo não engasgar na hora do raio. */
const thunders = [];
function prepareThunder(todo = [1, 0.6, 0.1, -0.4, 0.85, 0.4, 0, -0.2]) {
  if (!todo.length) { prepareRain(); return; }
  thunders.push({ near: todo[0], sound: buffer(6.5, thunderWave(todo[0])) });
  setTimeout(() => prepareThunder(todo.slice(1)), 120);
}
/** Um dos dois mais parecidos com a distância pedida. */
const pickThunder = (near) => [...thunders].sort((a, b) => Math.abs(a.near - near) - Math.abs(b.near - near))[Math.random() < 0.5 && thunders.length > 1 ? 1 : 0].sound;

const echo = () => buffer(4.5, (d, sr) => {
  let y = 0;
  for (let i = 0; i < d.length; i++) { const t = i / sr; y += ((Math.random() * 2 - 1) - y) * Math.max(0.02, 0.3 * Math.exp(-t * 1.6)); d[i] = y * Math.exp(-t * 1.05) * Math.min(1, t * 25); }
  let e = 0;
  for (const v of d) e += v * v;
  for (let i = 0; i < d.length; i++) d[i] *= 1.1 / Math.sqrt(e);
});

/**
 * Trovão pelo modelo físico: o raio é um canal tortuoso e cada trecho emite uma onda em "N".
 * As ondas dos trechos chegam em momentos diferentes, o que cria o estalo, o estrondo e o rolar.
 * near: 1 caiu ao lado, 0 longe, abaixo de 0 só dentro da nuvem.
 */
export const thunderWave = (near) => (d, sr) => {
  const close = Math.max(0, near), spread = 2.2 + (1 - close) * 2.6;
  const wave = (at, len, g) => { const n = Math.max(3, Math.floor(len * sr)), s = Math.floor(at * sr); for (let i = 0; i < n && s + i < d.length; i++) d[s + i] += (1 - (2 * i) / n) * g * Math.min(1, i / 3); };
  if (close > 0.25) for (let i = 0; i < 46; i++) wave(Math.random() * 0.16, 0.0006 + Math.random() * 0.0022, close * (0.15 + Math.random() * 0.45)); // o ar rasgando
  const start = close > 0.25 ? 0.13 : 0.05, blows = 7 + Math.floor(Math.random() * 4);
  wave(start, 0.03 + 0.02 * (1 - close), 1.5 * (0.35 + close)); // a pancada
  wave(start + 0.012, 0.011, 1.1 * close);
  for (let b = 0; b < blows; b++) { // trechos do canal voltados para o ouvinte concentram energia
    const at = start + (b ? ((b - 0.5 + Math.random() * 0.8) / blows) * (spread + 1.6) : 0), g = (b ? 0.3 + Math.random() * 0.5 : 1) * Math.exp(-at * 0.36);
    for (let i = 0; i < 130; i++) { const off = -Math.log(1 - Math.random()) * 0.17; wave(at + off, 0.006 + Math.random() * (0.03 + 0.03 * (1 - close)), (Math.random() * 0.42 + 0.06) * g * (Math.random() < 0.5 ? -1 : 1)); }
  }
  // O ar engole os agudos: mais com a distância e com o passar do tempo.
  let y = 0, z = 0, dc = 0, peak = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / sr, hz = Math.max(75, (close > 0.25 ? 9000 * close : 420) * Math.exp(-Math.max(0, t - start) * 2.6) + 150), a = 1 - Math.exp((-6.283 * hz) / sr);
    y += (d[i] - y) * a; z += (y - z) * a; dc += (z - dc) * 0.0012;
    d[i] = Math.tanh((z - dc) * 2.4);
    peak = Math.max(peak, Math.abs(d[i]));
  }
  for (let i = 0; i < d.length; i++) d[i] = (d[i] / peak) * Math.min(1, (d.length - i) / (sr * 1.2));
};

/**
 * Chuva feita de gotas de verdade: milhares de impactos sorteados, cada um com força, lado e material próprios.
 * As gotas que passam do fim continuam no começo, então o trecho repete sem emenda.
 */
export const rainLayer = {
  /** Massa de chuva ao longe: chiado macio com rajadas lentas. */
  wash: ([l, r], sr) => {
    const n = l.length, fade = Math.floor(sr * 0.8), turn = (6.283 * 1) / n;
    for (const [d, phase] of [[l, 0], [r, 1.7]]) {
      const x = new Float32Array(n + fade);
      let a = 0, b = 0, low = 0;
      for (let i = 0; i < x.length; i++) { const w = Math.random() * 2 - 1; a += (w - a) * 0.42; b += (a - b) * 0.16; low += (b - low) * 0.012; x[i] = ((a - low) * 0.42 + (b - low) * 0.75) * (1 + 0.14 * Math.sin(turn * 3 * i + phase) + 0.09 * Math.sin(turn * 7 * i + phase * 2)); }
      for (let i = 0; i < n; i++) { const t = i < fade ? i / fade : 1; d[i] = x[i] * Math.sqrt(t) + (i < fade ? x[n + i] * Math.sqrt(1 - t) : 0); }
    }
  },
  /** Gotas batendo em folhas e terra; perSecond define a densidade. */
  drops: (perSecond, near) => ([l, r], sr) => {
    const n = l.length;
    for (let k = Math.floor((n / sr) * perSecond); k > 0; k--) {
      const at = Math.floor(Math.random() * n), leaf = Math.random() < 0.7, g = (0.05 + Math.random() ** 5 * near) * (leaf ? 1 : 0.8), pan = Math.random(), gl = g * Math.sqrt(1 - pan), gr = g * Math.sqrt(pan);
      const cut = leaf ? 0.3 + Math.random() * 0.45 : 0.05 + Math.random() * 0.1, body = leaf ? 0.05 + Math.random() * 0.06 : 0.012, life = sr * (leaf ? 0.0015 + Math.random() * 0.005 : 0.004 + Math.random() * 0.01), len = Math.floor(life * 5);
      let y = 0, z = 0;
      for (let i = 0; i < len; i++) { y += ((Math.random() * 2 - 1) - y) * cut; z += (y - z) * body; const v = (y - z) * Math.exp(-i / life) * Math.min(1, i / 5) * (leaf ? 1 : 2.4), j = (at + i) % n; l[j] += v * gl; r[j] += v * gr; }
    }
  },
  /** Pingos em poças: a bolha de ar canta e sobe de tom. */
  puddles: ([l, r], sr) => {
    const n = l.length;
    for (let k = Math.floor((n / sr) * 26); k > 0; k--) {
      const at = Math.floor(Math.random() * n), f = 700 + Math.random() ** 1.6 * 3200, life = sr * (0.004 + (Math.random() * 14) / f), g = 0.03 + Math.random() ** 4 * 0.26, pan = Math.random(), rise = 0.1 + Math.random() * 0.25;
      let p = 0;
      for (let i = 0; i < life * 6; i++) { p += (6.283 * f * (1 + (rise * i) / (life * 4))) / sr; const v = Math.sin(p) * Math.exp(-i / life) * Math.min(1, i / 12) * g, j = (at + i) % n; l[j] += v * Math.sqrt(1 - pan); r[j] += v * Math.sqrt(pan); }
    }
  },
};

/** Monta as camadas uma por vez, depois dos trovões, para não travar o jogo. Durações diferentes: a soma nunca se repete igual. */
function prepareRain() {
  const tone = ctx.createBiquadFilter(), layers = [];
  tone.type = 'lowpass'; tone.frequency.value = 3000; tone.connect(master);
  const todo = [['wash', 9.7, rainLayer.wash], ['patter', 7.3, rainLayer.drops(420, 0.9)], ['heavy', 5.9, rainLayer.drops(1300, 0.6)], ['puddles', 8.3, rainLayer.puddles]];
  const next = () => {
    const [name, seconds, fill] = todo.shift(), b = ctx.createBuffer(2, Math.floor(seconds * ctx.sampleRate), ctx.sampleRate), src = ctx.createBufferSource(), g = ctx.createGain();
    fill([b.getChannelData(0), b.getChannelData(1)], ctx.sampleRate);
    src.buffer = b; src.loop = true; g.gain.value = 0;
    src.connect(g).connect(tone); src.start();
    layers.push([name, g]);
    if (todo.length) setTimeout(next, 120); else rain = { tone, layers, level: 0 };
  };
  next();
}
/** Volume de cada camada conforme a força da chuva (0 a 1). */
export const rainMix = (v) => ({ wash: 0.62 * v ** 1.5, patter: 0.5 * Math.min(1, v * 2.2) ** 1.2, heavy: 0.5 * Math.max(0, v - 0.3) / 0.7, puddles: 0.55 * Math.max(0, v - 0.12) / 0.88 });

function envelope(gain, dur, attack = 0.01) {
  const g = ctx.createGain(), t = ctx.currentTime;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(gain, 0.0002), t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  g.connect(master);
  return g;
}

function tone(type, f0, f1, dur, gain, delay = 0) {
  if (!ctx) return;
  if (delay) { setTimeout(() => tone(type, f0, f1, dur, gain), delay * 1000); return; }
  const o = ctx.createOscillator(), t = ctx.currentTime;
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  o.connect(envelope(gain, dur));
  o.start(); o.stop(t + dur);
}

function hiss(f0, f1, dur, gain, attack) {
  if (!ctx) return;
  const s = loopNoise(), f = ctx.createBiquadFilter(), t = ctx.currentTime;
  f.type = 'lowpass';
  f.frequency.setValueAtTime(f0, t);
  f.frequency.exponentialRampToValueAtTime(f1, t + dur);
  s.connect(f).connect(envelope(gain, dur, attack));
  s.start(t, Math.random()); s.stop(t + dur);
}

/** Grave que se sente mais do que se ouve. */
function rumble(at, dur, f0, f1, gain) {
  const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + at;
  o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + 0.15); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(master); o.start(t); o.stop(t + dur);
}

let quake = null;
export const sfx = {
  /** Ronco contínuo do terremoto: grave no peito, pedras rangendo e chocalhar. Chamado a cada quadro. */
  quake(level) {
    if (!ctx || (!quake && !level)) return;
    const t = ctx.currentTime;
    if (!level) { // acabou ou pausou
      quake.out.gain.setTargetAtTime(0, t, 0.25);
      for (const n of quake.nodes) n.stop(t + 1.5);
      quake = null;
      return;
    }
    if (!quake) {
      const out = ctx.createGain(), nodes = [], layers = [];
      out.gain.value = 0;
      out.connect(master);
      // [filtro, frequência, Q, volume, ritmo do tremor em Hz]
      for (const [type, f, q, v, beat] of [['lowpass', 75, 0.8, 3.4, 5.3], ['bandpass', 150, 0.8, 1.9, 7.7], ['bandpass', 420, 0.7, 0.55, 11], ['bandpass', 1700, 0.9, 0.1, 13.7]]) {
        const src = loopNoise(), band = ctx.createBiquadFilter(), g = ctx.createGain(), lfo = ctx.createOscillator(), depth = ctx.createGain();
        band.type = type; band.frequency.value = f; band.Q.value = q; g.gain.value = v;
        src.playbackRate.value = 0.8 + Math.random() * 0.4;
        lfo.frequency.value = beat; depth.gain.value = v * 0.45; lfo.connect(depth).connect(g.gain);
        src.connect(band).connect(g).connect(out);
        nodes.push(src, lfo); layers.push(lfo);
      }
      for (const n of nodes) n.start();
      quake = { out, nodes, layers };
    }
    quake.out.gain.setTargetAtTime(level * 0.95, t, 0.12);
    if (Math.random() < 0.06) for (const l of quake.layers) l.frequency.setTargetAtTime(4 + Math.random() * 10, t, 0.3); // irregular
  },
  /** Rocha se partindo. */
  crack(g = 1) { if (!ctx) return; hiss(3200, 240, 0.09, 0.7 * g, 0.002); hiss(900, 90, 0.55, 0.75 * g, 0.01); rumble(0.02, 0.9, 75, 28, 0.8 * g); },

  /** Chamado a cada quadro; só mexe no som quando a chuva muda. */
  rain(level) {
    if (!rain || Math.abs(level - rain.level) < (level ? 0.01 : 1e-6)) return;
    rain.level = level;
    const mix = rainMix(level), t = ctx.currentTime;
    for (const [name, g] of rain.layers) g.gain.setTargetAtTime(mix[name], t, level ? 0.6 : 0.15);
    rain.tone.frequency.setTargetAtTime(3500 + level * 8500, t, 0.6);
  },
  dart: (g = 1) => { hiss(5000, 700, 0.13, 0.35 * g); tone('triangle', 900, 240, 0.09, 0.16 * g); },
  hit: () => { tone('square', 260, 90, 0.13, 0.12); hiss(1200, 300, 0.12, 0.3); },
  hurt: () => { tone('sawtooth', 320, 110, 0.25, 0.2); hiss(900, 200, 0.2, 0.35); },
  dodge: () => hiss(900, 2600, 0.2, 0.22, 0.06),
  squelch: (g = 1) => { hiss(520, 130, 0.2, 0.3 * Math.min(1.4, g), 0.05); tone('sine', 150, 55, 0.16, 0.16 * Math.min(1.3, g), 0.03); },
  heartbeat(g) { if (!ctx) return; rumble(0, 0.2, 68, 38, 0.8 * g); rumble(0.2, 0.24, 58, 32, 0.6 * g); },
  /** near: 1 caiu ao lado; 0 longe; negativo é relâmpago dentro da nuvem. */
  thunder(near = 1) {
    if (!ctx) return;
    const src = ctx.createBufferSource(), g = ctx.createGain(), close = Math.max(0, near);
    src.buffer = pickThunder(near);
    src.playbackRate.value = 0.88 + Math.random() * 0.2;
    g.gain.value = near < 0 ? 0.3 + 0.2 * (1 + near) : 0.65 + close * 0.75;
    src.connect(g).connect(thunderBus);
    src.start();
    const hit = close > 0.25 ? 0.13 : 0.05; // subgrave no peito
    rumble(hit, 1.5 + close, 58, 27, 0.35 + close * 0.6);
    rumble(hit + 0.7, 3.2, 44, 24, 0.22 + close * 0.3);
  },
  sleep: () => { tone('sine', 500, 180, 0.6, 0.2); },
  spotted: () => { tone('square', 620, 640, 0.09, 0.07); tone('square', 840, 860, 0.12, 0.07, 0.1); },
  /** Apito contínuo: um só sopro, sem falhas, forte no início e ao fundo até o alerta acabar. */
  whistleStart(g = 1) {
    if (!ctx) return;
    sfx.whistleStop();
    const out = ctx.createGain(), pea = ctx.createOscillator(), peaAmount = ctx.createGain(), t = ctx.currentTime, nodes = [pea];
    out.gain.setValueAtTime(0.0001, t);
    out.gain.exponentialRampToValueAtTime(0.2 * g, t + 0.05);
    out.gain.setValueAtTime(0.2 * g, t + 1.8);
    out.gain.exponentialRampToValueAtTime(0.055 * g, t + 3.5);
    pea.frequency.value = 27; peaAmount.gain.value = 60; pea.connect(peaAmount); // bolinha vibrando dentro do apito
    for (const [f, v] of [[2380, 0.6], [2510, 0.4], [4790, 0.1]]) {
      const o = ctx.createOscillator(), a = ctx.createGain();
      o.frequency.value = f; a.gain.value = v; peaAmount.connect(o.frequency);
      o.connect(a).connect(out); nodes.push(o);
    }
    const air = loopNoise(), band = ctx.createBiquadFilter(), a = ctx.createGain();
    band.type = 'bandpass'; band.frequency.value = 3200; band.Q.value = 1.5; a.gain.value = 0.35;
    air.connect(band).connect(a).connect(out); nodes.push(air);
    out.connect(master);
    for (const n of nodes) n.start();
    whistle = { out, nodes };
  },
  whistleStop() {
    if (!whistle) return;
    const { out, nodes } = whistle, t = ctx.currentTime;
    whistle = null;
    out.gain.cancelScheduledValues(t);
    out.gain.setTargetAtTime(0, t, 0.05);
    for (const n of nodes) n.stop(t + 0.4);
  },
  whistling: () => !!whistle,
  evolve: () => [392, 523, 659, 784].forEach((f, i) => tone('triangle', f, f * 1.01, 0.32, 0.2, i * 0.1)),
  buy: () => [660, 880, 1175].forEach((f, i) => tone('triangle', f, f, 0.2, 0.18, i * 0.07)),
  click: () => tone('triangle', 520, 380, 0.06, 0.13),
};

// Teclado, mouse e toque reunidos em um único estado.
import { clamp } from './rules.js';

const KEYS = { KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right', ShiftLeft: 'sprint', ShiftRight: 'sprint' };
const $ = (id) => document.getElementById(id);

export class Input {
  constructor(canvas, onPause) {
    this.canvas = canvas;
    this.onPause = onPause;
    this.touch = matchMedia('(pointer: coarse)').matches;
    this.active = false;
    this.reset();

    addEventListener('keydown', (e) => {
      if (!this.active) return;
      if (e.code === 'Escape' || e.code === 'KeyP') { onPause(); return; }
      if (e.code === 'Space') { if (!e.repeat) this.dodge = true; e.preventDefault(); return; }
      if (e.code === 'KeyF') { if (!e.repeat) this.whistle = true; return; }
      if (KEYS[e.code]) { this.keys[KEYS[e.code]] = true; e.preventDefault(); }
    });
    addEventListener('keyup', (e) => { if (KEYS[e.code]) this.keys[KEYS[e.code]] = false; });
    addEventListener('blur', () => { if (this.active) onPause(); });
    document.addEventListener('visibilitychange', () => { if (document.hidden && this.active) onPause(); });

    canvas.addEventListener('pointerdown', (e) => this.#down(e));
    addEventListener('pointermove', (e) => this.#move(e));
    addEventListener('pointerup', (e) => this.#up(e));
    addEventListener('pointercancel', (e) => this.#up(e));
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener('pointerlockchange', () => {
      const locked = document.pointerLockElement === canvas;
      if (this.locked && !locked && this.active) onPause(); // Esc solta o mouse
      this.locked = locked;
    });

    this.#hold('btn-attack', (v) => { this.attack = v; });
    this.#hold('btn-sprint', (v) => { this.keys.sprint = v; });
    this.#hold('btn-whistle', (v) => { if (v) this.whistle = true; });
    this.#hold('btn-dodge', (v) => { if (v) this.dodge = true; });
  }

  reset() {
    this.keys = {}; this.stick = { x: 0, y: 0 }; this.attack = false; this.dodge = false; this.whistle = false;
    this.lookX = 0; this.lookY = 0; this.stickId = null; this.lookId = null;
    $('stick')?.classList.remove('on');
  }

  start() { this.reset(); this.active = true; if (!this.touch) this.lock(); }

  stop() {
    this.active = false;
    this.reset();
    if (document.pointerLockElement) document.exitPointerLock();
  }

  lock() {
    try { this.canvas.requestPointerLock?.()?.catch?.(() => {}); } catch { /* sem captura: a câmera segue o mouse até a borda */ }
  }

  setTouch(on) { this.touch = on; document.body.classList.toggle('touch', on); }

  #hold(id, set) {
    const el = $(id), off = () => { set(false); el.classList.remove('down'); };
    el.addEventListener('pointerdown', (e) => { e.preventDefault(); el.setPointerCapture(e.pointerId); set(true); el.classList.add('down'); });
    el.addEventListener('pointerup', off);
    el.addEventListener('pointercancel', off);
    el.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  #down(e) {
    if (!this.active) return;
    if (e.pointerType === 'mouse') {
      if (this.touch) this.setTouch(false);
      if (!this.locked) this.lock();
      if (e.button === 0) this.attack = true;
      return;
    }
    if (!this.touch) this.setTouch(true);
    e.preventDefault();
    if (e.clientX < innerWidth * 0.45 && this.stickId === null) {
      this.stickId = e.pointerId;
      this.origin = [e.clientX, e.clientY];
      Object.assign($('stick').style, { left: e.clientX + 'px', top: e.clientY + 'px' });
      $('knob').style.transform = '';
      $('stick').classList.add('on');
    } else if (this.lookId === null) {
      this.lookId = e.pointerId;
      this.last = [e.clientX, e.clientY];
    }
  }

  #move(e) {
    if (!this.active) return;
    if (e.pointerType === 'mouse') { // com ou sem captura, a câmera segue o mouse
      this.lookX += clamp(e.movementX, -150, 150) * 0.0024;
      this.lookY += clamp(e.movementY, -150, 150) * 0.002;
    } else if (e.pointerId === this.stickId) {
      const R = 52;
      let x = e.clientX - this.origin[0], y = e.clientY - this.origin[1];
      const l = Math.hypot(x, y);
      if (l > R) { x *= R / l; y *= R / l; }
      $('knob').style.transform = `translate(${x}px, ${y}px)`;
      this.stick = l < 7 ? { x: 0, y: 0 } : { x: x / R, y: -y / R };
    } else if (e.pointerId === this.lookId) {
      this.lookX += (e.clientX - this.last[0]) * 0.0065;
      this.lookY += (e.clientY - this.last[1]) * 0.0045;
      this.last = [e.clientX, e.clientY];
    }
  }

  #up(e) {
    if (e.pointerType === 'mouse') this.attack = false;
    if (e.pointerId === this.stickId) { this.stickId = null; this.stick = { x: 0, y: 0 }; $('stick').classList.remove('on'); }
    if (e.pointerId === this.lookId) this.lookId = null;
  }

  /** Lê o quadro atual e zera os valores acumulados. */
  read() {
    const k = this.keys;
    let x = (k.right ? 1 : 0) - (k.left ? 1 : 0) + this.stick.x, y = (k.up ? 1 : 0) - (k.down ? 1 : 0) + this.stick.y;
    const l = Math.hypot(x, y);
    if (l > 1) { x /= l; y /= l; }
    const out = { x, y, sprint: !!k.sprint, attack: this.attack, dodge: this.dodge, whistle: this.whistle, lookX: this.lookX, lookY: this.lookY };
    this.dodge = false; this.whistle = false; this.lookX = 0; this.lookY = 0;
    return out;
  }
}

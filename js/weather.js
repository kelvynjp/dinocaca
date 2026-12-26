// Céu, luz, chuva e raios. `progress` vai de 0 (início) a 1 (fim da partida).
import * as THREE from '../vendor/three.module.js';
import { DAY_SECONDS, MATCH_SECONDS } from './config.js';
import { lerp, clamp } from './rules.js';
import { Sky } from './sky.js';
import { Rain } from './rain.js';
import { Lightning } from './lightning.js';
import { wetness } from './textures.js';

export const CLIMATES = [
  { id: 'sol', name: 'Ensolarado', icon: '☀️', top: 0x2f6fb5, haze: 0xb9d3df, fog: 125, sun: 3.4, hemi: 1.15, cover: 0.3, rain: 0, veil: 0 },
  { id: 'nublado', name: 'Nublado', icon: '☁️', top: 0x7f929e, haze: 0xb4bfc3, fog: 100, sun: 1.5, hemi: 1.5, cover: 0.85, rain: 0, veil: 0.1 },
  { id: 'neblina', name: 'Neblina', icon: '🌫️', top: 0xa9b5b5, haze: 0xbcc6c3, fog: 55, sun: 1.1, hemi: 1.6, cover: 0.9, rain: 0, veil: 0.75 },
  { id: 'garoa', name: 'Garoa', icon: '🌦️', top: 0x6c8494, haze: 0xa3b1b6, fog: 82, sun: 1.5, hemi: 1.35, cover: 0.75, rain: 0.25, veil: 0.1 },
];
const C = (hex) => new THREE.Color(hex);
const DUSK = C(0xd98a55), NIGHT_TOP = C(0x010204), NIGHT_HAZE = C(0x020305), FLASH = C(0xc4d4ff);
const SUN = C(0xfff1d6), SUNSET = C(0xff9a52), MOON = C(0x9db8ea), CLOUD_DAY = C(0xf2f3f4), CLOUD_RAIN = C(0x59626b), CLOUD_NIGHT = C(0x020306);
const DROP = C(0xc4d3de), DROP_NIGHT = C(0x4b5a70), FLASH_TINT = C(0xdfe7ff), tint = new THREE.Color();

export class Weather {
  constructor(scene, { reduceFlash, onThunder }) {
    this.scene = scene;
    this.reduceFlash = reduceFlash;
    this.climate = CLIMATES[Math.floor(Math.random() * CLIMATES.length)];
    this.sky = new Sky(scene);
    this.top = C(this.climate.top);
    this.haze = C(this.climate.haze);

    this.drops = new Rain(scene);
    this.lightning = new Lightning(scene, { gentle: reduceFlash, onThunder });
    this.quality = 1; // fração das gotas
    this.nextBolt = 8;
    this.thunders = [];
    this.set(0);
  }

  set(progress) {
    this.progress = progress;
    this.night = clamp((progress - DAY_SECONDS / MATCH_SECONDS) / 0.5, 0, 1);
    this.rain = clamp(Math.max(this.climate.rain, (progress - 0.35) / 0.45), 0, 1);
    this.storm = clamp((progress - 0.5) / 0.35, 0, 1);
    this.wind = lerp(0.25, 1.3, this.rain);
  }

  get label() {
    if (this.storm > 0.05) return ['⛈️', 'Tempestade'];
    if (this.rain > 0.3) return ['🌧️', 'Chuva'];
    return [this.climate.icon, this.climate.name];
  }

  get flash() { return this.lightning.flash; }

  update(dt, center) {
    this.lightning.update(dt, this.storm, this.rain, center);
    // A pele encharca aos poucos e demora a secar.
    wetness.value += (Math.min(1, this.rain * 1.3) - wetness.value) * (1 - Math.exp(-dt * 0.25));
    const n = this.night, c = this.climate, sky = this.sky, u = sky.uniforms, glow = this.flash * (this.reduceFlash ? 0.05 : 0.5);
    const dusk = Math.sin(clamp(n * 1.6, 0, 1) * Math.PI) * (1 - this.rain * 0.65);
    const fog = this.scene.fog;
    fog.color.copy(this.haze).lerp(DUSK, dusk * 0.55).lerp(NIGHT_HAZE, n).lerp(FLASH, glow * 0.6);
    fog.far = lerp(c.fog, Math.min(c.fog, 64), Math.max(n * 0.9, this.rain * 0.5));
    u.uTop.value.copy(this.top).lerp(NIGHT_TOP, n).lerp(FLASH, glow * 0.5);
    u.uCloud.value.copy(CLOUD_DAY).lerp(CLOUD_RAIN, this.rain).lerp(DUSK, dusk * 0.4).lerp(CLOUD_NIGHT, n).lerp(FLASH, glow);
    u.uCover.value = lerp(c.cover, 1, this.rain);
    u.uHaze.value = c.veil * (1 - n * 0.6);
    sky.sun.color.copy(SUN).lerp(SUNSET, dusk).lerp(MOON, n);
    u.uGlow.value.copy(sky.sun.color).multiplyScalar(lerp(1, 0.01, n) * (1 - this.rain * 0.8));
    // Um fio de luar: a lanterna continua mandando, mas dá para ver o próprio corpo
    sky.sun.intensity = lerp(c.sun * (1 - this.rain * 0.45), 0.22, n) + glow * 3;
    sky.hemi.intensity = lerp(c.hemi, 0.26, n) + glow * 3;
    sky.hemi.color.setHex(0xdfeaf5).lerp(MOON, n);
    sky.offset.set(38, lerp(52, 34, Math.min(1, n * 2)), 24);
    // No escuro, o clarão vem do próprio raio e projeta sombras a partir dele.
    if (this.flash > 0.02 && n > 0.6) { sky.offset.copy(this.lightning.dir).multiplyScalar(62); sky.sun.color.copy(FLASH_TINT); }
    u.uFlash.value.set(...this.lightning.dir, this.flash * (this.reduceFlash ? 0.15 : 1));
    sky.update(dt, center);

    tint.copy(DROP).lerp(DROP_NIGHT, n).lerp(FLASH, Math.min(1, glow * 1.5));
    this.drops.update(dt, this.rain, this.wind, tint, lerp(0.6, 0.26, n) + glow * 0.5, center, this.quality);
  }

  dispose() {
    this.drops.dispose(); this.lightning.dispose();
    wetness.value = 0;
    this.sky.dispose();
  }
}

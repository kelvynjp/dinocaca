import { DINOS, WEAPONS } from './config.js';

const KEY = 'dinos-x-humanos:v1';

export const defaults = () => ({
  xp: 0, dinos: ['compsognato'], weapons: ['basico'],
  dino: 'compsognato', weapon: 'basico',
  best: { dino: 0, human: 0 },
  sound: true, reduceFlash: false,
});

/** Aceita qualquer entrada e devolve sempre um save válido. */
export function parseSave(text) {
  const d = defaults();
  let raw;
  try { raw = JSON.parse(text); } catch { return d; }
  if (!raw || typeof raw !== 'object') return d;
  const num = (v) => (Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0);
  const owned = (list, all, free) => {
    const got = Array.isArray(list) ? list : [];
    return all.map((x) => x.id).filter((id) => id === free || got.includes(id));
  };
  const s = {
    xp: num(raw.xp),
    dinos: owned(raw.dinos, DINOS, 'compsognato'),
    weapons: owned(raw.weapons, WEAPONS, 'basico'),
    best: { dino: num(raw.best?.dino), human: num(raw.best?.human) },
    sound: raw.sound !== false,
    reduceFlash: raw.reduceFlash === true,
  };
  s.dino = s.dinos.includes(raw.dino) ? raw.dino : d.dino;
  s.weapon = s.weapons.includes(raw.weapon) ? raw.weapon : d.weapon;
  return s;
}

export function loadSave() {
  try { return parseSave(localStorage.getItem(KEY)); } catch { return defaults(); }
}

export function storeSave(save) {
  try { localStorage.setItem(KEY, JSON.stringify(save)); return true; } catch { return false; }
}

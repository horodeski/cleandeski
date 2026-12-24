import { useEffect, useState, useSyncExternalStore } from 'react';

export const CYCLES = 4;
const MIN = 60_000;
const LENGTH = { focus: 25 * MIN, break: 5 * MIN };

/** O foco: 4 ciclos de 25 min, com pausas de 5. `endsAt` só existe enquanto o relógio anda. */
export interface Focus { phase: 'focus' | 'break'; cycle: number; left: number; endsAt: number | null }
export const START: Focus = { phase: 'focus', cycle: 1, left: LENGTH.focus, endsAt: null };

/** Onde o foco está em `now`. Avança sozinho entre foco e pausa, e para depois do último ciclo. */
export function at(f: Focus, now: number): Focus {
  while (f.endsAt !== null && f.endsAt <= now) {
    if (f.phase === 'focus' && f.cycle >= CYCLES) return START;
    const phase = f.phase === 'focus' ? 'break' : 'focus';
    f = { phase, cycle: f.cycle + (phase === 'focus' ? 1 : 0), left: LENGTH[phase], endsAt: f.endsAt + LENGTH[phase] };
  }
  return f.endsAt === null ? f : { ...f, left: f.endsAt - now };
}
export function toggled(f: Focus, now: number): Focus {
  const c = at(f, now);
  return c.endsAt === null ? { ...c, endsAt: now + c.left } : { ...c, endsAt: null };
}
/** Quanto do ciclo atual já passou, de 0 a 1. */
export const elapsed = (f: Focus) => 1 - f.left / LENGTH[f.phase];
export const clock = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
};

// Fica no navegador, para o relógio continuar ao trocar de tela ou recarregar.
const KEY = 'cleandeski.focus';
const listeners = new Set<() => void>();
let cache: { raw: string | null; value: Focus } = { raw: null, value: START };
function read(): Focus {
  let raw: string | null = null;
  try { raw = localStorage.getItem(KEY); } catch { return cache.value; }
  if (raw !== cache.raw) {
    let value = START;
    try { value = { ...START, ...(raw ? JSON.parse(raw) as Focus : {}) }; } catch { /* valor antigo ou inválido: recomeça */ }
    cache = { raw, value };
  }
  return cache.value;
}
function write(f: Focus) {
  const raw = JSON.stringify(f);
  try { localStorage.setItem(KEY, raw); cache = { raw, value: f }; } catch { cache = { ...cache, value: f }; }
  listeners.forEach(l => l());
}
function subscribe(l: () => void) {
  listeners.add(l);
  window.addEventListener('storage', l);
  return () => { listeners.delete(l); window.removeEventListener('storage', l); };
}

export function useFocus() {
  const saved = useSyncExternalStore(subscribe, read);
  const [, tick] = useState(0);
  const focus = at(saved, Date.now());
  const running = focus.endsAt !== null;
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => tick(n => n + 1), 1000);
    return () => clearInterval(t);
  }, [running]);
  return { focus, running, focusing: running && focus.phase === 'focus', toggle: () => write(toggled(read(), Date.now())), reset: () => write(START) };
}

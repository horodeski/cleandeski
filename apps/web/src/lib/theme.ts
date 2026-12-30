import { useSyncExternalStore } from 'react';

export type Theme = 'dark' | 'light' | 'system';
const KEY = 'cleandeski.theme';
const listeners = new Set<() => void>();

let choice: Theme | undefined;
/** Sem escolha, é o escuro. */
const current = (): Theme => {
  if (choice) return choice;
  try { const v = localStorage.getItem(KEY); return v === 'light' || v === 'system' ? v : 'dark'; } catch { return 'dark'; }
};

/** Chamado antes de desenhar a tela, para ela já abrir no tema escolhido. Sem `data-theme`, vale o tema do computador. */
export function applyTheme(t = current()) {
  if (t === 'system') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = t;
}
function setTheme(t: Theme) {
  applyTheme(t);
  try { localStorage.setItem(KEY, t); choice = undefined; } catch { choice = t; /* sem armazenamento, vale até recarregar */ }
  listeners.forEach(l => l());
}
function subscribe(l: () => void) { listeners.add(l); return () => { listeners.delete(l); }; }
export const useTheme = () => ({ theme: useSyncExternalStore(subscribe, current), setTheme });

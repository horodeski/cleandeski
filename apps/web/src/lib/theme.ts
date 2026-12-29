import { useSyncExternalStore } from 'react';

export type Theme = 'light' | 'dark';
const KEY = 'cleandeski.theme';
const listeners = new Set<() => void>();

const saved = (): Theme | null => {
  try { const v = localStorage.getItem(KEY); return v === 'light' || v === 'dark' ? v : null; } catch { return null; }
};
const system = () => window.matchMedia?.('(prefers-color-scheme: dark)');
/** Sem escolha, segue o computador. */
const current = (): Theme => (document.documentElement.dataset.theme as Theme | undefined) ?? (system()?.matches ? 'dark' : 'light');

/** Chamado antes de desenhar a tela, para ela já abrir no tema escolhido. */
export function applyTheme() {
  const t = saved();
  if (t) document.documentElement.dataset.theme = t;
}
function setTheme(t: Theme) {
  document.documentElement.dataset.theme = t;
  try { localStorage.setItem(KEY, t); } catch { /* sem armazenamento, vale até recarregar */ }
  listeners.forEach(l => l());
}
function subscribe(l: () => void) {
  const mq = system();
  listeners.add(l);
  mq?.addEventListener('change', l);
  return () => { listeners.delete(l); mq?.removeEventListener('change', l); };
}
export function useTheme() {
  const theme = useSyncExternalStore(subscribe, current);
  return { theme, toggle: () => setTheme(theme === 'dark' ? 'light' : 'dark') };
}

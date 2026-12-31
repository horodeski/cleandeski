import { isQuiet, type Notice, type Prefs, type State } from '@cleandeski/shared';

/** Um aviso pronto para aparecer. */
export interface Recado { id: string; title: string; text: string; to: string }

/** O que já apareceu, por aviso. Fica no navegador, e vale para todas as abas. */
const KEY = 'cleandeski.avisados';
let memory: string[] | null = null;
export function readDone(): string[] | null {
  try { const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? 'null'); return Array.isArray(v) ? v as string[] : null; } catch { return memory; }
}
export function writeDone(ids: string[]) {
  memory = ids;
  try { localStorage.setItem(KEY, JSON.stringify(ids)); } catch { /* sem armazenamento, vale até recarregar */ }
}

const channels = (n: Notice, p: Prefs) => (n.kind === 'budget' || n.kind === 'digest' ? { app: true, system: true } : p.notices[n.kind]);

/** Os avisos que podem sair agora. No "Não incomodar", todos esperam. */
export function due(notices: Notice[], done: string[], prefs: Prefs, now: Date) {
  if (isQuiet(prefs.quiet, now)) return [];
  return notices.filter(n => !done.includes(n.id)).map(n => ({ ...n, ...channels(n, prefs) }));
}

function where(n: Notice, s: State) {
  if (n.kind === 'budget') return '/preferencias';
  if (n.issue === null && (n.kind === 'plan' || n.kind === 'error')) return '/comecar'; // a proposta de um projeto novo
  if (n.issue === null || n.kind === 'drawer') return '/';
  if (n.kind === 'new') return `/?tarefa=${n.issue}`;
  return n.kind === 'question' && s.proposals[n.issue]?.status === 'pending' ? `/refinar/${n.issue}` : `/issue/${n.issue}`;
}

/** Acima disso, os avisos que ficaram guardados chegam numa mensagem só. */
const MANY = 3;
export function toRecados(list: Notice[], s: State): Recado[] {
  if (list.length > MANY) return [{ id: list.at(-1)!.id, title: 'Cleandeski', text: `${list.length} avisos chegaram enquanto você estava fora. O último: ${list.at(-1)!.text}`, to: '/' }];
  return list.map(n => ({ id: n.id, title: n.issue === null ? 'Cleandeski' : `Cleandeski · #${n.issue}`, text: n.text, to: where(n, s) }));
}

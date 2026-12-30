import type { Issue, Size, State } from '@cleandeski/shared';

export const rel = (iso: string | null | undefined) => {
  if (!iso) return '—';
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (m < 1) return 'agora';
  if (m < 60) return `há ${m} min`;
  const h = Math.floor(m / 60);
  return h < 24 ? `há ${h} h${m % 60 ? ` ${m % 60}` : ''}` : new Date(iso).toLocaleDateString('pt-BR');
};
/** Há quanto tempo, numa medida só: "há 5 dias", "há 3 sem.". */
export const ago = (iso: string | null | undefined, now = Date.now()) => {
  const m = Math.floor((now - Date.parse(iso ?? '')) / 60000);
  if (Number.isNaN(m)) return '—';
  if (m < 1) return 'agora';
  if (m < 60) return `há ${m} min`;
  const d = Math.floor(m / 1440);
  if (d < 1) return `há ${Math.floor(m / 60)} h`;
  if (d < 7) return `há ${plural(d, 'dia', 'dias')}`;
  if (d < 30) return `há ${Math.floor(d / 7)} sem.`;
  return d < 365 ? `há ${plural(Math.floor(d / 30), 'mês', 'meses')}` : `há ${plural(Math.floor(d / 365), 'ano', 'anos')}`;
};
export const time = (iso: string) => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
export const dayMonth = (d: Date) => d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
/** A segunda-feira da semana, à meia-noite. */
export const mondayOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7));
/** Como o tamanho aparece na tela: a palavra inteira. */
export const SIZE_NAME: Record<Size, string> = { P: 'pequena', M: 'média', G: 'grande' };
/** Tarefa rasa: pouca descrição e sem critério de aceite. O mesmo critério do servidor. */
export const isShallow = (body: string) => body.trim().length < 160 && !/pronto quando|crit[eé]rios? de aceite/i.test(body);
/** Passa pelo PO antes do Tech Lead. Igual ao que o servidor decide quando a tarefa vai para a Mesa. */
export const goesToPO = (i: Issue, s: State) => {
  const status = s.proposals[i.number]?.status;
  if (status === 'pending' || status === 'refining') return true;
  return s.settings.roles.po?.enabled !== false && status !== 'accepted' && isShallow(i.body);
};

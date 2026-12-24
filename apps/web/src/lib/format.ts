import type { Issue, Proposal } from '@cleandeski/shared';

export const rel = (iso: string | null | undefined) => {
  if (!iso) return '—';
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (m < 1) return 'agora';
  if (m < 60) return `há ${m} min`;
  const h = Math.floor(m / 60);
  return h < 24 ? `há ${h} h${m % 60 ? ` ${m % 60}` : ''}` : new Date(iso).toLocaleDateString('pt-BR');
};
export const time = (iso: string) => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
export const dayMonth = (d: Date) => d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
/** A segunda-feira da semana, à meia-noite. */
export const mondayOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7));
/** Issue rasa: pouca descrição e sem critério de aceite. O mesmo critério do servidor. */
export const isShallow = (body: string) => body.trim().length < 160 && !/pronto quando|crit[eé]rios? de aceite/i.test(body);
/** Falta refinar: é rasa e ainda não tem proposta, ou o PO parou com erro. */
export const needsRefining = (i: Issue, p?: Proposal) => isShallow(i.body) && (!p || p.status === 'error');

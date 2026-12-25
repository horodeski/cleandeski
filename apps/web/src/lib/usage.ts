import type { Usage } from '@cleandeski/shared';
import { mondayOf } from './format';

export const costOf = (list: Usage[]) => list.reduce((a, u) => a + u.costUsd, 0);

/** "US$ 0,42". Um valor pequeno não vira zero. */
export const money = (usd: number) => (usd > 0 && usd < 0.01 ? 'menos de US$ 0,01' : usd.toLocaleString('pt-BR', { style: 'currency', currency: 'USD' }));
export const compact = (n: number) => n.toLocaleString('pt-BR', { notation: 'compact', maximumFractionDigits: 1 });

/** O dia e a semana são os do seu relógio. A semana começa na segunda. */
export function usageSince(list: Usage[], period: 'day' | 'week', now = new Date()) {
  const from = period === 'day' ? new Date(now.getFullYear(), now.getMonth(), now.getDate()) : mondayOf(now);
  return list.filter(u => new Date(u.at) >= from);
}

/** Uma linha por tarefa, da que mais gastou para a que menos gastou. */
export function byIssue(list: Usage[]) {
  const groups = new Map<number | null, Usage[]>();
  for (const u of list) groups.set(u.issue, [...(groups.get(u.issue) ?? []), u]);
  return [...groups].map(([issue, items]) => ({ issue, cost: costOf(items) })).sort((a, b) => b.cost - a.cost);
}

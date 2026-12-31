import type { Changes, Delivery, State, Step } from '@cleandeski/shared';

/** Ninguém escreve estes arquivos: contar as linhas deles inflaria a entrega. */
const LOCK = /(^|\/)(package-lock\.json|yarn\.lock|pnpm-lock\.yaml|bun\.lockb?|composer\.lock|Cargo\.lock|poetry\.lock)$/;

export function codeSize({ files }: Changes): Delivery['code'] {
  const own = files.filter(f => !LOCK.test(f.path));
  const sum = (k: 'additions' | 'deletions') => own.reduce((a, f) => a + f[k], 0);
  return { files: own.length, additions: sum('additions'), deletions: sum('deletions') };
}

/** Soma os trechos do caminho. O tempo parado (backlog, erro) não conta para ninguém. */
export function timeOf(trail: Step[], end: string): NonNullable<Delivery['time']> {
  const sum = (status: Step['status']) => trail.reduce((a, x, i) => (x.status === status ? a + Math.max(0, Date.parse(trail[i + 1]?.at ?? end) - Date.parse(x.at)) : a), 0);
  return { agentsMs: sum('working'), waitingMs: sum('waiting') };
}

/** Quantas vezes o plano ou o código voltou para o agente depois de chegar na pessoa. Repetir por erro não conta. */
export const redosOf = (trail: Step[]) => trail.filter((x, i) => {
  const before = trail[i - 1];
  return x.status === 'working' && before?.status === 'waiting' && (x.phase === 'plan' ? before.phase === 'plan' : x.phase === 'build' && before.phase === 'preview');
}).length;

export function buildDelivery(s: State, d: Pick<Delivery, 'issue' | 'title' | 'prUrl' | 'at' | 'code'>): Delivery {
  const trail = s.trail[d.issue], from = trail?.[0]?.at ?? '';
  const costUsd = s.usage.filter(u => u.issue === d.issue && u.at >= from).reduce((a, u) => a + u.costUsd, 0);
  return { ...d, repo: s.settings.repo, costUsd, ...(trail && { time: timeOf(trail, d.at), redos: redosOf(trail) }) };
}

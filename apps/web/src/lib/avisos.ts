import { useEffect, useState } from 'react';
import type { Door, Overview, RunState } from '@cleandeski/shared';

export type Aviso = { keys: string[] } & ({ kind: 'error'; run: RunState } | { kind: 'door'; door: Door });

/** Os avisos do sino, erros primeiro. As chaves dizem o que já foi limpo: um erro novo ou outra issue na porta avisa de novo. */
export function buildAvisos(o: Overview): Aviso[] {
  return [
    ...o.running.filter(r => r.status === 'error').map(run => ({ kind: 'error' as const, run, keys: [`erro:${run.issue}:${run.updatedAt}`] })),
    ...o.doors.filter(d => d.count > 0).map(door => ({ kind: 'door' as const, door, keys: door.items.map(i => `porta:${door.n}:${i.issue}`) })),
  ];
}

// Fica no navegador: limpar um aviso não decide nada, a issue continua esperando na porta.
const KEY = 'cleandeski.avisos';
function read(): string[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(v) ? v as string[] : [];
  } catch { return []; }
}

export function useAvisos(o: Overview | undefined) {
  const [cleared, setCleared] = useState(read);
  const save = (keys: string[]) => {
    try { localStorage.setItem(KEY, JSON.stringify(keys)); } catch { /* sem armazenamento: vale só nesta tela */ }
    setCleared(keys);
  };
  const all = o ? buildAvisos(o) : [];
  const current = all.flatMap(a => a.keys);
  // O que já saiu da lista é esquecido, para avisar de novo se voltar (um plano refeito, por exemplo).
  const kept = cleared.filter(k => current.includes(k));
  const stale = !!o && kept.length < cleared.length;
  useEffect(() => { if (stale) save(kept); });
  return { avisos: all.filter(a => !a.keys.length || a.keys.some(k => !cleared.includes(k))), clear: () => save(current) };
}

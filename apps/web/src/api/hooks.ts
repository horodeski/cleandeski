import { useEffect } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './client';

export const keys = { overview: ['overview'] as const, state: ['state'] as const };

export const useOverview = () => useQuery({ queryKey: keys.overview, queryFn: api.overview });
export const useAppState = () => useQuery({ queryKey: keys.state, queryFn: api.state });
/** Como estão o GitHub, o Claude e o clone. */
export const useConnection = () => useQuery({ queryKey: ['connection'], queryFn: api.connection });
/** A pasta docs/ do repositório, com o que os agentes escreveram e espera a pessoa. */
export const useDocs = () => useQuery({ queryKey: ['docs'], queryFn: api.docs });
/** O que o Dev mudou nesta tarefa. */
export const useChanges = (n: number) => useQuery({ queryKey: ['changes', n], queryFn: () => api.changes(n) });

/** Qualquer ação: chama a API e atualiza a tela. Os erros aparecem num aviso, não somem. */
export function useAction<A extends unknown[], R>(fn: (...args: A) => Promise<R>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (args: A) => fn(...args),
    onSettled: () => qc.invalidateQueries(),
  });
}

/** Escuta o servidor: quando um agente termina um passo, a tela se atualiza sozinha. */
export function useLiveUpdates() {
  const qc = useQueryClient();
  useEffect(() => {
    if (typeof EventSource === 'undefined') return;
    const es = new EventSource('/api/events');
    let t: ReturnType<typeof setTimeout> | undefined;
    es.addEventListener('change', () => { clearTimeout(t); t = setTimeout(() => qc.invalidateQueries(), 120); });
    return () => { clearTimeout(t); es.close(); };
  }, [qc]);
}

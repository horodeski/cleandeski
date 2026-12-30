import { useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { Prefs } from '@cleandeski/shared';
import { api } from '../../api/client';
import { keys, useAppState } from '../../api/hooks';

/** As preferências, que salvam sozinhas. Enquanto algo está a caminho, vale o que a pessoa escolheu, e não o que o servidor ainda diz. */
export function usePrefs() {
  const { data: s } = useAppState();
  const qc = useQueryClient();
  const [draft, setDraft] = useState<Prefs>();
  const [error, setError] = useState<unknown>();
  const latest = useRef<Prefs>(undefined);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const waiting = useRef(0);

  const save = (patch: Partial<Prefs>) => {
    const base = latest.current ?? s?.settings.prefs;
    if (!base) return;
    const next = { ...base, ...patch };
    latest.current = next;
    setDraft(next);
    setError(undefined);
    waiting.current++;
    // Um de cada vez, na ordem dos cliques.
    queue.current = queue.current.then(() => api.settings({ prefs: next })).catch(setError).then(async () => {
      if (--waiting.current) return;
      await qc.invalidateQueries({ queryKey: keys.state });
      if (waiting.current) return;
      latest.current = undefined;
      setDraft(undefined);
    });
  };
  return { prefs: draft ?? s?.settings.prefs, usage: s?.usage ?? [], saving: draft !== undefined, error, save };
}

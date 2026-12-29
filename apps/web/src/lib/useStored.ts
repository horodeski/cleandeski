import { useState } from 'react';

/** Um estado que continua igual ao voltar para a tela. */
export function useStored<T>(key: string, initial: T) {
  const id = `cleandeski.${key}`;
  const [value, setValue] = useState<T>(() => {
    try { return JSON.parse(localStorage.getItem(id) ?? 'null') ?? initial; } catch { return initial; }
  });
  const set = (v: T) => {
    setValue(v);
    try { localStorage.setItem(id, JSON.stringify(v)); } catch { /* sem armazenamento, vale até recarregar */ }
  };
  return [value, set] as const;
}

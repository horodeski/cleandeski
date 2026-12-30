import { useEffect, useRef } from 'react';

/** Atalhos de uma tecla. Ignorados enquanto você digita num campo. Com uma folha por cima da tela, só valem os dela (`modal`). */
export function useHotkeys(map: Record<string, () => void>, enabled = true, modal = false) {
  const ref = useRef(map);
  ref.current = map;
  useEffect(() => {
    if (!enabled) return;
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return;
      if (!modal && document.querySelector('.detalhe')) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const fn = ref.current[e.key.toLowerCase()] ?? ref.current[e.key];
      if (fn) { e.preventDefault(); fn(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [enabled, modal]);
}

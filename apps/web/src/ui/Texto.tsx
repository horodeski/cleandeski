import { useLayoutEffect, useRef } from 'react';

/** Um texto da folha que se edita no lugar: clicar já é escrever. Sem `onChange`, é só leitura. Com `multiline`, Enter quebra a linha. */
export function Texto({ value, label, onChange, autoFocus, placeholder, multiline }: { value: string; label: string; onChange?: (v: string) => void; autoFocus?: boolean; placeholder?: string; multiline?: boolean }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => { el.style.height = '0'; el.style.height = `${el.scrollHeight}px`; };
    fit();
    // A altura muda junto com a largura, e quando a fonte termina de carregar.
    let width = el.clientWidth;
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => { if (el.clientWidth !== width) { width = el.clientWidth; fit(); } });
    ro?.observe(el);
    void document.fonts?.ready.then(fit);
    return () => ro?.disconnect();
  }, [value, onChange === undefined]);
  if (!onChange) return <span className="texto">{value}</span>;
  return (
    <span className="texto edit">
      <textarea ref={ref} rows={1} aria-label={label} title="Clique para editar" placeholder={placeholder} autoFocus={autoFocus} value={value}
        onChange={e => onChange(multiline ? e.target.value : e.target.value.replace(/\n/g, ' '))}
        onKeyDown={e => { if ((e.key === 'Enter' && !multiline) || e.key === 'Escape') { e.preventDefault(); e.currentTarget.blur(); } }} />
    </span>
  );
}

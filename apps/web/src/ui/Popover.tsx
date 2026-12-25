import { useEffect, useRef, useState, type ReactNode } from 'react';

/** Um botão que abre um painel pequeno. Fecha com Esc, com um clique fora ou ao escolher algo. */
export function Popover({ label, trigger, className, side = 'down', tour, children }: { label: string; trigger: ReactNode; className?: string; side?: 'down' | 'right'; tour?: string; children: (close: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); window.removeEventListener('keydown', onKey); };
  }, [open]);
  return (
    <span className="pop" ref={ref}>
      <button type="button" className={className} aria-label={label} {...(side === 'right' ? { 'data-tip': label } : { title: label })} aria-expanded={open} data-tour={tour} onClick={() => setOpen(!open)}>{trigger}</button>
      {open && <div className={`pop-panel pop-${side}`}>{children(() => setOpen(false))}</div>}
    </span>
  );
}

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';

/** O respiro embaixo do papel, no fim da rolagem. */
const FOOT = 24;

/**
 * As folhas empilhadas. A de `cur` fica por cima; a outra, embaixo, desfocada e sem resposta.
 * Não há barra de rolagem: a roda, o arrasto e o foco do teclado movem o próprio papel.
 */
export function Pilha({ cur, folhas }: { cur: string; folhas: { id: string; el: ReactNode }[] }) {
  const root = useRef<HTMLDivElement>(null);
  const move = useRef<(to: number | ((off: number) => number)) => void>(() => {});
  // Só anima quando a pessoa troca de folha, e não ao chegar na tela.
  const [seen, setSeen] = useState({ cur, moved: false });
  if (seen.cur !== cur) setSeen({ cur, moved: true });

  useEffect(() => {
    const el = root.current!;
    let off = 0;
    const setOff = (to: number | ((off: number) => number)) => {
      const view = el.clientHeight, height = (el.querySelector<HTMLElement>('.cfg-folha:not(.baixo)')?.offsetHeight ?? 0) + FOOT;
      const max = Math.max(0, height - view), part = max ? view / height : 1;
      off = Math.min(max, Math.max(0, typeof to === 'function' ? to(off) : to));
      // Direto no elemento: a cada passo da roda, o React não precisa refazer as folhas.
      el.style.setProperty('--off', `${-off}px`);
      el.style.setProperty('--marca-h', `${part * 100}%`);
      el.style.setProperty('--marca-y', `${max ? (off / max) * (1 - part) * 100 : 0}%`);
      el.classList.toggle('cabe', !max);
    };
    move.current = setOff;

    const wheel = (e: WheelEvent) => {
      if (e.ctrlKey) return; // zoom da página
      e.preventDefault();
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? el.clientHeight : 1;
      setOff(o => o + e.deltaY * unit);
    };
    let drag: { y: number; off: number } | undefined;
    const down = (e: PointerEvent) => {
      if (e.button !== 0 || (e.target as Element).closest('button, input, select, a, label')) return;
      drag = { y: e.clientY, off };
      el.classList.add('arrasta');
    };
    const drags = (e: PointerEvent) => { if (drag) setOff(drag.off + drag.y - e.clientY); };
    const up = () => { drag = undefined; el.classList.remove('arrasta'); };
    /** O Tab pode levar o foco para uma parte do papel que está fora da base. */
    const focus = (e: FocusEvent) => {
      const t = e.target as HTMLElement;
      if (!t.matches(':focus-visible')) return;
      const box = t.getBoundingClientRect(), top = box.top - el.querySelector('.cfg-pilha')!.getBoundingClientRect().top;
      setOff(o => (top - 40 < o ? top - 40 : Math.max(o, top + box.height + 40 - el.clientHeight)));
    };
    const fit = () => setOff(o => o);

    el.addEventListener('wheel', wheel, { passive: false });
    el.addEventListener('pointerdown', down);
    el.addEventListener('focusin', focus);
    window.addEventListener('pointermove', drags);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    window.addEventListener('resize', fit);
    const size = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(fit);
    [el, ...el.querySelectorAll('.cfg-folha')].forEach(x => size?.observe(x));
    return () => {
      el.removeEventListener('wheel', wheel);
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('focusin', focus);
      window.removeEventListener('pointermove', drags);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      window.removeEventListener('resize', fit);
      size?.disconnect();
    };
  }, []);
  useLayoutEffect(() => { move.current(0); }, [cur]);
  useEffect(() => { move.current(o => o); }, [cur]); // na primeira vez, `move` só existe depois do efeito de cima

  return (
    <div className="cfg" ref={root} data-testid="pilha">
      <div className={`cfg-pilha ${seen.moved ? 'trocou' : ''}`}>
        {folhas.map(f => {
          const under = f.id !== cur;
          return (
            <article key={f.id} className={`cfg-folha ${f.id} ${under ? 'baixo' : ''}`} data-testid={`folha-${f.id}`} inert={under} aria-hidden={under}>
              <span className="cfg-dobra" />
              <span className="cfg-trilho" aria-hidden="true"><i /></span>
              {f.el}
            </article>
          );
        })}
      </div>
    </div>
  );
}

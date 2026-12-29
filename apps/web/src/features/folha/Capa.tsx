import { useState, type PointerEvent } from 'react';
import { createPortal } from 'react-dom';

/** Cobre uma folha que não está aberta: o clique a traz para a frente, e a etiqueta que segue o mouse diz qual é. */
export function Capa({ label, onOpen }: { label: string; onOpen: () => void }) {
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  // No toque não há mouse para seguir.
  const follow = (e: PointerEvent) => { if (e.pointerType !== 'touch') setAt({ x: e.clientX, y: e.clientY }); };
  // Perto da borda direita, a etiqueta passa para o outro lado do mouse.
  const flip = at !== null && at.x > window.innerWidth - 220;
  return <>
    <button type="button" className="cover" aria-label={label} onClick={onOpen} onPointerEnter={follow} onPointerMove={follow} onPointerLeave={() => setAt(null)} />
    {/* Fora da folha: dentro dela, a etiqueta sairia torta e desfocada junto. */}
    {at && createPortal(<span className="etiqueta" aria-hidden="true" style={{ transform: `translate(${at.x + (flip ? -14 : 14)}px, ${at.y + 18}px)${flip ? ' translateX(-100%)' : ''}` }}>{label}</span>, document.body)}
  </>;
}

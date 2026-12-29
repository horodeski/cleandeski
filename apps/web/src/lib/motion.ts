/** Quem prefere menos movimento não vê as animações. */
export const lessMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
const EASE = 'cubic-bezier(.2, .8, .2, 1)';

/** De onde a folha sai: o lugar dela na Mesa que está atrás. Sem ela na Mesa, cresce do próprio centro. */
function fromDesk(el: HTMLElement, issue: number): Keyframe {
  const to = el.getBoundingClientRect();
  const from = document.querySelector(`[data-folha="${issue}"]`)?.getBoundingClientRect();
  if (!from?.width || !to.width) return { transform: 'scale(.94)', opacity: 0 };
  // Uma linha da Lista é mais larga que a folha: ela sai pequena, do meio da linha.
  if (from.width > to.width / 2) return { transform: `translate(${from.left + (from.width - to.width * .3) / 2 - to.left}px, ${from.top - to.top}px) scale(.3)`, opacity: 0 };
  return { transform: `translate(${from.left - to.left}px, ${from.top - to.top}px) scale(${from.width / to.width})`, opacity: .3 };
}

export function zoomIn(el: HTMLElement, issue: number) {
  if (lessMotion()) return;
  el.animate?.([{ transformOrigin: '0 0', ...fromDesk(el, issue) }, { opacity: 1, offset: .45 }, { transformOrigin: '0 0', transform: 'none', opacity: 1 }], { duration: 480, easing: EASE });
}
/** A folha volta para o lugar dela, e só então a tela troca. */
export function zoomOut(el: HTMLElement | null, issue: number, then: () => void) {
  if (!el?.animate || lessMotion()) return then();
  const a = el.animate([{ transformOrigin: '0 0', transform: 'none', opacity: 1 }, { transformOrigin: '0 0', ...fromDesk(el, issue) }], { duration: 280, easing: 'cubic-bezier(.4, 0, .6, 1)', fill: 'forwards' });
  a.finished.then(then, then);
}

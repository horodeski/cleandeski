/** Quem prefere menos movimento não vê as animações. */
export const lessMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
const EASE = 'cubic-bezier(.2, .8, .2, 1)';

/** O lugar de uma folha na Mesa: o número da tarefa, ou `COMECO`, as sugestões para um projeto novo. */
export type Lugar = number | typeof COMECO;
export const COMECO = 'comeco';

/** De onde a folha sai: o lugar dela na Mesa que está atrás. Sem ela na Mesa, cresce do próprio centro. */
function fromDesk(el: HTMLElement, place: Lugar): Keyframe {
  const to = el.getBoundingClientRect();
  const from = document.querySelector(`[data-folha="${place}"]`)?.getBoundingClientRect();
  if (!from?.width || !to.width) return { transform: 'scale(.94)', opacity: 0 };
  // Uma linha da Lista é mais larga que a folha: ela sai pequena, do meio da linha.
  if (from.width > to.width / 2) return { transform: `translate(${from.left + (from.width - to.width * .3) / 2 - to.left}px, ${from.top - to.top}px) scale(.3)`, opacity: 0 };
  return { transform: `translate(${from.left - to.left}px, ${from.top - to.top}px) scale(${from.width / to.width})`, opacity: .3 };
}

export function zoomIn(el: HTMLElement, place: Lugar) {
  if (lessMotion()) return;
  el.animate?.([{ transformOrigin: '0 0', ...fromDesk(el, place) }, { opacity: 1, offset: .45 }, { transformOrigin: '0 0', transform: 'none', opacity: 1 }], { duration: 480, easing: EASE });
}
/** A folha volta para o lugar dela, e só então a tela troca. */
export function zoomOut(el: HTMLElement | null, place: Lugar, then: () => void) {
  if (!el?.animate || lessMotion()) return then();
  const a = el.animate([{ transformOrigin: '0 0', transform: 'none', opacity: 1 }, { transformOrigin: '0 0', ...fromDesk(el, place) }], { duration: 280, easing: 'cubic-bezier(.4, 0, .6, 1)', fill: 'forwards' });
  a.finished.then(then, then);
}

/** Como a folha solta fica na mesa vazia: um pouco torta. */
const TORTA = 'rotate(-1.3deg)';
/** A folha solta cai em cima da mesa vazia. */
export function cair(el: HTMLElement) {
  if (lessMotion()) return;
  el.animate?.([{ transform: 'translateY(-46px) rotate(2.4deg) scale(1.05)', opacity: 0 }, { opacity: 1, offset: .5 }, { transform: TORTA, opacity: 1 }], { duration: 620, easing: EASE });
}
/** A mesma folha se endireita e cresce: é a ficha do projeto. */
export function endireitar(el: HTMLElement) {
  if (lessMotion()) return;
  el.animate?.([{ transform: `${TORTA} scale(.88, .95)` }, { transform: 'none' }], { duration: 480, easing: EASE });
}
/** Uma linha que acabou de mudar: pisca em amarelo e volta. */
export function piscar(el: HTMLElement) {
  if (lessMotion()) return;
  const on = 'color-mix(in srgb, var(--a-line) 38%, transparent)';
  el.animate?.([{ backgroundColor: on }, { backgroundColor: on, offset: .25 }, { backgroundColor: 'transparent' }], { duration: 1100, easing: 'ease-out' });
}

import { useLayoutEffect, useRef, type RefObject } from 'react';
import { lessMotion } from '../../lib/motion';
import type { Parked } from './mesa';

/** Onde uma folha está na tela. */
export interface Place { left: number; top: number; width: number; height: number }

const FLIGHT = 480;
const SLIDE = 'cubic-bezier(.25, 1.15, .4, 1)'; // passa um pouco do lugar e volta
const still = (el: Element | null | undefined) => !el?.animate || lessMotion();

/** O que muda de lugar: as folhas e as linhas (m), as pastas (p) e o que está na gaveta (g). */
function cards(root: HTMLElement) {
  const all = new Map<string, HTMLElement>();
  root.querySelectorAll<HTMLElement>('.desk [data-folha]').forEach(el => all.set(`m${el.dataset.folha}`, el));
  root.querySelectorAll<HTMLElement>('.pasta').forEach(el => all.set(`p${el.dataset.testid}`, el));
  root.querySelectorAll<HTMLElement>('[data-guardada]').forEach(el => all.set(`g${el.dataset.guardada}`, el));
  return all;
}
const measure = (root: HTMLElement) => new Map([...cards(root)].map(([k, el]) => [k, { el, at: el.getBoundingClientRect() as Place }]));

/** Uma linha da Lista é bem mais larga: com a mesma inclinação, as pontas dela varreriam a tela. */
const tiltFor = (at: Place, deg: number) => Math.min(deg, 850 / at.width);

/** Uma cópia da folha, solta por cima de `root`: dentro da coluna, a rolagem a cortaria no caminho. */
export function copy(root: HTMLElement, el: HTMLElement, at: Place) {
  const base = root.getBoundingClientRect();
  const box = document.createElement('div');
  box.className = 'voo';
  box.setAttribute('aria-hidden', 'true');
  box.inert = true;
  Object.assign(box.style, { left: `${at.left - base.left}px`, top: `${at.top - base.top}px`, width: `${at.width}px`, height: `${at.height}px` });
  const sheet = el.cloneNode(true) as HTMLElement;
  for (const a of ['data-folha', 'data-guarda', 'data-guardada', 'draggable', 'inert']) sheet.removeAttribute(a);
  sheet.classList.remove('dragging', 'dim');
  box.append(sheet);
  root.append(box);
  return { box, sheet };
}
type Copy = ReturnType<typeof copy>;
const gone = (a: Animation, { box }: Copy) => { const end = () => box.remove(); a.finished.then(end, end); };

/** A faixa afunda e volta; o puxador e o número acompanham. */
function bump(bar: HTMLElement) {
  bar.animate([{ transform: 'none' }, { transform: 'translateY(5px)', offset: .3 }, { transform: 'translateY(-2px)', offset: .65 }, { transform: 'none' }], { duration: 380, easing: 'ease-out' });
  bar.querySelector('.puxador')?.animate([{ transform: 'none' }, { transform: 'scaleX(1.25)', offset: .3 }, { transform: 'none' }], { duration: 380, easing: 'ease-out' });
  bar.querySelector('b')?.animate([{ transform: 'none' }, { transform: 'scale(1.35)', offset: .35 }, { transform: 'none' }], { duration: 380, easing: 'ease-out' });
}

/** A folha voa de onde estava até o lugar novo, passa um pouco dele e assenta. */
function landOn(root: HTMLElement, el: HTMLElement, from: Place, solid?: boolean) {
  const to = el.getBoundingClientRect();
  if (!to.width) return;
  const c = copy(root, el, to);
  const x = from.left + from.width / 2 - (to.left + to.width / 2), y = from.top + from.height / 2 - (to.top + to.height / 2);
  const scale = Math.max(.3, Math.min(1.15, from.width / to.width)), tilt = tiltFor(to, 4) * (x > 0 ? -1 : 1);
  const a = c.box.animate([{ transform: `translateX(${x}px)` }, { transform: 'none' }], { duration: FLIGHT, easing: 'cubic-bezier(.4, 0, .3, 1)', fill: 'both' });
  c.sheet.animate([
    { transform: `translateY(${y}px) scale(${scale})`, opacity: solid ? 1 : .5, easing: 'cubic-bezier(.3, .4, .3, 1)' },
    { opacity: 1, offset: .2 },
    { transform: `translateY(${y > 0 ? -12 : 8}px) rotate(${tilt}deg) scale(1.04)`, opacity: 1, offset: .7, easing: 'ease-in-out' },
    { transform: 'none', opacity: 1 },
  ], { duration: FLIGHT, fill: 'both' });
  gone(a, c);
  // A de verdade espera escondida. Quando a animação acaba, ela aparece sozinha.
  el.animate([{ opacity: 0 }, { opacity: 0 }], { duration: FLIGHT });
}

/** O que mudou de lugar desliza até o novo, uma folha logo depois da outra. */
function slide(now: Map<string, HTMLElement>, before: ReturnType<typeof measure>) {
  const moves = [...now].flatMap(([k, el]) => {
    const was = before.get(k)?.at;
    if (!was?.width) return [];
    const at = el.getBoundingClientRect();
    return [{ el, x: was.left - at.left, y: was.top - at.top }];
  });
  let i = 0;
  for (const { el, x, y } of moves) {
    // A linha já anda junto com a pasta dela: só conta o que ela andou a mais.
    const home = moves.find(m => m.el !== el && m.el.matches('.pasta') && m.el.contains(el));
    const dx = x - (home?.x ?? 0), dy = y - (home?.y ?? 0);
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue;
    el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], { duration: 420, delay: Math.min(i++ * 22, 160), easing: SLIDE, fill: 'backwards', id: 'desliza' });
  }
}

/** A folha que a pessoa soltou na Mesa, onde ela ficou, e como tirar da tela a que estava na mão. */
export interface Dropped { issue: number; at?: Place; done: () => void }

/** Quando a gaveta muda, as folhas deslizam até o lugar novo, e a que foi puxada de volta voa até a Mesa. */
export function useVoo(root: RefObject<HTMLElement | null>, drawer: Parked[], open: boolean, dropped: RefObject<Dropped | undefined>, off?: boolean) {
  const key = drawer.map(x => x.sheet.issue).join();
  const last = useRef(key);
  // Lido durante o render, com a tela ainda como estava: depois, as folhas já trocaram de lugar.
  const before = !off && key !== last.current && root.current && !still(root.current) ? measure(root.current) : undefined;

  useLayoutEffect(() => {
    const was = last.current.split(',').filter(Boolean), is = key.split(',');
    last.current = key;
    const el = root.current;
    if (!before || !el) return;
    const now = cards(el);
    // O lugar de verdade de cada uma, sem a animação que ainda estiver no meio.
    now.forEach(x => x.getAnimations().forEach(a => { if (a.id === 'desliza') a.cancel(); }));
    const back = was.filter(n => !is.includes(n) && now.has(`m${n}`));
    now.get(`m${back[0]}`)?.scrollIntoView({ block: 'nearest' });
    slide(now, before);
    for (const n of back) {
      const card = now.get(`m${n}`)!, bar = el.querySelector<HTMLElement>('.gaveta')!;
      // Numa pasta fechada a linha não aparece: a pasta abre e a mostra.
      const mine = dropped.current?.issue === Number(n) ? dropped.current : undefined;
      if (!card.closest('.pasta:not(.aberta)')) landOn(el, card, mine?.at ?? ((open && before.get(`g${n}`)?.at) || bar.getBoundingClientRect()), Boolean(mine?.at));
      if (mine) { mine.done(); dropped.current = undefined; }
      bump(bar);
    }
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
}

import { lessMotion } from '../../lib/motion';
import { copy, type Place } from './voo';

/** A folha que está na mão da pessoa. */
export interface Hand {
  /** Está em cima da gaveta: encolhe um pouco, pronta para caber. */
  over: (yes: boolean) => void;
  /** Soltou na Mesa: espera parada no lugar, até a tela mudar. Diz onde ficou. */
  hold: () => Place | undefined;
  /** Some na hora. */
  drop: () => void;
  /** Soltou em outro lugar: a folha volta para onde estava. */
  back: () => Promise<void>;
}

/** O navegador desenharia uma foto parada da folha. No lugar dela vai esta imagem vazia. */
const empty = typeof Image === 'undefined' ? undefined : new Image();
if (empty) empty.src = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

/** Uma mola: puxa o valor até o alvo, e passa um pouco dele quanto menor for o freio. */
const spring = (v: { at: number; speed: number }, to: number, pull: number, brake: number, dt: number) => {
  v.speed += ((to - v.at) * pull - v.speed * brake) * dt;
  v.at += v.speed * dt;
};

/** Pega a folha pelo ponto do clique. Ela segue o mouse com um pouco de peso e pende para o lado do movimento. */
export function pick(el: HTMLElement, data: DataTransfer, x: number, y: number): Hand {
  const nothing = { over: () => {}, hold: () => undefined, drop: () => {}, back: () => Promise.resolve() };
  if (!empty || !el.animate) return nothing; // sem animação no navegador, fica a foto dele
  data.setDragImage(empty, 0, 0);

  const calm = lessMotion();
  const home = el.getBoundingClientRect();
  const { box, sheet } = copy(document.body, el, home);
  box.classList.add('na-mao');
  // Pendurada pelo ponto em que foi pega.
  sheet.style.transformOrigin = `${x - home.left}px ${y - home.top}px`;
  // A linha da Lista é larga demais para carregar inteira.
  const wide = home.width > 500;
  const size = wide ? .6 : 1.05, max = wide ? 3 : 14;
  const to = { x, y, size };
  const px = { at: x, speed: 0 }, py = { at: y, speed: 0 }, tilt = { at: 0, speed: 0 }, scale = { at: 1, speed: 0 };
  const paint = () => {
    box.style.transform = `translate(${px.at - x}px, ${py.at - y}px)`;
    sheet.style.transform = `rotate(${tilt.at}deg) scale(${scale.at})`;
  };
  let frame = 0, last = performance.now();
  const step = (now: number) => {
    // Passos curtos: depois de um quadro atrasado, a mola não dispara.
    let left = Math.min(now - last, 50) / 1000;
    last = now;
    for (; left > 0; left -= 1 / 240) {
      const dt = Math.min(left, 1 / 240);
      if (calm) { px.at = to.x; py.at = to.y; scale.at = to.size; continue; }
      spring(px, to.x, 900, 48, dt);
      spring(py, to.y, 900, 48, dt);
      spring(tilt, Math.max(-max, Math.min(max, px.speed * .022)), 320, 16, dt);
      spring(scale, to.size, 380, 22, dt);
    }
    paint();
    frame = requestAnimationFrame(step);
  };
  frame = requestAnimationFrame(step);

  const move = (e: DragEvent) => { e.preventDefault(); to.x = e.clientX; to.y = e.clientY; };
  // Soltar fora da gaveta também passa por aqui: sem isto, o navegador poderia abrir o texto arrastado.
  const stray = (e: Event) => e.preventDefault();
  document.addEventListener('dragover', move);
  document.addEventListener('drop', stray);
  const stop = () => { cancelAnimationFrame(frame); document.removeEventListener('dragover', move); document.removeEventListener('drop', stray); };

  return {
    over: yes => { to.size = yes ? size * .88 : size; },
    hold: () => { stop(); return box.getBoundingClientRect(); },
    drop: () => { stop(); box.remove(); },
    back: async () => {
      stop();
      if (calm || !box.isConnected) return box.remove();
      const now = el.getBoundingClientRect(), timing = { duration: 320, easing: 'cubic-bezier(.25, 1.2, .4, 1)', fill: 'forwards' } as const;
      const a = box.animate([{ transform: box.style.transform }, { transform: `translate(${now.left - home.left}px, ${now.top - home.top}px)` }], timing);
      sheet.animate([{ transform: sheet.style.transform }, { transform: 'none' }], timing);
      await a.finished.catch(() => {});
      box.remove();
    },
  };
}

import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react';

type Key = number | 'line';
type Box = { top: number; height: number };
type Drag = { n: number; dy: number; to: number; settling: boolean };

const SETTLE_MS = 180;
const EDGE = 80;
const MAX_SPEED = 16;

export const moveTo = (order: number[], n: number, to: number) => {
  const a = order.filter(x => x !== n);
  a.splice(Math.max(0, Math.min(a.length, to)), 0, n);
  return a;
};

/** Onde cada linha fica numa dada ordem, com a linha da fila no meio. */
export function layout(order: number[], lineAt: number, boxes: Map<Key, Box>) {
  const tops = new Map<Key, number>();
  let y = Math.min(...[...boxes.values()].map(b => b.top));
  const put = (k: Key) => { tops.set(k, y); y += boxes.get(k)?.height ?? 0; };
  order.forEach((n, i) => { if (i === lineAt && boxes.has('line')) put('line'); put(n); });
  return { tops, end: y };
}

/** A posição em que a linha arrastada ficaria mais perto de onde ela está agora. */
export function closest(order: number[], n: number, top: number, lineAt: (o: number[]) => number, boxes: Map<Key, Box>) {
  let best = 0, distance = Infinity;
  for (let to = 0; to < order.length; to++) {
    const o = moveTo(order, n, to);
    const d = Math.abs(layout(o, lineAt(o), boxes).tops.get(n)! - top);
    if (d < distance) { best = to; distance = d; }
  }
  return best;
}

/**
 * Lista que se arrasta com o ponteiro. A linha segue o mouse, as outras abrem espaço, e a tela rola
 * perto das bordas (a roda do mouse também funciona). Esc cancela.
 * Cada linha precisa de `data-sort={n}`; a linha da fila, de `data-sort="line"`.
 */
export function useSortable({ order, lineAt, onDrop }: { order: number[]; lineAt: (o: number[]) => number; onDrop: (o: number[]) => void }) {
  const listRef = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const boxes = useRef(new Map<Key, Box>());
  const stop = useRef<(() => void) | null>(null);
  const latest = useRef({ lineAt, onDrop });
  latest.current = { lineAt, onDrop };

  // Se a ordem mudar por fora (o servidor atualizou) ou a tela fechar, o arrasto acaba.
  const key = order.join(',');
  useEffect(() => () => { stop.current?.(); stop.current = null; setDrag(null); }, [key]);

  const start = (n: number, e: ReactPointerEvent<HTMLElement>) => {
    if (e.button !== 0 || stop.current) return;
    // No toque, a linha rola a tela; quem arrasta é a alça.
    if (e.pointerType === 'touch' && !(e.target as HTMLElement).closest('.grip')) return;
    const list = listRef.current;
    if (!list) return;
    const scroller = list.closest<HTMLElement>('.content');
    const id = e.pointerId;
    const inList = (clientY: number) => clientY - list.getBoundingClientRect().top;
    const from = { x: e.clientX, y: e.clientY, list: inList(e.clientY) };
    let y = e.clientY, frame = 0, timer = 0;
    let now: Drag | null = null;

    const measure = () => {
      const top = list.getBoundingClientRect().top;
      boxes.current = new Map([...list.querySelectorAll<HTMLElement>('[data-sort]')].map(el => {
        const r = el.getBoundingClientRect();
        return [el.dataset.sort === 'line' ? 'line' : Number(el.dataset.sort), { top: r.top - top, height: r.height }];
      }));
    };
    const follow = () => {
      const all = [...boxes.current.values()], me = boxes.current.get(n)!;
      const first = Math.min(...all.map(b => b.top)), last = Math.max(...all.map(b => b.top + b.height)) - me.height;
      const top = Math.max(first, Math.min(last, me.top + inList(y) - from.list));
      const dy = top - me.top;
      if (now && now.dy === dy) return;
      now = { n, dy, to: closest(order, n, top, latest.current.lineAt, boxes.current), settling: false };
      setDrag(now);
    };
    const tick = () => {
      if (scroller) {
        const r = scroller.getBoundingClientRect();
        const up = r.top + EDGE - y, down = y - (r.bottom - EDGE);
        if (up > 0) scroller.scrollTop -= Math.min(1, up / EDGE) * MAX_SPEED;
        else if (down > 0) scroller.scrollTop += Math.min(1, down / EDGE) * MAX_SPEED;
      }
      follow();
      frame = requestAnimationFrame(tick);
    };
    const onMove = (ev: PointerEvent) => {
      if (ev.pointerId !== id) return;
      y = ev.clientY;
      if (now) return follow();
      if (Math.hypot(ev.clientX - from.x, ev.clientY - from.y) < 5) return;
      measure();
      follow();
      frame = requestAnimationFrame(tick);
    };
    const release = () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', cancel);
      window.removeEventListener('keydown', onKey, true);
    };
    /** Solta a linha: ela desliza até o lugar e só então a ordem muda. */
    const settle = (to: number) => {
      release();
      if (!now) { stop.current = null; return; }
      const next = moveTo(order, n, to);
      const top = layout(next, latest.current.lineAt(next), boxes.current).tops.get(n)!;
      setDrag({ n, to, dy: top - boxes.current.get(n)!.top, settling: true });
      timer = window.setTimeout(() => {
        stop.current = null;
        setDrag(null);
        if (next.join(',') !== order.join(',')) latest.current.onDrop(next);
      }, SETTLE_MS);
    };
    const onUp = (ev: PointerEvent) => { if (ev.pointerId === id) { y = ev.clientY; if (now) follow(); settle(now?.to ?? 0); } };
    const cancel = () => settle(order.indexOf(n));
    const onKey = (ev: KeyboardEvent) => { if (ev.key === 'Escape' && now) { ev.preventDefault(); ev.stopPropagation(); cancel(); } };

    stop.current = () => { release(); clearTimeout(timer); };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', cancel);
    window.addEventListener('keydown', onKey, true);
  };

  /** A ordem como ficaria se a pessoa soltasse agora. */
  const preview = drag ? moveTo(order, drag.n, drag.to) : order;
  const tops = drag ? layout(preview, lineAt(preview), boxes.current).tops : null;
  const styleOf = (k: Key): CSSProperties | undefined => {
    if (!drag || !tops) return undefined;
    const dy = k === drag.n ? drag.dy : (tops.get(k) ?? 0) - (boxes.current.get(k)?.top ?? 0);
    const lift = `scale ${SETTLE_MS}ms, box-shadow ${SETTLE_MS}ms`;
    const slide = `transform ${SETTLE_MS}ms cubic-bezier(.2, .8, .3, 1)`;
    return { transform: `translateY(${dy}px)`, transition: k !== drag.n ? slide : drag.settling ? `${slide}, ${lift}` : lift };
  };

  return { listRef, dragging: drag?.n ?? null, settling: drag?.settling ?? false, preview, styleOf, start };
}

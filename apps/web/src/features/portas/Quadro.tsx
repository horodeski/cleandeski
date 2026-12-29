import { useEffect, useLayoutEffect, useRef, useState, type DragEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useOverview } from '../../api/hooks';
import { doorHref } from '../../app/Shell';
import { lessMotion } from '../../lib/motion';
import { useHotkeys } from '../../lib/useHotkeys';
import { Icon } from '../../ui/icons';
import { matcher } from './matcher';
import { Folha } from './Folha';
import { Gaveta } from './Gaveta';
import { useMesa, type Lane, type Parked, type Sheet } from './mesa';

interface Props {
  /** É só o fundo de uma folha aberta, e nada nela responde. */
  still?: boolean;
  q?: string;
  /** A tarefa que acabou de sair da gaveta. */
  landed?: number;
  onPull?: (n: number) => void;
  /** Guarda uma tarefa na gaveta: arrastando a folha até ela, ou pelo botão da folha. */
  onShelve?: (n: number) => void;
  /** A vista Lista, no lugar das colunas. */
  children?: ReactNode;
}

/** Até onde a pessoa rolou em cada vista: abrir e fechar uma folha não perde o lugar. */
const rolled = { mesa: 0, lista: 0 };

/** A base de corte com uma coluna por etapa, e a gaveta embaixo dela. */
export function Quadro({ still, q = '', landed, onPull, onShelve, children }: Props) {
  const { data: o } = useOverview();
  const { lanes, drawer } = useMesa();
  const [open, setOpen] = useState(false);
  const leaving = useLeaving(lanes, drawer);
  const hit = matcher(q), searching = q.trim() !== '';
  const mark = (x: Sheet) => (x.issue === landed || (searching && hit(x)) ? 'found' : searching ? 'dim' : undefined);
  const tour = (id: string) => (still ? undefined : id);
  const showing = open && drawer.length > 0;
  // Esvaziou: fecha, para não abrir sozinha quando outra tarefa entrar.
  useEffect(() => { if (!drawer.length) setOpen(false); }, [drawer.length]);
  useHotkeys({ escape: () => setOpen(false) }, !still);

  const desk = useRef<HTMLDivElement>(null);
  const view = children ? 'lista' : 'mesa';
  useLayoutEffect(() => { const el = desk.current?.firstElementChild; if (el) el.scrollTop = rolled[view]; }, [view]);

  // A folha que a pessoa está arrastando. Vale para as colunas e para as linhas da Lista.
  const [dragging, setDragging] = useState<number>();
  const [over, setOver] = useState(false);
  const lift = (e: DragEvent) => {
    const el = (e.target as Element).closest<HTMLElement>('[data-folha]');
    if (!el) return;
    const n = Number(el.dataset.guarda);
    if (!n) { e.preventDefault(); return; } // está com um agente: não sai do lugar
    const box = el.getBoundingClientRect();
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', `#${n}`);
    e.dataTransfer.setDragImage?.(el, e.clientX - box.left, e.clientY - box.top);
    // O Chrome desiste do arrasto se a tela muda no mesmo instante em que ele começa.
    setTimeout(() => setDragging(n));
  };
  const settle = () => { setTimeout(() => setDragging(undefined)); setOver(false); };
  const drop = (e: DragEvent) => { e.preventDefault(); if (dragging) onShelve?.(dragging); settle(); };

  return (
    <section className={`mesa ${showing ? 'gaveta-aberta' : ''}`} aria-label="Mesa" aria-hidden={still} inert={still} onDragStart={lift} onDragEnd={settle}>
      <div className="mat desk">
        <Rulers />
        <div className="desk-b" ref={desk} onScrollCapture={e => { if (!still && e.target === desk.current?.firstElementChild) rolled[view] = (e.target as Element).scrollTop; }}>
          {children ?? <div className="lanes" data-tour={tour('doors')}>
            {lanes.map(l => {
              const going = leaving.filter(x => x.lane === l.n);
              const sheets = l.all.map(sheet => ({ sheet, gone: false }));
              for (const x of going) sheets.splice(x.at, 0, { sheet: x.sheet, gone: true });
              const head = <><h2>{l.name}</h2><span>· {l.who}</span><b>{searching ? `${l.all.filter(hit).length} de ${l.all.length}` : l.all.length}</b></>;
              return (
                <section className="lane" key={l.n} data-testid={tour(`porta-${l.n}`)} {...(!still && { 'data-tour': `porta-${l.n}` })}>
                  {l.n === 1 ? <div className="lane-h">{head}</div> : <Link className="lane-h" to={doorHref(l.n)} title={`Atalho: ${l.n}`}>{head}</Link>}
                  <div className="sheets">
                    {sheets.map(({ sheet, gone }) => <Folha key={sheet.issue} sheet={sheet} mark={gone ? 'leaving' : sheet.issue === dragging ? 'dragging' : mark(sheet)} onShelve={onShelve} />)}
                    {!sheets.length && (l.n === 1 && !o?.syncedAt
                      ? <Folha sheet={{ issue: 0, title: 'Conecte o repositório', note: 'para o time ler as suas tarefas', role: 'po', to: '/conectar', kind: 'mine', action: 'Conectar' }} />
                      : <span className="none">{l.none}</span>)}
                  </div>
                </section>
              );
            })}
          </div>}
        </div>
      </div>
      <Gaveta parked={drawer} open={showing} onToggle={() => setOpen(!showing)} mark={mark} hits={searching ? drawer.filter(x => hit(x.sheet)).length : undefined} onPull={n => onPull?.(n)} tour={tour('gaveta')} />
      {dragging !== undefined && <div className={`solte ${over ? 'over' : ''}`} data-testid="solte" onDragEnter={e => { e.preventDefault(); setOver(true); }} onDragOver={e => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; }} onDragLeave={() => setOver(false)} onDrop={drop}><Icon name="guardar" size={16} />Solte aqui para guardar na gaveta</div>}
    </section>
  );
}

interface Leaving { lane: number; at: number; sheet: Sheet }
/** As folhas que acabaram de ir para a gaveta: continuam no lugar delas enquanto descem. */
function useLeaving(lanes: Lane[], drawer: Parked[]) {
  const before = useRef<Leaving[]>([]);
  const [leaving, setLeaving] = useState<Leaving[]>([]);
  const parked = drawer.map(x => x.sheet.issue);
  const key = parked.join();
  useLayoutEffect(() => {
    const went = before.current.filter(x => parked.includes(x.sheet.issue));
    if (went.length && !lessMotion()) setLeaving(went);
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  useLayoutEffect(() => { before.current = lanes.flatMap(l => l.all.map((sheet, at) => ({ lane: l.n, at, sheet }))); });
  useEffect(() => {
    if (!leaving.length) return;
    const t = setTimeout(() => setLeaving([]), 500);
    return () => clearTimeout(t);
  }, [leaving]);
  // Se voltou antes do fim, vale a folha de verdade.
  return leaving.filter(x => parked.includes(x.sheet.issue));
}

const MARKS = Array.from({ length: 24 }, (_, i) => (i + 1) * 4);
/** As réguas da base: um número a cada quatro quadrados. */
const Rulers = () => (
  <div aria-hidden="true">
    <span className="rule-t">{MARKS.map(n => <i key={n} style={{ left: n * 24 }}>{n}</i>)}</span>
    <span className="rule-l">{MARKS.map(n => <i key={n} style={{ top: n * 24 }}>{n}</i>)}</span>
    <span className="rule-c" />
  </div>
);

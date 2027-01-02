import { useEffect, useLayoutEffect, useRef, useState, type DragEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { blockers } from '@cleandeski/shared';
import { useAppState, useOverview } from '../../api/hooks';
import { doorHref } from '../../app/Shell';
import { useHotkeys } from '../../lib/useHotkeys';
import { Icon } from '../../ui/icons';
import { CartaoComeco } from '../comecar/Cartao';
import { matcher } from './matcher';
import { Folha } from './Folha';
import { Gaveta } from './Gaveta';
import { LOUSA_FECHADA, Lousa, type LousaState } from './Lousa';
import { doorOfLane, useMesa, type Sheet } from './mesa';
import { pick, type Hand } from './mao';
import { useVoo, type Dropped } from './voo';

interface Props {
  /** É só o fundo de uma folha aberta, e nada nela responde. */
  still?: boolean;
  q?: string;
  /** A tarefa que acabou de sair da gaveta. */
  landed?: number;
  /** Tira da gaveta: arrastando a folha até a Mesa, ou pelo botão dela. Termina quando a tela já tem a resposta. */
  onPull?: (n: number) => Promise<unknown>;
  /** Guarda uma tarefa na gaveta: arrastando a folha até ela, ou pelo botão da folha. Termina quando a tela já tem a resposta. */
  onShelve?: (n: number) => Promise<unknown>;
  /** O quadro do backlog, por cima da Mesa. */
  lousa?: LousaState;
  onLousa?: (s: LousaState) => void;
  /** Uma folha por cima das colunas, entre o backlog e a gaveta. */
  sobre?: ReactNode;
  /** A folha de cima está aberta: as colunas ficam desfocadas atrás dela. */
  longe?: boolean;
  /** Leva uma das primeiras tarefas do projeto para o Refinar, direto do quadro. */
  onTaken?: (n: number) => void;
  /** A vista Lista, no lugar das colunas. */
  children?: ReactNode;
}

/** Até onde a pessoa rolou em cada vista: abrir e fechar uma folha não perde o lugar. */
const rolled = { mesa: 0, lista: 0 };

/** A base de corte com uma coluna por etapa, o backlog em cima e a gaveta embaixo dela. */
export function Quadro({ still, q = '', landed, onPull, onShelve, lousa = LOUSA_FECHADA, onLousa, sobre, longe, onTaken, children }: Props) {
  const { data: o } = useOverview();
  const { data: s } = useAppState();
  const { lanes, drawer, backlog, comeco, primeiras } = useMesa();
  const [open, setOpen] = useState(false);
  const hit = matcher(q), searching = q.trim() !== '';
  const mark = (x: Sheet) => (x.issue === landed || (searching && hit(x)) ? 'found' : searching ? 'dim' : undefined);
  const tour = (id: string) => (still ? undefined : id);
  const showing = open && drawer.length > 0;
  const root = useRef<HTMLElement>(null);
  const landing = useRef<Dropped>(undefined);
  useVoo(root, drawer, open, landing, still);
  // Esvaziou: fecha, para não abrir sozinha quando outra tarefa entrar.
  useEffect(() => { if (!drawer.length) setOpen(false); }, [drawer.length]);
  // Só um dos dois fica aberto por cima da Mesa.
  useEffect(() => { if (lousa.open) setOpen(false); }, [lousa.open]);
  useHotkeys({ escape: () => { setOpen(false); if (lousa.open) onLousa?.(LOUSA_FECHADA); } }, !still);

  const desk = useRef<HTMLDivElement>(null);
  const view = children ? 'lista' : 'mesa';
  useLayoutEffect(() => { const el = desk.current?.firstElementChild; if (el) el.scrollTop = rolled[view]; }, [view]);

  // A folha que a pessoa está arrastando: da Mesa (ou da Lista) para a gaveta, ou da gaveta para a Mesa.
  const [dragging, setDragging] = useState<{ issue: number; from: 'mesa' | 'gaveta' }>();
  const [over, setOver] = useState(false);
  /** Já soltou: o lugar dela na Mesa continua apagado até ela sair dali, ou voltar. */
  const [dropped, setDropped] = useState(false);
  const hand = useRef<Hand>(undefined);
  const lift = (e: DragEvent) => {
    const el = (e.target as Element).closest<HTMLElement>('[data-folha], [data-guardada]');
    if (!el) return;
    const from = el.dataset.guardada ? 'gaveta' : 'mesa';
    const n = Number(el.dataset.guardada ?? el.dataset.guarda);
    if (!n) { e.preventDefault(); return; } // está com um agente: não sai do lugar
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', `#${n}`);
    hand.current?.drop();
    hand.current = pick(el, e.dataTransfer, e.clientX, e.clientY);
    setOver(false);
    // O Chrome desiste do arrasto se a tela muda no mesmo instante em que ele começa.
    setTimeout(() => { setDropped(false); setDragging({ issue: n, from }); });
  };
  const held = (x: Sheet, from: 'mesa' | 'gaveta') => dragging?.issue === x.issue && dragging.from === from;
  const hover = (yes: boolean) => { setOver(yes); if (dragging?.from === 'mesa') hand.current?.over(yes); };
  const clear = (h?: Hand) => { if (hand.current === h) { hand.current = undefined; setDragging(undefined); setDropped(false); } };
  const drop = (e: DragEvent) => {
    e.preventDefault();
    const h = hand.current;
    if (!dragging || !h) return;
    setDropped(true);
    // Se deu certo, a tela muda logo em seguida. Se não, a folha volta para o lugar dela.
    if (dragging.from === 'mesa') {
      h.drop();
      const done = () => { setTimeout(() => clear(h), 80); };
      void onShelve?.(dragging.issue).then(done, done);
    } else {
      landing.current = { issue: dragging.issue, at: h.hold(), done: h.drop };
      const done = () => { setTimeout(() => {
        if (hand.current !== h) return;
        landing.current = undefined;
        void h.back().then(() => clear(h));
      }, 80); };
      void onPull?.(dragging.issue).then(done, done);
    }
  };
  /** Soltou fora do lugar. */
  const cancel = () => {
    const h = hand.current;
    if (dropped || !h) return;
    // Depois do `setTimeout` do começo: um arrasto curto demais não deixa a folha apagada.
    setTimeout(() => { setDropped(true); void h.back().then(() => clear(h)); });
  };
  // A tarefa mudou de lugar no meio do arrasto: o navegador não avisa que ele acabou.
  const here = dragging === undefined || (dragging.from === 'mesa' ? lanes.flatMap(l => l.all) : drawer.map(x => x.sheet)).some(x => x.issue === dragging.issue);
  useEffect(() => { if (!here) { landing.current = undefined; hand.current?.drop(); clear(hand.current); } }, [here]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => hand.current?.drop(), []);

  return (
    <section className={`mesa ${showing ? 'gaveta-aberta' : ''}`} aria-label="Mesa" aria-hidden={still} inert={still} ref={root} onDragStart={lift} onDragEnd={cancel}>
      {/* Antes de carregar, não dá para dizer que o backlog está vazio. */}
      {lanes.length > 0 && <Lousa tasks={backlog} waits={n => (s ? blockers(s, n).map(d => d.issue) : [])} primeiras={primeiras} onTaken={onTaken} state={lousa} onChange={s => onLousa?.(s)} hits={searching ? backlog.filter(i => hit({ issue: i.number, title: i.title })).length : undefined} tour={tour('backlog')} />}
      <div className="mat desk">
        <Rulers />
        <div className={`desk-b ${longe ? 'longe' : ''}`} inert={longe} ref={desk} onScrollCapture={e => { if (!still && e.target === desk.current?.firstElementChild) rolled[view] = (e.target as Element).scrollTop; }}>
          {children ?? <div className="lanes" data-tour={tour('doors')}>
            {lanes.map(l => {
              const extra = l.n === 2 ? comeco : undefined, total = l.all.length + (extra ? 1 : 0);
              const head = <><h2>{l.name}</h2><span>· {l.who}</span><b>{searching ? `${l.all.filter(hit).length + (extra && hit(extra) ? 1 : 0)} de ${total}` : total}</b></>;
              return (
                <section className="lane" key={l.n} data-testid={tour(`porta-${l.n}`)} {...(!still && { 'data-tour': `porta-${l.n}` })}>
                  {l.n === 1 ? <div className="lane-h">{head}</div> : <Link className="lane-h" to={doorHref(doorOfLane(l.n))} title={`Atalho: ${doorOfLane(l.n)}`}>{head}</Link>}
                  <div className="sheets">
                    {extra && s?.kickoff && <CartaoComeco k={s.kickoff} repo={s.settings.repo} mark={mark(extra)} />}
                    {l.all.map(sheet => <Folha key={sheet.issue} sheet={sheet} mark={held(sheet, 'mesa') ? 'dragging' : mark(sheet)} onShelve={onShelve && (n => { onShelve(n).catch(() => {}); })} />)}
                    {!total && (l.n === 1 && !o?.syncedAt
                      ? <Folha sheet={{ issue: 0, title: 'Conecte o repositório', note: 'para o time ler as suas tarefas', role: 'po', to: '/conectar', kind: 'mine', action: 'Conectar' }} />
                      : <span className="none">{l.none}</span>)}
                  </div>
                </section>
              );
            })}
          </div>}
        </div>
        {sobre}
      </div>
      <Gaveta parked={drawer} open={showing} onToggle={() => { if (!showing) onLousa?.(LOUSA_FECHADA); setOpen(!showing); }} mark={x => (held(x, 'gaveta') ? 'dragging' : mark(x))} hits={searching ? drawer.filter(x => hit(x.sheet)).length : undefined} onPull={n => { onPull?.(n).catch(() => {}); }} tour={tour('gaveta')} />
      {dragging !== undefined && !dropped && <div className={`solte ${dragging.from === 'gaveta' ? 'fora' : ''} ${over ? 'over' : ''}`} data-testid="solte" onDragEnter={e => { e.preventDefault(); hover(true); }} onDragOver={e => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; }} onDragLeave={() => hover(false)} onDrop={drop}>{dragging.from === 'mesa' ? <><Icon name="guardar" size={16} />Solte aqui para guardar na gaveta</> : <span><Icon name="cima" size={16} />Solte aqui para pôr na mesa</span>}</div>}
    </section>
  );
}

const MARKS = Array.from({ length: 24 }, (_, i) => (i + 1) * 4);
/** As réguas da base: um número a cada quatro quadrados. */
export const Rulers = () => (
  <div aria-hidden="true">
    <span className="rule-t">{MARKS.map(n => <i key={n} style={{ left: n * 24 }}>{n}</i>)}</span>
    <span className="rule-l">{MARKS.map(n => <i key={n} style={{ top: n * 24 }}>{n}</i>)}</span>
    <span className="rule-c" />
  </div>
);

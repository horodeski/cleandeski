import { useEffect, useLayoutEffect, useRef, useState, type DragEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useOverview } from '../../api/hooks';
import { doorHref } from '../../app/Shell';
import { useHotkeys } from '../../lib/useHotkeys';
import { Icon } from '../../ui/icons';
import { matcher } from './matcher';
import { Folha } from './Folha';
import { Gaveta } from './Gaveta';
import { useMesa, type Sheet } from './mesa';
import { pick, type Hand } from './mao';
import { useVoo } from './voo';

interface Props {
  /** É só o fundo de uma folha aberta, e nada nela responde. */
  still?: boolean;
  q?: string;
  /** A tarefa que acabou de sair da gaveta. */
  landed?: number;
  onPull?: (n: number) => void;
  /** Guarda uma tarefa na gaveta: arrastando a folha até ela, ou pelo botão da folha. Termina quando a tela já tem a resposta. */
  onShelve?: (n: number) => Promise<unknown>;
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
  const hit = matcher(q), searching = q.trim() !== '';
  const mark = (x: Sheet) => (x.issue === landed || (searching && hit(x)) ? 'found' : searching ? 'dim' : undefined);
  const tour = (id: string) => (still ? undefined : id);
  const showing = open && drawer.length > 0;
  const root = useRef<HTMLElement>(null);
  useVoo(root, drawer, open, still);
  // Esvaziou: fecha, para não abrir sozinha quando outra tarefa entrar.
  useEffect(() => { if (!drawer.length) setOpen(false); }, [drawer.length]);
  useHotkeys({ escape: () => setOpen(false) }, !still);

  const desk = useRef<HTMLDivElement>(null);
  const view = children ? 'lista' : 'mesa';
  useLayoutEffect(() => { const el = desk.current?.firstElementChild; if (el) el.scrollTop = rolled[view]; }, [view]);

  // A folha que a pessoa está arrastando. Vale para as colunas e para as linhas da Lista.
  const [dragging, setDragging] = useState<number>();
  const [over, setOver] = useState(false);
  /** Já soltou: o lugar dela na Mesa continua apagado até ela sair dali, ou voltar. */
  const [dropped, setDropped] = useState(false);
  const hand = useRef<Hand>(undefined);
  const lift = (e: DragEvent) => {
    const el = (e.target as Element).closest<HTMLElement>('[data-folha]');
    if (!el) return;
    const n = Number(el.dataset.guarda);
    if (!n) { e.preventDefault(); return; } // está com um agente: não sai do lugar
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', `#${n}`);
    hand.current?.drop();
    hand.current = pick(el, e.dataTransfer, e.clientX, e.clientY);
    setOver(false);
    // O Chrome desiste do arrasto se a tela muda no mesmo instante em que ele começa.
    setTimeout(() => { setDropped(false); setDragging(n); });
  };
  const hover = (yes: boolean) => { setOver(yes); hand.current?.over(yes); };
  const clear = (h?: Hand) => { if (hand.current === h) { hand.current = undefined; setDragging(undefined); setDropped(false); } };
  const drop = (e: DragEvent) => {
    e.preventDefault();
    const h = hand.current;
    if (!dragging || !h) return;
    setDropped(true);
    h.drop();
    // Se deu certo, a folha sai da Mesa logo em seguida. Se não, ela volta a aparecer no lugar dela.
    const done = () => { setTimeout(() => clear(h), 80); };
    void onShelve?.(dragging).then(done, done);
  };
  /** Soltou fora da gaveta. */
  const cancel = () => {
    const h = hand.current;
    if (dropped || !h) return;
    // Depois do `setTimeout` do começo: um arrasto curto demais não deixa a folha apagada.
    setTimeout(() => { setDropped(true); void h.back().then(() => clear(h)); });
  };
  // A tarefa mudou de lugar no meio do arrasto: o navegador não avisa que ele acabou.
  const here = dragging === undefined || lanes.some(l => l.all.some(x => x.issue === dragging));
  useEffect(() => { if (!here) { hand.current?.drop(); clear(hand.current); } }, [here]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => hand.current?.drop(), []);

  return (
    <section className={`mesa ${showing ? 'gaveta-aberta' : ''}`} aria-label="Mesa" aria-hidden={still} inert={still} ref={root} onDragStart={lift} onDragEnd={cancel}>
      <div className="mat desk">
        <Rulers />
        <div className="desk-b" ref={desk} onScrollCapture={e => { if (!still && e.target === desk.current?.firstElementChild) rolled[view] = (e.target as Element).scrollTop; }}>
          {children ?? <div className="lanes" data-tour={tour('doors')}>
            {lanes.map(l => {
              const head = <><h2>{l.name}</h2><span>· {l.who}</span><b>{searching ? `${l.all.filter(hit).length} de ${l.all.length}` : l.all.length}</b></>;
              return (
                <section className="lane" key={l.n} data-testid={tour(`porta-${l.n}`)} {...(!still && { 'data-tour': `porta-${l.n}` })}>
                  {l.n === 1 ? <div className="lane-h">{head}</div> : <Link className="lane-h" to={doorHref(l.n)} title={`Atalho: ${l.n}`}>{head}</Link>}
                  <div className="sheets">
                    {l.all.map(sheet => <Folha key={sheet.issue} sheet={sheet} mark={sheet.issue === dragging ? 'dragging' : mark(sheet)} onShelve={onShelve && (n => { onShelve(n).catch(() => {}); })} />)}
                    {!l.all.length && (l.n === 1 && !o?.syncedAt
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
      {dragging !== undefined && !dropped && <div className={`solte ${over ? 'over' : ''}`} data-testid="solte" onDragEnter={e => { e.preventDefault(); hover(true); }} onDragOver={e => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; }} onDragLeave={() => hover(false)} onDrop={drop}><Icon name="guardar" size={16} />Solte aqui para guardar na gaveta</div>}
    </section>
  );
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

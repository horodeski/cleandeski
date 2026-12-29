import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useOverview } from '../../api/hooks';
import { doorHref } from '../../app/Shell';
import { lessMotion } from '../../lib/motion';
import { useHotkeys } from '../../lib/useHotkeys';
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
  /** A vista Lista, no lugar das colunas. */
  children?: ReactNode;
}

/** A base de corte com uma coluna por etapa, e a gaveta embaixo dela. */
export function Quadro({ still, q = '', landed, onPull, children }: Props) {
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

  return (
    <section className={`mesa ${showing ? 'gaveta-aberta' : ''}`} aria-label="Mesa" aria-hidden={still} inert={still}>
      <div className="mat desk">
        <Rulers />
        <div className="desk-b">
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
                    {sheets.map(({ sheet, gone }) => <Folha key={sheet.issue} sheet={sheet} mark={gone ? 'leaving' : mark(sheet)} />)}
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

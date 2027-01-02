import { useEffect, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Icon } from '../../ui/icons';
import { Button, Pill } from '../../ui/kit';
import { COMECO } from '../../lib/motion';
import { useStored } from '../../lib/useStored';
import { esperaPor } from './Espera';
import { matcher } from './matcher';
import { canShelve, isYours, useMesa, type Lane, type Sheet } from './mesa';

/** A vista Lista: uma pasta por etapa, sobre a mesma base de corte. */
export function Pastas({ q, landed }: { q: string; landed?: number }) {
  const { lanes: all, comeco } = useMesa();
  const lanes = comeco ? all.map(l => (l.n === 2 ? { ...l, all: [comeco, ...l.all] } : l)) : all;
  const [closed, setClosed] = useStored<number[]>('pastas-fechadas', []);
  const toggle = (n: number) => setClosed(closed.includes(n) ? closed.filter(x => x !== n) : [...closed, n]);
  // A que acabou de sair da gaveta precisa aparecer: a pasta dela abre, e continua aberta.
  const home = lanes.find(l => l.all.some(x => x.issue === landed))?.n;
  useEffect(() => { if (home !== undefined && closed.includes(home)) toggle(home); }, [home]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="pastas">
      <div className="pastas-a">
        <Button className="sm" onClick={() => setClosed([])}>Abrir todas</Button>
        <Button className="sm" onClick={() => setClosed(lanes.map(l => l.n))}>Fechar todas</Button>
      </div>
      {lanes.map(l => <Pasta key={l.n} lane={l} q={q} landed={landed} open={!closed.includes(l.n)} onToggle={() => toggle(l.n)} />)}
    </div>
  );
}

/** Até três títulos; com mais tarefas, os dois primeiros e quantas faltam. */
const preview = (rows: Sheet[]) => (rows.length > 3 ? `${rows.slice(0, 2).map(x => x.title).join(', ')} e mais ${rows.length - 2}` : rows.map(x => x.title).join(', '));

function Pasta({ lane, q, landed, open, onToggle }: { lane: Lane; q: string; landed?: number; open: boolean; onToggle: () => void }) {
  const searching = q.trim() !== '';
  const rows = lane.all.filter(matcher(q));
  const none = searching ? 'Nada aqui com essa busca' : lane.none;
  const id = `pasta-${lane.n}`;
  return (
    <section className={`pasta ${open ? 'aberta' : ''}`} aria-label={lane.name} data-testid={id}>
      <button type="button" className="abinha" aria-expanded={open} aria-controls={id} onClick={onToggle}>
        <h2>{lane.name}</h2><span>· {lane.who}</span><b>{searching ? `${rows.length} de ${lane.all.length}` : lane.all.length}</b>
      </button>
      <div className="pasta-c">
        <div className="pontas" aria-hidden="true">{rows.slice(0, 3).map(x => <span key={x.issue}>{x.title}</span>)}</div>
        <div className="pasta-m" id={id} aria-hidden={!open} inert={!open}>
          <div><div className="linhas-p">
            {rows.map(x => <Linha key={x.issue} sheet={x} found={x.issue === landed} />)}
            {!rows.length && <p className="none">{none}</p>}
          </div></div>
        </div>
        <button type="button" className="frente" aria-expanded={open} aria-controls={id} onClick={onToggle}>
          <span className="frente-t" aria-hidden={open}><b>{lane.name}</b><span>{rows.length ? preview(rows) : none}</span></span>
          <span className="frente-a">{open ? 'Fechar a pasta' : 'Abrir'}<Icon name={open ? 'cima' : 'down'} size={14} /></span>
        </button>
      </div>
    </section>
  );
}

function Linha({ sheet: x, found }: { sheet: Sheet; found: boolean }) {
  // As sugestões para um projeto novo não são uma tarefa: não têm número nem tamanho.
  const meta: ReactNode[] = x.issue ? [<span key="n" className="mono">#{x.issue}</span>, x.size ?? 'a definir', x.note] : ['Por onde começar', x.note];
  if (x.waits?.length && x.kind !== 'away') meta.push(esperaPor(x.waits));
  return (
    <Link className={`linha-p ${found ? 'found' : ''}`} to={x.to} data-folha={x.issue || COMECO} data-guarda={canShelve(x) ? x.issue : undefined}>
      <span className="grow"><span className="t">{x.title}</span><span className="meta-p" title={x.why}>{meta.flatMap((m, i) => (i ? [' · ', m] : [m]))}</span></span>
      {isYours(x) ? <Pill tone="a">é com você</Pill> : x.kind === 'todo' && x.onDesk && <Pill tone="g" dot={false}>na Mesa</Pill>}
      <span className="acao">{x.action}{x.kind !== 'away' && ' →'}</span>
    </Link>
  );
}

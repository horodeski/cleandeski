import { Link } from 'react-router-dom';
import { DRAWER_DAYS } from '@cleandeski/shared';
import { Icon } from '../../ui/icons';
import { Avatar, Button } from '../../ui/kit';
import { plural } from '../../lib/format';
import type { Mark } from './Folha';
import type { Parked, Sheet } from './mesa';

/** Há quanto tempo a tarefa está parada, em poucas palavras. */
export const stopped = (days: number) =>
  `parada há ${days < 7 ? plural(days, 'dia', 'dias') : days < 35 ? plural(Math.floor(days / 7), 'semana', 'semanas') : plural(Math.floor(days / 30), 'mês', 'meses')}`;

interface Props {
  parked: Parked[];
  open: boolean;
  onToggle: () => void;
  onPull: (n: number) => void;
  mark: (x: Sheet) => Mark;
  /** Quantas batem com a busca. Sem busca, vem vazio. */
  hits?: number;
  tour?: string;
}

/** A gaveta embaixo da Mesa: a faixa abre a bandeja, e cada folha volta para a etapa dela com um clique. */
export function Gaveta({ parked, open, onToggle, onPull, mark, hits, tour }: Props) {
  const n = parked.length;
  return <>
    <div className="bandeja-clip">
      <div className="bandeja" id="gaveta" inert={!open} aria-hidden={!open} role="region" aria-label="Na gaveta">
        <header><h2>Na gaveta</h2><p>Entra aqui o que fica <b>{plural(DRAWER_DAYS, 'dia', 'dias')}</b> sem ninguém mexer, e o que você guardar. Nada se perde: é só puxar de volta.</p></header>
        <div className="bandeja-b">
          {parked.map(({ lane, sheet: x, days, byYou }) => (
            <article key={x.issue} data-guardada={x.issue} draggable className={`guardada ${x.kind === 'error' ? 'failed' : ''} ${mark(x) ?? ''}`}>
              <span className="onde-esta">{lane.name}<span>{byYou ? 'guardada por você' : stopped(days)}</span></span>
              <Link className="t" to={x.to}>#{x.issue} · {x.title}</Link>
              <span className="w" title={x.why}><Avatar role={x.role} /><span>{x.kind === 'error' ? 'erro esperando você' : x.note}</span></span>
              <Button className="sm" icon="up" aria-label={`Puxar a #${x.issue} para a mesa`} onClick={() => onPull(x.issue)}>Puxar para a mesa</Button>
            </article>
          ))}
        </div>
      </div>
    </div>
    <button type="button" className="gaveta" data-tour={tour} disabled={!n} aria-expanded={open} aria-controls="gaveta" onClick={onToggle}>
      <span className="gaveta-n">Gaveta{n > 0 && <b>{hits === undefined ? n : `${hits} de ${n}`}</b>}</span>
      <i className="puxador" aria-hidden="true" />
      <span className="gaveta-t">{!n ? 'Gaveta vazia' : open ? 'Fechar a gaveta' : parked.some(x => x.byYou) ? plural(n, 'tarefa guardada', 'tarefas guardadas') : `${plural(n, 'tarefa espera', 'tarefas esperam')} você há dias`}{n > 0 && <span className="chev"><Icon name="cima" size={14} /></span>}</span>
    </button>
  </>;
}

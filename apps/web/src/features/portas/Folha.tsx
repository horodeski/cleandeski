import { Link } from 'react-router-dom';
import { api } from '../../api/client';
import { useAction } from '../../api/hooks';
import { Icon } from '../../ui/icons';
import { Avatar, Button, ErrorNote } from '../../ui/kit';
import { canShelve, type Sheet } from './mesa';

/** O que a busca e a gaveta fazem com uma folha. found: ganha o anel azul. dim: fica apagada. leaving: está descendo para a gaveta. dragging: a pessoa está com ela na mão. */
export type Mark = 'found' | 'dim' | 'leaving' | 'dragging' | undefined;

/** Uma folha na Mesa: a folha toda abre a tarefa. Se parou com erro, dá para tentar de novo daqui mesmo. */
export function Folha({ sheet, mark, onShelve }: { sheet: Sheet; mark?: Mark; onShelve?: (n: number) => void }) {
  const { issue, title, note, why, role, to, kind, action } = sheet;
  const retry = useAction(api.retry);
  return (
    <article data-folha={issue || undefined} data-guarda={canShelve(sheet) ? issue : undefined} inert={mark === 'leaving'} className={`sheet ${{ away: 'away', error: 'failed', todo: '', mine: '' }[kind]} ${mark ?? ''}`}>
      {(issue > 0 || kind === 'error') && <span className="n">{issue > 0 && `#${issue}`}{kind === 'error' && <span className="err"><i />erro</span>}</span>}
      <Link className="t" to={to}>{title}</Link>
      <span className="w" title={why}><Avatar role={role} /><span>{note}</span></span>
      <span className="a" aria-hidden={kind !== 'away'}>{action}{kind !== 'away' && ' →'}</span>
      {kind === 'error' && <Button className="sm" icon="refresh" aria-label={`Tentar de novo a #${issue}`} disabled={retry.isPending} onClick={() => retry.mutate([issue])}>Tentar de novo</Button>}
      {onShelve && canShelve(sheet) && <button type="button" className="guarda" aria-label={`Guardar a #${issue} na gaveta`} title="Guardar na gaveta" onClick={() => onShelve(issue)}><Icon name="guardar" size={14} /></button>}
      <ErrorNote error={retry.error} />
    </article>
  );
}

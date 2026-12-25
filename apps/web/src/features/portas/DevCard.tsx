import { useNavigate } from 'react-router-dom';
import { ROLE_INFO, type RunState } from '@cleandeski/shared';
import { Avatar, Button, Pill, Well } from '../../ui/kit';
import { runLabel } from './now';

const SHOWN = 3;

/** O Dev na Mesa, entre o plano e a prévia. Não é uma porta: aqui não há decisão, só o caminho até o andamento. */
export function DevCard({ running, title }: { running: RunState[]; title: (n: number) => string }) {
  const nav = useNavigate();
  const failed = (r: RunState) => r.status === 'error';
  // O que deu erro vem primeiro: é o único caso em que o Dev precisa da pessoa.
  const mine = running.filter(r => r.role === 'dv').sort((a, b) => Number(failed(b)) - Number(failed(a)));
  const first = mine[0];
  const errors = mine.filter(failed).length;
  const open = (n: number) => nav(`/issue/${n}?aba=andamento`);
  return (
    <div className="door door-dv" data-testid="dev" data-tour="dev">
      <header className="door-h"><Avatar role="dv" size={29} /><h2>{ROLE_INFO.dv.name}</h2></header>
      <div className="door-b">
        <span className="count"><b style={{ color: errors ? '#f87171' : mine.length ? '#4ade80' : 'var(--t3)' }}>{mine.length}</b><span>{errors ? (mine.length > 1 ? `com o Dev, ${errors} com erro` : 'parou com erro') : 'em construção'}</span></span>
        <Well>
          {!first && <div className="empty">Nada em construção.</div>}
          {mine.slice(0, SHOWN).map(r => (
            <button type="button" className="item" key={r.issue} onClick={() => open(r.issue)}><span>#{r.issue} · {title(r.issue)}</span><Pill tone={failed(r) ? 'r' : 'g'}>{runLabel(r)}</Pill></button>
          ))}
          {mine.length > SHOWN && <div className="empty">e mais {mine.length - SHOWN} em “Andando sozinho”</div>}
        </Well>
        <Button primary={errors > 0} disabled={!first} onClick={() => first && open(first.issue)}>{mine.length > 1 ? `Ver a #${first!.issue}` : 'Ver o andamento'}</Button>
      </div>
    </div>
  );
}

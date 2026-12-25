import { useNavigate } from 'react-router-dom';
import type { Door, RunState } from '@cleandeski/shared';
import { Avatar, Button, Kbd, Pill, Well } from '../../ui/kit';
import { runLabel } from './now';

const SHOWN = 3;

/** Porta 3 na Mesa: o que o Dev e o QA estão fazendo e os PRs que esperam você. */
export function DevCard({ door, running, title, onOpen }: { door: Door; running: RunState[]; title: (n: number) => string; onOpen: () => void }) {
  const nav = useNavigate();
  const runs = running.filter(r => r.role === 'dv' || r.role === 'qa');
  const errors = runs.filter(r => r.status === 'error');
  // Primeiro o que precisa da pessoa: o que deu erro e os PRs para abrir.
  const items = [
    ...errors.map(r => ({ issue: r.issue, tone: 'r' as const, label: runLabel(r) })),
    ...door.items.map(i => ({ issue: i.issue, tone: 'a' as const, label: 'É com você' })),
    ...runs.filter(r => r.status !== 'error').map(r => ({ issue: r.issue, tone: 'g' as const, label: runLabel(r) })),
  ];
  const [n, text, color] = door.count ? [door.count, door.title, '#fbbf24']
    : errors.length ? [errors.length, errors.length > 1 ? 'pararam com erro' : 'parou com erro', '#f87171']
    : [runs.length, 'em construção', runs.length ? '#4ade80' : 'var(--t3)'];
  return (
    <div className="door door-dv" data-testid="porta-3" data-tour="porta-3">
      <header className="door-h"><Avatar role="dv" size={29} /><h2>Dev e QA</h2><Kbd>3</Kbd></header>
      <div className="door-b">
        <span className="count"><b style={{ color }}>{n}</b><span>{text}</span></span>
        <Well>
          {!items.length && <div className="empty">Nada em construção.</div>}
          {items.slice(0, SHOWN).map(r => (
            <button type="button" className="item" key={r.issue} onClick={() => nav(`/issue/${r.issue}?aba=andamento`)}><span>#{r.issue} · {title(r.issue)}</span><Pill tone={r.tone}>{r.label}</Pill></button>
          ))}
          {items.length > SHOWN && <div className="empty">e mais {items.length - SHOWN}</div>}
        </Well>
        <Button primary={door.count + errors.length > 0} disabled={!items.length} onClick={onOpen}>Ver a construção</Button>
      </div>
    </div>
  );
}

import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { blockers, type Issue, type State } from '@cleandeski/shared';
import { api } from '../../api/client';
import { useAction } from '../../api/hooks';
import { ago, goesToPO } from '../../lib/format';
import { KINDS, kindOf, openedBy, plainBody, refsOf } from '../../lib/tarefa';
import { useHotkeys } from '../../lib/useHotkeys';
import { Icon } from '../../ui/icons';
import { Imagens } from '../folha/Imagens';
import { Button, ErrorNote } from '../../ui/kit';
import { Espera } from './Espera';

/** Uma tarefa do backlog, numa folha por cima da Mesa: o que a pessoa escreveu, e levar para o Refinar. */
export function Detalhe({ issue: i, state: s, onClose, onTaken }: { issue: Issue; state: State; onClose: () => void; onTaken: (n: number) => void }) {
  const take = useAction(api.takeToRefine);
  const plan = useAction(api.setWeek);
  const sheet = useRef<HTMLElement>(null);
  const busy = take.isPending || plan.isPending, locked = blockers(s, i.number).length > 0;
  useHotkeys({ escape: onClose }, true, true);
  // Enquanto a folha está aberta, o resto da página não recebe foco nem clique. Ao fechar, o foco volta para o cartão.
  useEffect(() => {
    const root = document.getElementById('root'), back = document.activeElement as HTMLElement | null;
    sheet.current?.focus();
    root?.setAttribute('inert', '');
    return () => {
      root?.removeAttribute('inert');
      const card = document.querySelector<HTMLElement>(`[data-cartao="${i.number}"]`);
      if (card && !card.closest('[inert]')) card.focus(); else if (back?.isConnected) back.focus();
    };
  }, [i.number]);

  const po = s.settings.roles.po?.enabled !== false;
  const body = plainBody(i.body), notes = i.notes ?? [], refs = refsOf(i);
  const done = { onSuccess: () => onTaken(i.number) };
  const active = s.backlog.week.filter(n => n !== i.number && s.runs[n]?.phase !== 'done');
  return createPortal(
    <div className="detalhe" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <article className="detalhe-f" role="dialog" aria-modal="true" aria-labelledby="detalhe-t" tabIndex={-1} ref={sheet}>
        <header><span>Backlog · {KINDS[kindOf(i)].many}</span><button type="button" aria-label="Fechar" title="Atalho: Esc" onClick={onClose}><Icon name="x" size={15} stroke={2} /></button></header>
        <span className="mono faint">#{i.number}</span>
        <h2 id="detalhe-t">{i.title}</h2>
        <p className="detalhe-m">{openedBy(i, s)} no GitHub {ago(i.createdAt)}<i aria-hidden="true">·</i>{KINDS[kindOf(i)].many}{i.url.startsWith('https://') && <><i aria-hidden="true">·</i><a href={i.url} target="_blank" rel="noreferrer">Abrir no GitHub</a></>}</p>
        <Espera n={i.number} state={s} />
        <section><h3>O que você anotou</h3><p>{body || 'Sem descrição ainda. Você só criou a tarefa com o título.'}</p></section>
        <Imagens n={i.number} />
        {notes.length > 0 && <section><h3>Notas</h3><ul>{notes.map((t, k) => <li key={k}>{plainBody(t) || 'Uma imagem'}</li>)}</ul></section>}
        {refs.length > 0 && <section><h3>Links e anexos</h3><ul className="mono">{refs.map(r => <li key={r.href ?? r.text}>{r.href ? <a href={r.href} target="_blank" rel="noreferrer">{r.text}</a> : r.text}</li>)}</ul></section>}
        <ErrorNote error={take.error ?? plan.error} />
        <footer>
          <span>{locked ? 'Ela espera outra tarefa terminar.' : po ? 'O PO lê tudo isso quando começar a refinar.' : 'O PO está desligado: ela vai direto para o Tech Lead.'}</span>
          {po && !goesToPO(i, s) && <button type="button" className="chg" disabled={busy || locked} title="Ela já está bem descrita" onClick={() => plan.mutate([[...active, i.number]], done)}>Direto para o Plano</button>}
          <Button primary disabled={busy || locked} onClick={() => take.mutate([[i.number]], done)}>{busy ? 'Levando…' : po ? 'Levar para o Refinar →' : 'Levar para o Plano →'}</Button>
        </footer>
      </article>
    </div>, document.body);
}

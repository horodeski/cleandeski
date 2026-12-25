import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { suggestedOrder } from '@cleandeski/shared';
import { api } from '../../api/client';
import { useAction, useAppState } from '../../api/hooks';
import { DoorTabs, Shell } from '../../app/Shell';
import { Avatar, Button, Chip, Code, Empty, ErrorNote, Hero, Kbd, KVs, Panel, Pill, Well } from '../../ui/kit';
import { Icon } from '../../ui/icons';
import { useHotkeys } from '../../lib/useHotkeys';
import { moveTo, useSortable } from '../../lib/useSortable';

/** Porta 2: a ordem do Scrum, com o porquê de cada posição, e a linha da fila. */
export function PriorizarPage() {
  const { data: s } = useAppState();
  const prioritize = useAction(api.prioritize);
  const decide = useAction(api.decideSuggestion);
  const reorder = useAction(api.reorder);
  const setWeek = useAction(api.setWeek);
  const save = useAction(api.settings);
  const nav = useNavigate();

  const sug = s?.backlog.suggestion?.status === 'pending' ? s.backlog.suggestion : null;
  const serverOrder = sug ? suggestedOrder(sug.order, s!.backlog.order) : s?.backlog.order ?? [];
  const [order, setOrder] = useState<number[]>(serverOrder);
  // Quem vem da porta 1 chega com a issue já selecionada e à vista.
  const from = Number(useSearchParams()[0].get('issue')) || null;
  const [sel, setSel] = useState<number | null>(from);
  useEffect(() => { setOrder(serverOrder); }, [serverOrder.join(',')]); // eslint-disable-line react-hooks/exhaustive-deps

  const arrived = from !== null && order.includes(from);
  useEffect(() => { if (arrived) document.querySelector(`[data-testid="linha-${from}"]`)?.scrollIntoView?.({ block: 'center' }); }, [arrived, from]);

  const cap = s?.settings.capacity ?? 4;
  const dirty = order.length > 0 && order.join(',') !== serverOrder.join(',');
  const move = (n: number, to: number) => setOrder(o => moveTo(o, n, to));
  useHotkeys({
    arrowup: () => { if (sel !== null) move(sel, order.indexOf(sel) - 1); },
    arrowdown: () => { if (sel !== null) move(sel, order.indexOf(sel) + 1); },
  });

  const issue = (n: number) => s?.issues.find(i => i.number === n);
  const size = (n: number) => (s?.proposals[n]?.status === 'accepted' ? s.proposals[n]!.size : null);
  const done = (n: number) => s?.runs[n]?.phase === 'done';
  const candidates = order.filter(n => !done(n)).slice(0, cap);
  /** A linha vem depois da última que cabe: as que já têm PR não ocupam vaga. */
  const lineAt = (o: number[]) => { const fit = o.filter(n => !done(n)).slice(0, cap); return fit.length === cap ? o.indexOf(fit[cap - 1]!) + 1 : o.length; };
  const line = lineAt(order);
  const sort = useSortable({ order, lineAt, onDrop: setOrder });
  const shownLine = lineAt(sort.preview);
  const inWeek = new Set(s?.backlog.week ?? []);
  /** Depois de mandar, a pessoa segue para a lista de planos, onde o Tech Lead já começou. */
  const send = () => setWeek.mutate([candidates], { onSuccess: () => nav('/planos') });

  return (
    <Shell crumbs={['Mesa', 'Porta 2 · Priorizar']} tabs={<DoorTabs active={2} />}>
      <div className="col">
        <Hero
          tour="priorizar-hero"
          title={`Backlog · ${order.length} issues`}
          sub={sug ? 'Esta é a ordem que o Scrum sugere. Aceite, arraste para ajustar ou mantenha a sua.' : 'Arraste para cima da linha amarela o que entra na fila. Ou selecione e use ↑ ↓.'}
          right={<span style={{ display: 'flex', gap: 8 }}>
            <Button icon="refresh" onClick={() => prioritize.mutate([])} disabled={prioritize.isPending || Boolean(sug)}>Pedir nova ordem ao Scrum</Button>
            <Button data-tour="mandar-semana" primary icon="bolt" disabled={Boolean(sug) || dirty || !candidates.length || setWeek.isPending} onClick={send}>Mandar a fila para a Mesa</Button>
          </span>}
        />
        <ErrorNote error={prioritize.error ?? decide.error ?? reorder.error ?? setWeek.error ?? save.error} />
        <Panel tour="priorizar-ordem" title={sug ? 'Ordem sugerida pelo Scrum' : 'Ordem'} icon="list" actions={cap === 1 ? 'cabe 1 na fila' : `cabem ${cap} na fila`}>
          <div ref={sort.listRef} className={`well ${sort.dragging !== null ? 'sorting' : ''}`}>
            {!order.length && <Empty>Sem issues. Conecte o repositório primeiro.</Empty>}
            {order.map((n, i) => {
              const it = issue(n);
              const at = sort.preview.indexOf(n);
              const up = sug?.highlight?.issue === n;
              return (
                <div key={n} style={{ display: 'contents' }}>
                  {i === line && <div className="weekline" data-tour="weekline" data-sort="line" style={sort.styleOf('line')}>fora da fila</div>}
                  <div
                    className={`blrow ${up ? 'up' : ''} ${sel === n ? 'sel' : ''} ${at < shownLine ? 'in' : ''} ${sort.dragging === n ? (sort.settling ? 'lifted settling' : 'lifted') : ''}`}
                    data-testid={`linha-${n}`}
                    data-sort={n}
                    style={sort.styleOf(n)}
                    onClick={() => setSel(n)}
                    onPointerDown={e => sort.start(n, e)}
                  >
                    <span className="faint grip"><Icon name="grip" size={14} /></span>
                    <span className="mono faint">{at + 1}</span>
                    <span className="mono" style={{ color: 'var(--t2)', fontSize: 12 }}>#{n}</span>
                    <span style={{ display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0 }}>
                      <span className="t">{it?.title ?? `#${n}`}{size(n) && <><Pill tone="b" dot={false}>refinada</Pill><Chip>{size(n)}</Chip></>}{s?.backlog.goals[n] && <Pill tone="p" dot={false}>{s.backlog.goals[n]}</Pill>}</span>
                      {s?.backlog.reasons[n] && <span style={{ fontSize: 12.5, color: 'var(--t2)' }}>{s.backlog.reasons[n]}</span>}
                    </span>
                    <span>{up && sug?.highlight ? <Pill tone="a" dot={false}>▲ {sug.highlight.from}º → {sug.highlight.to}º</Pill> : inWeek.has(n) ? <Pill tone="g" dot={false}>na Mesa</Pill> : done(n) ? <Pill dot={false}>PR aberto</Pill> : null}</span>
                  </div>
                </div>
              );
            })}
          </div>
          <span className="faint" style={{ fontSize: 12 }}><Kbd>↑</Kbd> <Kbd>↓</Kbd> move a selecionada</span>
        </Panel>
        {dirty && <div className="actions savebar"><span className="grow">Você mudou a ordem. Entram na fila: {candidates.map(n => `#${n}`).join(', ')}.</span><Button disabled={reorder.isPending} onClick={() => setOrder(serverOrder)}>Desfazer</Button><Button primary disabled={reorder.isPending} onClick={() => reorder.mutate([order])}>Salvar a ordem</Button></div>}
      </div>
      <aside className="side">
        {sug && (
          <Panel tour="priorizar-porque" title={sug.highlight ? `Por que a #${sug.highlight.issue} subiu` : 'Nova ordem'} icon="sparkle" actions={<span style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}><Avatar role="sm" size={18} /> Scrum</span>}>
            <Well className="pad"><p>{sug.highlight?.reason ?? sug.weekNote}</p></Well>
            <div className="actions"><Button primary disabled={dirty || decide.isPending} onClick={() => decide.mutate([true, undefined])}>Aceitar a ordem</Button><Button disabled={dirty || decide.isPending} onClick={() => decide.mutate([false, undefined])}>Manter a minha</Button></div>
          </Panel>
        )}
        <Panel tour="priorizar-semana" title="Fila" icon="clock">
          <KVs rows={[
            ['Vagas', <span key="c" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Button className="sm" aria-label="Menos uma vaga" disabled={!s || cap <= 1 || save.isPending} onClick={() => save.mutate([{ capacity: cap - 1 }])}>−</Button>
              <Chip>{cap}</Chip>
              <Button className="sm" aria-label="Mais uma vaga" disabled={!s || cap >= 10 || save.isPending} onClick={() => save.mutate([{ capacity: cap + 1 }])}>+</Button>
            </span>],
            ['Na Mesa', s?.backlog.week.length ? s.backlog.week.map(n => <Chip key={n}>#{n}</Chip>) : <span className="faint">nenhuma</span>],
            ['Entraria', candidates.filter(n => !inWeek.has(n)).map(n => <Chip key={n}>#{n}</Chip>)],
          ]} />
          {sug && <Well className="pad"><p style={{ color: 'var(--t2)', fontSize: 13 }}>{sug.weekNote}</p></Well>}
          <p className="faint" style={{ fontSize: 12.5 }}>Ao mandar a fila, o Tech Lead começa a planejar cada issue nova. Os planos chegam na porta 3.</p>
        </Panel>
        <Panel tour="priorizar-metas" title="Suas metas" icon="sparkle"><Well>{(s?.settings.goals ?? []).map(g => <div className="row" key={g} style={{ padding: '8px 12px' }}><Pill tone="p" dot={false}>{g}</Pill></div>)}</Well><p className="faint" style={{ fontSize: 12.5 }}>Issues que treinam uma meta sobem um pouco. Mude em <Code>cleandeski</Code>.</p></Panel>
      </aside>
    </Shell>
  );
}

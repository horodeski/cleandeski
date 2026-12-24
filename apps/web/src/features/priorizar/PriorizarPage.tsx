import { useEffect, useState } from 'react';
import { api } from '../../api/client';
import { useAction, useAppState } from '../../api/hooks';
import { DoorTabs, Shell } from '../../app/Shell';
import { Avatar, Button, Chip, Code, Empty, ErrorNote, Hero, Kbd, KVs, Panel, Pill, Well } from '../../ui/kit';
import { Icon } from '../../ui/icons';
import { useHotkeys } from '../../lib/useHotkeys';

/** Porta 2: a ordem do Scrum, com o porquê de cada posição, e a linha da semana. */
export function PriorizarPage() {
  const { data: s } = useAppState();
  const prioritize = useAction(api.prioritize);
  const decide = useAction(api.decideSuggestion);
  const reorder = useAction(api.reorder);
  const setWeek = useAction(api.setWeek);

  const sug = s?.backlog.suggestion?.status === 'pending' ? s.backlog.suggestion : null;
  const serverOrder = sug?.order ?? s?.backlog.order ?? [];
  const [order, setOrder] = useState<number[]>(serverOrder);
  const [sel, setSel] = useState<number | null>(null);
  const [drag, setDrag] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  useEffect(() => { setOrder(serverOrder); }, [serverOrder.join(',')]); // eslint-disable-line react-hooks/exhaustive-deps

  const cap = s?.settings.capacity ?? 4;
  const dirty = !sug && order.join(',') !== (s?.backlog.order ?? []).join(',');
  const move = (n: number, to: number) => setOrder(o => { const a = o.filter(x => x !== n); a.splice(Math.max(0, Math.min(a.length, to)), 0, n); return a; });
  useHotkeys({
    arrowup: () => { if (sel !== null && !sug) move(sel, order.indexOf(sel) - 1); },
    arrowdown: () => { if (sel !== null && !sug) move(sel, order.indexOf(sel) + 1); },
  });

  const issue = (n: number) => s?.issues.find(i => i.number === n);
  const size = (n: number) => (s?.proposals[n]?.status === 'accepted' ? s.proposals[n]!.size : null);
  const done = (n: number) => s?.runs[n]?.phase === 'done';
  const candidates = order.filter(n => !done(n)).slice(0, cap);
  const inWeek = new Set(s?.backlog.week ?? []);

  return (
    <Shell crumbs={['Mesa', 'Porta 2 · Priorizar']} tabs={<DoorTabs active={2} />}>
      <div className="col">
        <Hero
          tour="priorizar-hero"
          title={`Backlog · ${order.length} issues`}
          sub={sug ? 'Esta é a ordem que o Scrum sugere. Aceite ou mantenha a sua.' : 'Arraste, ou selecione e use ↑ ↓. A linha amarela é o que cabe na semana.'}
          right={<span style={{ display: 'flex', gap: 8 }}>
            <Button icon="refresh" onClick={() => prioritize.mutate([])} disabled={prioritize.isPending || Boolean(sug)}>Pedir nova ordem ao Scrum</Button>
            <Button data-tour="mandar-semana" primary icon="bolt" disabled={Boolean(sug) || dirty || !candidates.length} onClick={() => setWeek.mutate([candidates])}>Mandar a semana para a Mesa</Button>
          </span>}
        />
        <ErrorNote error={prioritize.error ?? decide.error ?? reorder.error ?? setWeek.error} />
        {dirty && <div className="actions"><span className="grow" style={{ color: 'var(--t2)' }}>Você mudou a ordem.</span><Button onClick={() => setOrder(s?.backlog.order ?? [])}>Desfazer</Button><Button primary onClick={() => reorder.mutate([order])}>Salvar a ordem</Button></div>}
        <Panel tour="priorizar-ordem" title={sug ? 'Ordem sugerida pelo Scrum' : 'Ordem'} icon="list" actions={`linha da semana depois da ${cap}ª`}>
          <Well>
            {!order.length && <Empty>Sem issues. Conecte o repositório primeiro.</Empty>}
            {order.map((n, i) => {
              const it = issue(n);
              const up = sug?.highlight?.issue === n;
              return (
                <div key={n} style={{ display: 'contents' }}>
                  {i === cap && <div className="weekline" data-tour="weekline">fora desta semana</div>}
                  <div
                    className={`blrow ${up ? 'up' : ''} ${sel === n ? 'sel' : ''} ${over === n ? 'drop' : ''}`}
                    data-testid={`linha-${n}`}
                    draggable={!sug}
                    onClick={() => setSel(n)}
                    onDragStart={() => setDrag(n)}
                    onDragOver={e => { e.preventDefault(); setOver(n); }}
                    onDragLeave={() => setOver(null)}
                    onDrop={() => { if (drag !== null) move(drag, order.indexOf(n)); setDrag(null); setOver(null); }}
                  >
                    <span className="faint"><Icon name="grip" size={14} /></span>
                    <span className="mono faint">{i + 1}</span>
                    <span className="mono" style={{ color: 'var(--t2)', fontSize: 12 }}>#{n}</span>
                    <span style={{ display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0 }}>
                      <span className="t">{it?.title ?? `#${n}`}{size(n) && <Chip>{size(n)}</Chip>}{s?.backlog.goals[n] && <Pill tone="p" dot={false}>{s.backlog.goals[n]}</Pill>}</span>
                      {s?.backlog.reasons[n] && <span style={{ fontSize: 12.5, color: 'var(--t2)' }}>{s.backlog.reasons[n]}</span>}
                    </span>
                    <span>{up && sug?.highlight ? <Pill tone="a" dot={false}>▲ {sug.highlight.from}º → {sug.highlight.to}º</Pill> : inWeek.has(n) ? <Pill tone="g" dot={false}>na Mesa</Pill> : done(n) ? <Pill dot={false}>PR aberto</Pill> : null}</span>
                  </div>
                </div>
              );
            })}
          </Well>
          <span className="faint" style={{ fontSize: 12 }}><Kbd>↑</Kbd> <Kbd>↓</Kbd> move a selecionada</span>
        </Panel>
      </div>
      <aside className="side">
        {sug && (
          <Panel tour="priorizar-porque" title={sug.highlight ? `Por que a #${sug.highlight.issue} subiu` : 'Nova ordem'} icon="sparkle" actions={<span style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}><Avatar role="sm" size={18} /> Scrum</span>}>
            <Well className="pad"><p>{sug.highlight?.reason ?? sug.weekNote}</p></Well>
            <div className="actions"><Button primary onClick={() => decide.mutate([true, undefined])}>Aceitar a ordem</Button><Button onClick={() => decide.mutate([false, undefined])}>Manter a minha</Button></div>
          </Panel>
        )}
        <Panel tour="priorizar-semana" title="Semana" icon="clock">
          <KVs rows={[
            ['Vagas', <Chip key="c">{cap}</Chip>],
            ['Na Mesa', s?.backlog.week.length ? s.backlog.week.map(n => <Chip key={n}>#{n}</Chip>) : <span className="faint">nenhuma</span>],
            ['Entraria', candidates.filter(n => !inWeek.has(n)).map(n => <Chip key={n}>#{n}</Chip>)],
          ]} />
          {sug && <Well className="pad"><p style={{ color: 'var(--t2)', fontSize: 13 }}>{sug.weekNote}</p></Well>}
          <p className="faint" style={{ fontSize: 12.5 }}>Ao mandar a semana, o Tech Lead começa a planejar cada issue nova. Os planos chegam na porta 3.</p>
        </Panel>
        <Panel tour="priorizar-metas" title="Suas metas" icon="sparkle"><Well>{(s?.settings.goals ?? []).map(g => <div className="row" key={g} style={{ padding: '8px 12px' }}><Pill tone="p" dot={false}>{g}</Pill></div>)}</Well><p className="faint" style={{ fontSize: 12.5 }}>Issues que treinam uma meta sobem um pouco. Mude em <Code>Mini empresa</Code>.</p></Panel>
      </aside>
    </Shell>
  );
}

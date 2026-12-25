import { useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { measuredSize, suggestedOrder } from '@cleandeski/shared';
import { api } from '../../api/client';
import { useAction, useAppState } from '../../api/hooks';
import { DoorTabs, Shell } from '../../app/Shell';
import { Button, Empty, ErrorNote, Hero, Kbd, Panel, Pill } from '../../ui/kit';
import { Icon } from '../../ui/icons';
import { useHotkeys } from '../../lib/useHotkeys';
import { moveTo, useSortable } from '../../lib/useSortable';
import { movedByYou } from '../../lib/ordem';
import { SIZE_NAME, goesToPO } from '../../lib/format';
import { NovaTarefa } from './NovaTarefa';
import { OrdemDoPO } from './OrdemDoPO';
import { IssueDetail } from './IssueDetail';

/** Porta 1, com o PO: à esquerda, a ordem de prioridade e a fila; à direita, a issue selecionada e a proposta dele. */
export function BacklogPage() {
  const { data: s } = useAppState();
  const prioritize = useAction(api.prioritize);
  const decide = useAction(api.decideSuggestion);
  const reorder = useAction(api.reorder);
  const setWeek = useAction(api.setWeek);
  const save = useAction(api.settings);
  const nav = useNavigate();
  const picked = Number(useParams().n) || null;
  const [params, setParams] = useSearchParams();
  const creating = params.has('nova');

  const last = s?.backlog.suggestion ?? null;
  const pending = last?.status === 'pending';
  const serverOrder = pending ? suggestedOrder(last.order, s!.backlog.order) : s?.backlog.order ?? [];
  const [order, setOrder] = useState<number[]>(serverOrder);
  useEffect(() => { setOrder(serverOrder); }, [serverOrder.join(',')]); // eslint-disable-line react-hooks/exhaustive-deps

  const waiting = order.filter(n => s?.proposals[n]?.status === 'pending');
  // Sem escolha, abre a primeira proposta. Se há uma ordem nova para responder, ela vem antes: uma decisão por vez.
  const sel = picked ?? (pending ? null : waiting[0] ?? null);
  const select = (n: number) => nav(`/backlog/${n}`, { replace: true });
  const arrived = picked !== null && order.includes(picked);
  useEffect(() => { if (arrived) document.querySelector(`[data-testid="linha-${picked}"]`)?.scrollIntoView?.({ block: 'nearest' }); }, [arrived, picked]);

  const cap = s?.settings.capacity ?? 4;
  const dirty = order.length > 0 && order.join(',') !== serverOrder.join(',');
  const move = (n: number, to: number) => setOrder(o => moveTo(o, n, to));
  /** A proposta seguinte, dando a volta na lista. */
  const step = (d: 1 | -1) => {
    const others = waiting.filter(n => n !== sel);
    if (!others.length) return undefined;
    const at = sel === null ? -1 : order.indexOf(sel);
    return d > 0 ? others.find(n => order.indexOf(n) > at) ?? others[0] : [...others].reverse().find(n => order.indexOf(n) < at) ?? others.at(-1);
  };
  const go = (d: 1 | -1) => { const n = step(d); if (n !== undefined) select(n); };
  useHotkeys({
    j: () => go(1), k: () => go(-1),
    arrowup: () => { if (sel !== null) move(sel, order.indexOf(sel) - 1); },
    arrowdown: () => { if (sel !== null) move(sel, order.indexOf(sel) + 1); },
  });

  const issue = (n: number) => s?.issues.find(i => i.number === n);
  const done = (n: number) => s?.runs[n]?.phase === 'done';
  const candidates = order.filter(n => !done(n)).slice(0, cap);
  /** A linha vem depois da última que cabe: as que já têm PR não ocupam vaga. */
  const lineAt = (o: number[]) => { const fit = o.filter(n => !done(n)).slice(0, cap); return fit.length === cap ? o.indexOf(fit[cap - 1]!) + 1 : o.length; };
  const line = lineAt(order);
  const sort = useSortable({ order, lineAt, onDrop: setOrder });
  const shownLine = lineAt(sort.preview);
  const inWeek = new Set(s?.backlog.week ?? []);
  const entering = candidates.filter(n => !inWeek.has(n));
  const moved = last && last.status !== 'rejected' ? movedByYou(last.order, order) : new Map<number, number>();

  /** Depois de mandar, a pessoa fica aqui se o PO vai refinar alguma, ou segue para os planos. */
  const send = () => {
    const toPO = entering.find(n => { const i = issue(n); return i && !s!.plans[n] && goesToPO(i, s!); });
    setWeek.mutate([candidates], { onSuccess: () => (toPO !== undefined ? select(toPO) : nav('/planos')) });
  };

  const status = (n: number) => {
    const p = s?.proposals[n]?.status, run = s?.runs[n];
    if (done(n)) return <Pill dot={false}>PR aberto</Pill>;
    if (p === 'pending') return <Pill tone="a">É com você</Pill>;
    if (p === 'refining') return <Pill tone="g">refinando…</Pill>;
    if (run?.status === 'error') return <Pill tone="r">parou com erro</Pill>;
    return inWeek.has(n) ? <Pill tone="g" dot={false}>na Mesa</Pill> : null;
  };
  const size = (n: number) => {
    const known = measuredSize(s?.proposals[n]), guess = s?.backlog.sizes[n];
    return known ? <span className="faint">{SIZE_NAME[known]}</span> : guess ? <span className="faint" title="Palpite do PO, sem ler o código. Ele mede quando refina.">parece {SIZE_NAME[guess]}</span> : null;
  };
  const selected = sel !== null ? issue(sel) : undefined;

  return (
    <Shell crumbs={['Mesa', 'Porta 1 · Backlog']} tabs={<DoorTabs active={1} />}>
      <div className="col">
        <Hero
          tour="backlog-hero"
          title={`Backlog · ${order.length} issues`}
          sub={!pending && !dirty && entering.length ? `Ao mandar a fila, ${entering.length === 1 ? 'entra' : 'entram'}: ${entering.map(n => `#${n}`).join(', ')}.` : 'Escolha o que fazer agora. O que está acima da linha amarela entra na fila.'}
          right={
            <Button data-tour="mandar-fila" primary={!pending} icon="bolt" disabled={pending || dirty || !candidates.length || setWeek.isPending} onClick={send}>Mandar a fila para a Mesa</Button>
          }
        />
        <ErrorNote error={prioritize.error ?? decide.error ?? reorder.error ?? setWeek.error ?? save.error} />
        {creating && <NovaTarefa blocked={dirty} onClose={() => setParams({})} onCreated={select} />}
        <div className="backlog">
          <div className="col">
            <Panel tour="backlog-ordem" title="Ordem de prioridade" icon="list" actions={<span className="slots" data-tour="backlog-vagas">
              {cap === 1 ? 'cabe 1 na fila' : `cabem ${cap} na fila`}
              <Button className="sm" aria-label="Menos uma vaga" disabled={!s || cap <= 1 || save.isPending} onClick={() => save.mutate([{ capacity: cap - 1 }])}>−</Button>
              <Button className="sm" aria-label="Mais uma vaga" disabled={!s || cap >= 10 || save.isPending} onClick={() => save.mutate([{ capacity: cap + 1 }])}>+</Button>
            </span>}>
              {s && order.length > 0 && <OrdemDoPO backlog={s.backlog} moved={moved.size} busy={prioritize.isPending || decide.isPending} dirty={dirty} onAsk={() => prioritize.mutate([])} onDecide={a => decide.mutate([a, undefined])} onRestore={() => setOrder(suggestedOrder(last!.order, order))} />}
              <div ref={sort.listRef} className={`well ${sort.dragging !== null ? 'sorting' : ''}`}>
                {s && !order.length && <div className="first-task"><p>Tudo começa com uma tarefa.</p><span className="faint">Basta um título. O PO cuida do resto quando ela entrar na fila.</span>{!creating && <Button primary icon="plus" onClick={() => setParams({ nova: '1' })}>Criar a primeira tarefa</Button>}</div>}
                {order.map((n, i) => {
                  const at = sort.preview.indexOf(n);
                  const was = moved.get(n);
                  return (
                    <div key={n} style={{ display: 'contents' }}>
                      {i === line && <div className="weekline" data-tour="weekline" data-sort="line" style={sort.styleOf('line')}>fora da fila</div>}
                      <div
                        className={`blrow ${sel === n ? 'sel' : ''} ${at < shownLine ? 'in' : ''} ${sort.dragging === n ? (sort.settling ? 'lifted settling' : 'lifted') : ''}`}
                        data-testid={`linha-${n}`}
                        data-sort={n}
                        style={sort.styleOf(n)}
                        tabIndex={0}
                        aria-current={sel === n ? 'true' : undefined}
                        onClick={() => select(n)}
                        onKeyDown={e => { if (e.key === 'Enter' && e.target === e.currentTarget) select(n); }}
                        onPointerDown={e => sort.start(n, e)}
                      >
                        <span className="faint grip"><Icon name="grip" size={14} /></span>
                        <span className="mono faint">{at + 1}</span>
                        <span className="blrow-b">
                          <span className="t">{issue(n)?.title ?? 'issue fechada'}</span>
                          <span className="meta"><span className="mono faint">#{n}</span>{size(n)}{s?.proposals[n]?.status === 'accepted' && <span className="faint">refinada</span>}{s?.backlog.goals[n] && <Pill tone="p" dot={false}>{s.backlog.goals[n]}</Pill>}</span>
                          {was !== undefined ? <span className="yours">Você mudou. O PO sugeriu {was}º.</span>
                            : last && !last.order.includes(n) ? <span className="why">Nova: o PO ainda não comparou.</span>
                            : s?.backlog.reasons[n] && <span className="why">{s.backlog.reasons[n]}</span>}
                        </span>
                        <span>{status(n)}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
              <span className="faint" style={{ fontSize: 12 }}>Arraste para mudar, ou <Kbd>↑</Kbd> <Kbd>↓</Kbd> na selecionada. <Kbd>J</Kbd> <Kbd>K</Kbd> passam pelas que esperam você.</span>
            </Panel>
            {dirty && <div className="actions savebar"><span className="grow">Você mudou a ordem. Entram na fila: {candidates.map(n => `#${n}`).join(', ')}.</span><Button disabled={reorder.isPending} onClick={() => setOrder(serverOrder)}>Desfazer</Button><Button primary disabled={reorder.isPending} onClick={() => reorder.mutate([order])}>Salvar a ordem</Button></div>}
          </div>
          <div className="detail">
            {s && selected ? <IssueDetail key={selected.number} issue={selected} s={s} inLine={candidates.includes(selected.number)} next={step(1)} onNext={() => go(1)} />
              : <Panel title="Nenhuma issue selecionada" icon="sparkle"><Empty>{pending ? 'Primeiro, veja a ordem que o PO montou. Clique numa issue para ler o detalhe.' : 'Clique numa issue para ver por que ela está ali e o que o PO propõe.'}</Empty></Panel>}
          </div>
        </div>
      </div>
    </Shell>
  );
}

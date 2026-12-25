import { Fragment } from 'react';
import { useNavigate } from 'react-router-dom';
import { ROLE_INFO, type RoleId, type RunState } from '@cleandeski/shared';
import { api } from '../../api/client';
import { useAction, useAppState, useOverview } from '../../api/hooks';
import { Shell, doorHref } from '../../app/Shell';
import { FocusPill } from '../../app/FocusPill';
import { Avatar, Button, Chip, Empty, ErrorNote, Hero, Kbd, KVs, Panel, Pill, Well } from '../../ui/kit';
import { useHotkeys } from '../../lib/useHotkeys';
import { useFocus } from '../../lib/focus';
import { dayMonth, needsRefining, mondayOf, plural } from '../../lib/format';
import { DevCard } from './DevCard';
import { roleNow, runLabel } from './now';

/** A Mesa: tudo que espera você, em 4 portas iguais. */
export function PortasPage() {
  const { data: o, isLoading } = useOverview();
  const { data: s } = useAppState();
  const nav = useNavigate();
  const doors = o?.doors ?? [];
  const total = doors.reduce((a, d) => a + d.count, 0);
  const open = (i: number) => { const d = doors[i]; if (d) nav(doorHref(d.n, d.items[0]?.issue)); };
  const ronda = () => { const i = doors.findIndex(d => d.count > 0); if (i >= 0) open(i); };
  const focus = useFocus();
  useHotkeys({ '1': () => open(0), '2': () => open(1), '3': () => open(2), '4': () => open(3), r: ronda, f: focus.toggle });

  const title = (n: number) => s?.issues.find(i => i.number === n)?.title ?? `#${n}`;

  // Com a porta vazia, ela mostra o que já foi lido e dá para começar.
  const issues = s?.issues ?? [];
  const shallow = issues.filter(i => needsRefining(i, s?.proposals[i.number])).length;
  const start: Record<number, { title: string; sub: string } | undefined> = {
    1: shallow ? { title: plural(shallow, 'issue rasa', 'issues rasas'), sub: 'peça ao PO para refinar' } : undefined,
    2: issues.length ? { title: `${plural(issues.length, 'issue', 'issues')} no backlog`, sub: 'peça ao Scrum para ordenar' } : undefined,
  };

  const monday = mondayOf(new Date());
  const done = Object.values(s?.runs ?? {}).filter(r => r.phase === 'done' && new Date(r.updatedAt) >= monday);
  const onDesk = (o?.week ?? []).filter(n => s?.runs[n]?.phase !== 'done');
  const free = Math.max(0, (o?.capacity ?? 0) - done.length - onDesk.length);

  return (
    <Shell crumbs={['Workspace', 'Mesa']} right={<FocusPill />}>
      <div className="col">
        <Hero
          tour="mesa-hero"
          title={isLoading ? 'Carregando…' : total ? `${plural(total, 'coisa espera', 'coisas esperam')} você, em ${doors.filter(d => d.count).length} ${doors.filter(d => d.count).length === 1 ? 'porta' : 'portas'}` : 'Nada espera você agora'}
          sub={!total && issues.length ? `${plural(issues.length, 'issue lida', 'issues lidas')} do GitHub. Para começar, peça ao PO para refinar ou ao Scrum para ordenar.` : 'Cada porta é um tipo de decisão. Dentro dela, tudo é do mesmo jeito: ler, decidir, seguir.'}
          right={<span data-tour="ronda"><Button primary icon="bolt" onClick={ronda} disabled={!total}>Começar a ronda</Button></span>}
        />
        <div className="doors" data-tour="doors">
          {doors.map((d, i) => (
            <Fragment key={d.n}>
            {d.role === 'qa' && <DevCard running={o?.running ?? []} title={title} />}
            <div className={`door door-${d.role}`} data-testid={`porta-${d.n}`} data-tour={`porta-${d.n}`}>
              <header className="door-h"><Avatar role={d.role} size={29} /><h2>{ROLE_INFO[d.role].name}</h2><Kbd>{d.n}</Kbd></header>
              <div className="door-b">
                <span className="count"><b style={{ color: d.count ? '#fbbf24' : 'var(--t3)' }}>{d.count}</b><span>{d.title}</span></span>
                <Well>{d.items[0] ? <div className="item"><span>{d.n === 2 ? '' : `#${d.items[0].issue} · `}{d.items[0].title}</span><span>{d.items[0].sub}</span></div> : start[d.n] ? <div className="item"><span>{start[d.n]!.title}</span><span>{start[d.n]!.sub}</span></div> : <div className="empty">Nada esperando.</div>}</Well>
                <Button primary={d.count > 0} disabled={!d.count && !start[d.n] && d.n !== 2} onClick={() => open(i)}>{['Refinar', 'Ver o backlog', 'Ver os planos', 'Ver as prévias'][i]}</Button>
              </div>
            </div>
            </Fragment>
          ))}
        </div>
        <div className="hint" data-tour="atalhos"><span><Kbd>1</Kbd>–<Kbd>4</Kbd> abre cada porta</span><span><Kbd>R</Kbd> faz a ronda pelas 4</span><span><Kbd>F</Kbd> liga o foco</span><span className="right">Só erro interrompe o foco. O resto espera nas portas.</span></div>
        <Panel tour="running" title="Andando sozinho" icon="flow" actions={o ? plural(o.running.length, 'issue', 'issues') : ''}>
          <Well>
            {!o?.running.length && <Empty>Nenhum agente trabalhando agora.</Empty>}
            {o?.running.map(r => <RunningRow key={r.issue} run={r} title={title(r.issue)} />)}
          </Well>
        </Panel>
      </div>
      <aside className="side">
        <Panel tour="semana" title="Fila" icon="clock">
          <KVs rows={[[`Feitas desde ${dayMonth(monday)}`, <Chip key="f">{done.length}</Chip>], ['Na Mesa', onDesk.length ? <Chip key="m">{onDesk.map(n => `#${n}`).join(' ')}</Chip> : <span className="faint">nenhuma</span>]]} />
          <div className="weekbar" role="img" aria-label={`${plural(done.length, 'feita', 'feitas')}, ${onDesk.length} na Mesa, ${plural(free, 'vaga livre', 'vagas livres')}`}>
            {done.map(r => <i key={r.issue} className="done" />)}{onDesk.map(n => <i key={n} className="desk" />)}{Array.from({ length: free }, (_, i) => <i key={`v${i}`} />)}
          </div>
        </Panel>
        <Panel tour="empresa" title="Seu time" icon="shield" actions={<Button onClick={() => nav('/time')}>Ajustar</Button>}>
          <Well>
            {(Object.keys(ROLE_INFO) as RoleId[]).map(r => (
              <div className="row mate" key={r}><Avatar role={r} /><span className="grow"><span>{ROLE_INFO[r].name}</span><span className="sub">{ROLE_INFO[r].short}</span></span><span className="mate-now">{s ? roleNow(r, s, doors) : ''}</span></div>
            ))}
          </Well>
        </Panel>
        {!o?.syncedAt && <Panel title="Primeiro passo" icon="branch"><p className="faint">Conecte o repositório para o time ler as suas issues.</p><Button primary onClick={() => nav('/conectar')}>Conectar</Button></Panel>}
      </aside>
    </Shell>
  );
}

/** Uma issue com um agente. Se parou com erro, dá para tentar de novo daqui mesmo. */
function RunningRow({ run, title }: { run: RunState; title: string }) {
  const nav = useNavigate();
  const retry = useAction(api.retry);
  const failed = run.status === 'error';
  return (
    <div className="row" style={{ cursor: 'pointer' }} onClick={() => nav(`/issue/${run.issue}?aba=andamento`)}>
      <Avatar role={run.role} />
      <span className="grow">
        <span>#{run.issue} · {title}</span>
        <span className="sub">{ROLE_INFO[run.role].name} · {run.note}{failed && ' · avisa mesmo no foco'}</span>
        <ErrorNote error={retry.error} />
      </span>
      <Pill tone={failed ? 'r' : 'g'}>{runLabel(run)}</Pill>
      {failed && <Button className="sm" icon="refresh" aria-label={`Tentar de novo a #${run.issue}`} disabled={retry.isPending} onClick={e => { e.stopPropagation(); retry.mutate([run.issue]); }}>Tentar de novo</Button>}
    </div>
  );
}

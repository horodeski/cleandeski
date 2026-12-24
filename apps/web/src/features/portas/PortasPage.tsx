import { useNavigate } from 'react-router-dom';
import { ROLE_INFO, type RoleId } from '@cleandeski/shared';
import { useAppState, useOverview } from '../../api/hooks';
import { Shell, DoorTabs, doorHref } from '../../app/Shell';
import { Avatar, Button, Chip, Empty, Hero, Kbd, KVs, Panel, Pill, Well } from '../../ui/kit';
import { useHotkeys } from '../../lib/useHotkeys';
import { plural } from '../../lib/format';

/** A Mesa: tudo que espera você, em 4 portas iguais. */
export function PortasPage() {
  const { data: o, isLoading } = useOverview();
  const { data: s } = useAppState();
  const nav = useNavigate();
  const doors = o?.doors ?? [];
  const total = doors.reduce((a, d) => a + d.count, 0);
  const open = (i: number) => { const d = doors[i]; if (d) nav(doorHref(d.n, d.items[0]?.issue)); };
  const ronda = () => { const i = doors.findIndex(d => d.count > 0); if (i >= 0) open(i); };
  useHotkeys({ '1': () => open(0), '2': () => open(1), '3': () => open(2), '4': () => open(3), r: ronda });

  const title = (n: number) => s?.issues.find(i => i.number === n)?.title ?? `#${n}`;

  return (
    <Shell crumbs={['Mesa']} tabs={<DoorTabs />}>
      <div className="col">
        <Hero
          tour="mesa-hero"
          title={isLoading ? 'Carregando…' : total ? `${plural(total, 'coisa espera', 'coisas esperam')} você, em ${doors.filter(d => d.count).length} ${doors.filter(d => d.count).length === 1 ? 'porta' : 'portas'}` : 'Nada espera você agora'}
          sub="Cada porta é um tipo de decisão. Dentro dela, tudo é do mesmo jeito: ler, decidir, seguir."
          right={<span data-tour="ronda"><Button primary icon="bolt" onClick={ronda} disabled={!total}>Começar a ronda</Button></span>}
        />
        <div className="doors" data-tour="doors">
          {doors.map((d, i) => (
            <div className="door" key={d.n} data-testid={`porta-${d.n}`} data-tour={`porta-${d.n}`}>
              <span className="n"><span>porta {d.n}</span><Kbd>{d.n}</Kbd></span>
              <span className="count"><b style={{ color: d.count ? '#fbbf24' : 'var(--t3)' }}>{d.count}</b><span>{d.title}</span></span>
              <span className="who"><Avatar role={d.role} size={20} />com o {ROLE_INFO[d.role].name}</span>
              <Well>{d.items[0] ? <div className="item"><span>{d.items[0].title}</span><span>{d.items[0].sub}</span></div> : <div className="empty">Nada esperando.</div>}</Well>
              <Button primary={d.count > 0} disabled={!d.count && d.n !== 2} onClick={() => open(i)}>{['Refinar', 'Ver o backlog', 'Abrir o plano', 'Abrir a prévia'][i]}</Button>
            </div>
          ))}
        </div>
        <div className="hint" data-tour="atalhos"><span><Kbd>1</Kbd>–<Kbd>4</Kbd> abre cada porta</span><span><Kbd>R</Kbd> faz a ronda</span><span className="right">Só erro chama você fora das portas.</span></div>
        <Panel tour="running" title="Andando sozinho" icon="flow" actions={o ? plural(o.running.length, 'issue', 'issues') : ''}>
          <Well>
            {!o?.running.length && <Empty>Nenhum agente trabalhando agora.</Empty>}
            {o?.running.map(r => (
              <div className="row" key={r.issue} style={{ cursor: 'pointer' }} onClick={() => nav(`/issue/${r.issue}?aba=andamento`)}>
                <Avatar role={r.role as RoleId} />
                <span className="grow"><span>#{r.issue} · {title(r.issue)}</span><span className="sub">{ROLE_INFO[r.role as RoleId].name} · {r.note}</span></span>
                <Pill tone={r.status === 'error' ? 'r' : 'g'}>{r.status === 'error' ? 'erro' : 'trabalhando'}</Pill>
              </div>
            ))}
          </Well>
        </Panel>
      </div>
      <aside className="side">
        <Panel tour="semana" title="Semana" icon="clock" actions={<Button className="sm" onClick={() => nav('/priorizar')}>Planejar</Button>}>
          <KVs rows={[['Vagas', <Chip key="v">{o ? `${o.week.length} / ${o.capacity}` : '—'}</Chip>], ['Na Mesa', o?.week.length ? o.week.map(n => <Chip key={n}>#{n}</Chip>) : <span className="faint">nenhuma</span>]]} />
        </Panel>
        <Panel tour="empresa" title="Seu cleandeski" icon="shield" actions={<Button className="sm" onClick={() => nav('/time')}>Ajustar</Button>}>
          <Well>
            {(Object.keys(ROLE_INFO) as RoleId[]).map(r => {
              const runs = Object.values(s?.runs ?? {}).filter(x => x.role === r && x.status === 'working');
              return <div className="row" key={r} style={{ padding: '9px 12px' }}><Avatar role={r} size={22} /><span className="grow">{ROLE_INFO[r].name}</span><span className="faint" style={{ fontSize: 12 }}>{runs.length ? runs.map(x => `#${x.issue}`).join(' ') : s?.settings.roles[r]?.enabled === false ? 'desligado' : 'livre'}</span></div>;
            })}
          </Well>
        </Panel>
        {!o?.syncedAt && <Panel title="Primeiro passo" icon="branch"><p className="faint">Conecte o repositório para o time ler as suas issues.</p><Button primary onClick={() => nav('/conectar')}>Conectar</Button></Panel>}
      </aside>
    </Shell>
  );
}

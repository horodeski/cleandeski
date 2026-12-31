import { useState } from 'react';
import { ROLE_INFO, type RoleId, type State } from '@cleandeski/shared';
import { useAppState, useOverview } from '../../api/hooks';
import { Shell } from '../../app/Shell';
import { Empty, Hero, KVs, Panel, Pill, Well } from '../../ui/kit';
import { dayMonth, mondayOf, time } from '../../lib/format';
import { Entregas, Numeros } from './Numeros';
import { byIssue, costOf, money, usageSince } from '../../lib/usage';

const OUTCOME = {
  followed: ['seguiu a recomendação', 'g'], different: ['diferente da recomendação', 'a'], accepted: ['aceitou', 'g'],
  rejected: ['recusou', 'n'], adjusted: ['ajustou', 'b'],
} as const;
const DOORS = ['Refinar', 'Plano', 'Construção'];
const titleOf = (s: State, n: number | null) => (n === null ? '' : s.issues.find(i => i.number === n)?.title ?? 'tarefa fechada');

/** Os números do time e o porquê de cada escolha da pessoa. */
export function DadosPage() {
  const { data: s } = useAppState();
  return (
    <Shell crumbs={['Dados']} hero={<Hero title="Dados" sub="O que já saiu, quanto custou e o que você escolheu." />}>
      <div className="col">{s && <><Numeros s={s} /><Entregas s={s} /><Consumo s={s} /><Diario s={s} /></>}</div>
    </Shell>
  );
}

function Consumo({ s }: { s: State }) {
  const { data: o } = useOverview();
  const first = s.usage[0];
  if (!first) return <Panel title="Consumo" icon="bars"><Well><Empty>A contagem começa quando um agente terminar o próximo trabalho.</Empty></Well></Panel>;
  return (
    <Panel title="Consumo" icon="bars" actions={o?.agents === 'mock' ? 'modo de exemplo: não é real' : 'estimativa pelo preço da API'}>
      <KVs rows={[
        ['Hoje', <b key="d" className="mono">{money(costOf(usageSince(s.usage, 'day')))}</b>],
        [`Semana, desde ${dayMonth(mondayOf(new Date()))}`, <b key="w" className="mono">{money(costOf(usageSince(s.usage, 'week')))}</b>],
        [`Tudo, desde ${dayMonth(new Date(first.at))}`, <b key="a" className="mono">{money(costOf(s.usage))}</b>],
      ]} />
      <KVs rows={(Object.keys(ROLE_INFO) as RoleId[]).map(r => [ROLE_INFO[r].name, <span key={r} className="mono">{money(costOf(s.usage.filter(u => u.role === r)))}</span>])} />
      <KVs rows={byIssue(s.usage).slice(0, 8).map(t => [t.issue === null ? 'Ordem de prioridade (PO)' : `#${t.issue} · ${titleOf(s, t.issue)}`, <span key="v" className="mono">{money(t.cost)}</span>])} />
    </Panel>
  );
}

function Diario({ s }: { s: State }) {
  const [door, setDoor] = useState<number | null>(null);
  const all = s.decisions;
  const list = door ? all.filter(d => d.door === door) : all;
  return (
    <Panel title="Suas decisões" icon="book" actions="vão junto na descrição do PR">
      <div className="actions">{[null, 1, 2, 3].map(d => <button type="button" key={String(d)} className={`btn sm ${door === d ? 'on' : ''}`} aria-pressed={door === d} onClick={() => setDoor(d)}>{d ? `${DOORS[d - 1]} · ${all.filter(x => x.door === d).length}` : `Tudo · ${all.length}`}</button>)}</div>
      <Well>
        {!list.length ? <Empty>Nenhuma decisão ainda. Elas aparecem aqui quando você decide numa porta.</Empty> : (
          <table className="t"><thead><tr><th>Quando</th><th>Tarefa</th><th>Decisão</th><th>Escolha</th><th style={{ textAlign: 'right' }}>Resultado</th></tr></thead><tbody>
            {list.map(d => (
              <tr key={d.id}>
                <td className="mono faint">{dayMonth(new Date(d.at))} {time(d.at)}</td>
                <td>{d.issue !== null ? <span className="mono">#{d.issue}</span> : '—'}<div className="faint" style={{ fontSize: 12 }}>{titleOf(s, d.issue)}</div></td>
                <td>{d.title}{d.reason && <div className="reason">Seu motivo: “{d.reason}”</div>}</td>
                <td><span className="chip">{d.choice}</span></td>
                <td style={{ textAlign: 'right' }}><Pill tone={OUTCOME[d.outcome][1]}>{OUTCOME[d.outcome][0]}</Pill></td>
              </tr>
            ))}
          </tbody></table>
        )}
      </Well>
    </Panel>
  );
}

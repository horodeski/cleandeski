import { useState } from 'react';
import { useAppState } from '../../api/hooks';
import { Shell } from '../../app/Shell';
import { Empty, Hero, Panel, Pill, Well } from '../../ui/kit';
import { time } from '../../lib/format';

const OUTCOME = {
  followed: ['seguiu a recomendação', 'g'], different: ['diferente da recomendação', 'a'], accepted: ['aceitou', 'g'],
  rejected: ['recusou', 'n'], adjusted: ['ajustou', 'b'],
} as const;
const DOORS = ['Refinar', 'Plano', 'Construção'];

/** A Documentação do projeto. Por enquanto, é o diário: o porquê de cada escolha sua, por issue e por porta. */
export function DiarioPage() {
  const { data: s } = useAppState();
  const [door, setDoor] = useState<number | null>(null);
  const all = s?.decisions ?? [];
  const list = door ? all.filter(d => d.door === door) : all;
  const title = (n: number | null) => (n === null ? '' : s?.issues.find(i => i.number === n)?.title ?? '');
  return (
    <Shell crumbs={['Documentação']} hero={
      <Hero title="Documentação" sub="O que o time perguntou, o que você escolheu e por quê. Vai junto na descrição do PR." />
    }>
      <div className="col">
        <div className="actions">{[null, 1, 2, 3].map(d => <button key={String(d)} className={`btn sm ${door === d ? 'on' : ''}`} aria-pressed={door === d} onClick={() => setDoor(d)}>{d ? `${DOORS[d - 1]} · ${all.filter(x => x.door === d).length}` : `Tudo · ${all.length}`}</button>)}</div>
        <Panel title="Diário de decisões" icon="book">
          <Well>
            {!list.length ? <Empty>Nenhuma decisão ainda. Elas aparecem aqui quando você decide numa porta.</Empty> : (
              <table className="t"><thead><tr><th>Hora</th><th>Issue</th><th>Decisão</th><th>Escolha</th><th style={{ textAlign: 'right' }}>Resultado</th></tr></thead><tbody>
                {list.map(d => (
                  <tr key={d.id}>
                    <td className="mono faint">{time(d.at)}</td>
                    <td>{d.issue !== null ? <span className="mono">#{d.issue}</span> : '—'}<div className="faint" style={{ fontSize: 12 }}>{title(d.issue)}</div></td>
                    <td>{d.title}{d.reason && <div className="reason">Seu motivo: “{d.reason}”</div>}</td>
                    <td><span className="chip">{d.choice}</span></td>
                    <td style={{ textAlign: 'right' }}><Pill tone={OUTCOME[d.outcome][1]}>{OUTCOME[d.outcome][0]}</Pill></td>
                  </tr>
                ))}
              </tbody></table>
            )}
          </Well>
        </Panel>
      </div>
    </Shell>
  );
}

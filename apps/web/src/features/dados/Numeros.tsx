import { useState, type ReactNode } from 'react';
import type { State } from '@cleandeski/shared';
import { useOverview } from '../../api/hooks';
import { Button, Empty, ErrorNote, Panel, Well } from '../../ui/kit';
import { dayMonth, plural } from '../../lib/format';
import { duration, integer, numbers, redosText, summary } from '../../lib/numeros';
import { money } from '../../lib/usage';

const Numero = ({ value, label, note }: { value: ReactNode; label: string; note?: ReactNode }) => (
  <div className="numero"><dt>{label}</dt><dd>{value}</dd>{note && <dd className="faint">{note}</dd>}</div>
);

/** O que já saiu, em números que dá para mostrar. */
export function Numeros({ s }: { s: State }) {
  const { data: o } = useOverview();
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<unknown>();
  const n = numbers(s);
  if (!n.count) return <Panel title="Em números" icon="sparkle"><Well><Empty>Os números começam quando você abrir o próximo PR.</Empty></Well></Panel>;
  const copy = async () => {
    try { await navigator.clipboard.writeText(summary(s)); setCopied(true); setError(undefined); }
    catch { setError(new Error('O navegador não deixou copiar. Tente de novo.')); }
  };
  const mock = o?.agents !== 'claude';
  return (
    <Panel title="Em números" icon="sparkle" actions={mock ? 'modo de exemplo: não é real' : <Button className="sm" onClick={copy}><span role="status">{copied ? 'Copiado' : 'Copiar resumo'}</span></Button>}>
      <ErrorNote error={error} />
      <dl className="numeros">
        <Numero value={integer(n.count)} label={n.count === 1 ? 'Tarefa virou PR' : 'Tarefas viraram PR'} note={`desde ${dayMonth(new Date(s.deliveries[0]!.at))}`} />
        <Numero value={n.agentsMs === undefined ? '—' : duration(n.agentsMs)} label="Trabalho dos agentes" note="por tarefa, na mediana" />
        <Numero value={n.waitingMs === undefined ? '—' : duration(n.waitingMs)} label="Esperando você" note="por tarefa, na mediana" />
        <Numero value={n.costEach === undefined ? '—' : money(n.costEach)} label="Custo por tarefa" note="em média, pelo preço da API" />
        <Numero value={n.counted ? `${n.firstTry} de ${n.counted}` : '—'} label="De primeira" note="sem pedir ajuste" />
        <Numero value={n.code ? `+${integer(n.code.additions)}` : '—'} label="Linhas novas" note={n.code && `${integer(n.code.deletions)} removidas, em ${plural(n.code.files, 'arquivo', 'arquivos')}`} />
        <Numero value={integer(n.decisions)} label="Decisões suas" note={n.answers > 0 && `em ${n.own} de ${n.answers} respostas, diferente do agente`} />
      </dl>
    </Panel>
  );
}

/** Uma linha por PR, do mais novo para o mais antigo. */
export function Entregas({ s }: { s: State }) {
  if (!s.deliveries.length) return null;
  return (
    <Panel title="Entregas" icon="pr">
      <Well className="rola">
        <table className="t"><thead><tr><th>Quando</th><th>Tarefa</th><th>Agentes</th><th>Esperando você</th><th>Custo</th><th>Código</th><th>Ajustes</th></tr></thead><tbody>
          {[...s.deliveries].reverse().map(d => (
            <tr key={d.prUrl}>
              <td className="mono faint">{dayMonth(new Date(d.at))}</td>
              <td><a href={d.prUrl} target="_blank" rel="noreferrer">{d.title}</a></td>
              <td>{d.time ? duration(d.time.agentsMs) : '—'}</td>
              <td>{d.time ? duration(d.time.waitingMs) : '—'}</td>
              <td className="mono">{d.costUsd ? money(d.costUsd) : '—'}</td>
              <td className="mono">{d.code ? `+${integer(d.code.additions)} −${integer(d.code.deletions)}` : '—'}</td>
              <td>{redosText(d)}</td>
            </tr>
          ))}
        </tbody></table>
      </Well>
    </Panel>
  );
}

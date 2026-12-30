import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAppState, useOverview } from '../../api/hooks';
import { dayMonth, mondayOf } from '../../lib/format';
import { byIssue, costOf, money, usageSince } from '../../lib/usage';
import { Popover } from '../../ui/Popover';
import { SecLabel, Well } from '../../ui/kit';

/** No topo de toda tela: o consumo somado de todas as tarefas, hoje e na semana, e quanto foi de cada uma. */
export function UsageMenu() {
  const { data: s } = useAppState();
  const { data: o } = useOverview();
  const nav = useNavigate();
  const [period, setPeriod] = useState<'day' | 'week'>('day');
  if (!s) return null;
  const today = usageSince(s.usage, 'day');
  const week = usageSince(s.usage, 'week');
  const tasks = byIssue(period === 'day' ? today : week);
  const first = s.usage[0];
  const title = (n: number) => s.issues.find(i => i.number === n)?.title ?? 'tarefa fechada';

  return (
    <Popover label="Consumo de todas as tarefas" className="btn usage-btn" tour="consumo" trigger={<><span className="faint">Hoje, no total</span><span className="mono">{first ? money(costOf(today)) : '—'}</span></>}>
      {close => <div className="usage">
        <SecLabel>Todas as tarefas</SecLabel>
        <div className="usage-periods">
          <button type="button" aria-pressed={period === 'day'} onClick={() => setPeriod('day')}><span>Hoje</span><b>{money(costOf(today))}</b></button>
          <button type="button" aria-pressed={period === 'week'} onClick={() => setPeriod('week')}><span>Semana, desde {dayMonth(mondayOf(new Date()))}</span><b>{money(costOf(week))}</b></button>
        </div>
        <SecLabel>{period === 'day' ? 'Hoje, por tarefa' : 'Na semana, por tarefa'}</SecLabel>
        <Well className="usage-list">
          {!tasks.length && <div className="empty">{first ? (period === 'day' ? 'Nada gasto hoje ainda.' : 'Nada gasto nesta semana ainda.') : 'A contagem começa quando um agente terminar o próximo trabalho.'}</div>}
          {tasks.map(t => t.issue === null
            ? <div className="usage-row" key="backlog"><span>Ordem de prioridade (PO)</span><span className="mono">{money(t.cost)}</span></div>
            : <button type="button" className="usage-row" key={t.issue} onClick={() => { close(); nav(`/issue/${t.issue}?aba=andamento`); }}><span>#{t.issue} · {title(t.issue)}</span><span className="mono">{money(t.cost)}</span></button>)}
        </Well>
        <p className="faint">{o?.agents === 'mock' ? 'Modo de exemplo: estes valores não são reais.' : `Estimativa pelo preço da API. Se você usa a assinatura, isto não é cobrado à parte: conta no limite do seu plano.${first ? ` Contando desde ${dayMonth(new Date(first.at))}.` : ''}`}</p>
      </div>}
    </Popover>
  );
}

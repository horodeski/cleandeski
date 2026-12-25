import { ROLE_INFO, type RoleId, type Usage } from '@cleandeski/shared';
import { plural } from '../../lib/format';
import { compact, costOf, money } from '../../lib/usage';
import { Avatar, Empty, KV, Panel, Well } from '../../ui/kit';

/** Dentro da issue: só o que esta issue gastou, do refinamento à revisão, por papel. */
export function IssueUsage({ n, usage, working }: { n: number; usage: Usage[]; working: boolean }) {
  const mine = usage.filter(u => u.issue === n);
  const roles = (Object.keys(ROLE_INFO) as RoleId[]).map(r => ({ r, items: mine.filter(u => u.role === r) })).filter(x => x.items.length);
  const sum = (k: 'inputTokens' | 'outputTokens') => compact(mine.reduce((a, u) => a + u[k], 0));
  return (
    <Panel tour="issue-consumo" title={`Consumo da #${n}`} icon="bars" actions={mine.length ? <b className="usage-total">{money(costOf(mine))}</b> : undefined}>
      <Well>
        {!mine.length && <Empty>Nada contado nesta issue ainda.</Empty>}
        {roles.map(({ r, items }) => <KV key={r} k={<span className="usage-role"><Avatar role={r} size={20} />{ROLE_INFO[r].name}</span>} v={<><span className="faint">{plural(items.length, 'vez', 'vezes')}</span><span className="mono">{money(costOf(items))}</span></>} />)}
        {mine.length > 0 && <KV k="Tokens" v={<span className="faint">{sum('inputTokens')} lidos · {sum('outputTokens')} escritos</span>} />}
      </Well>
      {working && <p className="faint" style={{ fontSize: 12.5 }}>O trabalho de agora entra na conta quando terminar.</p>}
    </Panel>
  );
}

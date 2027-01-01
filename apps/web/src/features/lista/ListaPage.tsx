import type { ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ROLE_INFO, isResolved, type State } from '@cleandeski/shared';
import { useAppState } from '../../api/hooks';
import { DoorTabs, Shell, stageCrumb } from '../../app/Shell';
import { Avatar, Button, Empty, Hero, Panel, Pill, Well } from '../../ui/kit';
import { plural } from '../../lib/format';

interface Row { issue: number; sub: string; pill: ReactNode; aba: 'plano' | 'andamento' }
interface Group { title: string; icon: string; rows: Row[] }

/** Um agente está com a issue, ou parou com erro. O erro abre em Andamento, onde dá para tentar de novo. */
function onTheWay(s: State, issue: number, aba: Row['aba']): Row {
  const run = s.runs[issue];
  const failed = run?.status === 'error';
  return {
    issue, aba: failed ? 'andamento' : aba,
    sub: run ? `${ROLE_INFO[run.role].name} · ${run.note}` : '',
    pill: failed ? <Pill tone="r">parou com erro</Pill> : <Pill tone="g">{aba === 'plano' ? 'planejando' : run?.phase === 'review' ? 'revisando' : 'construindo'}</Pill>,
  };
}

function planGroups(s: State): Group[] {
  const plans = Object.values(s.plans);
  return [
    { title: 'Esperam você', icon: 'list', rows: plans.filter(p => p.status === 'pending').map(p => {
      const open = p.questions.filter(q => !isResolved(q, p)).length;
      return { issue: p.issue, aba: 'plano', sub: `${plural(p.steps.length, 'passo', 'passos')} · ${open ? `${plural(open, 'pergunta', 'perguntas')} para você` : 'pronto para aprovar'}`, pill: <Pill tone="a">É com você</Pill> };
    }) },
    { title: 'A caminho', icon: 'clock', rows: plans.filter(p => p.status === 'planning' || p.status === 'error').map(p => onTheWay(s, p.issue, 'plano')) },
    { title: 'Já aprovados', icon: 'check', rows: plans.filter(p => p.status === 'approved' && s.runs[p.issue]?.phase !== 'done').map(p => ({ issue: p.issue, aba: 'plano', sub: s.runs[p.issue]?.phase === 'preview' ? 'O PR espera você na porta 3' : 'Está com o Dev e o QA', pill: <Pill dot={false}>aprovado</Pill> })) },
  ];
}

function buildGroups(s: State): Group[] {
  const runs = Object.values(s.runs);
  const mine = runs.filter(r => r.phase === 'build' || r.phase === 'review');
  const reviews = Object.values(s.reviews).filter(r => !r.prUrl && s.runs[r.issue]?.phase === 'preview');
  return [
    { title: 'Precisam de você', icon: 'pr', rows: [
      ...mine.filter(r => r.status === 'error').map(r => onTheWay(s, r.issue, 'andamento')),
      ...reviews.map(r => ({ issue: r.issue, aba: 'andamento' as const, sub: `O QA revisou${r.suggestions.length ? ` · ${plural(r.suggestions.length, 'sugestão', 'sugestões')}` : ''}. Falta abrir o PR.`, pill: <Pill tone="a">É com você</Pill> })),
    ] },
    { title: 'Em construção', icon: 'branch', rows: mine.filter(r => r.status !== 'error').map(r => onTheWay(s, r.issue, 'andamento')) },
    { title: 'Com PR aberto', icon: 'check', rows: runs.filter(r => r.phase === 'done').map(r => ({ issue: r.issue, aba: 'andamento', sub: 'O PR está em rascunho no GitHub', pill: <Pill tone="g" dot={false}>PR aberto</Pill> })) },
  ];
}

const DOORS = {
  2: { label: 'Planos', groups: planGroups, waiting: (n: number) => `${plural(n, 'plano espera', 'planos esperam')} você`, none: 'Nenhum plano espera você', sub: 'O Tech Lead planeja as tarefas da Mesa. O Dev só começa depois do seu ok.', empty: 'Nenhum plano ainda. Ele começa quando você aceita o refinamento, ou quando você manda uma tarefa clara direto para o Plano.', to: '/', go: 'Ver a Mesa' },
  3: { label: 'Construção', groups: buildGroups, waiting: (n: number) => `${plural(n, 'tarefa precisa', 'tarefas precisam')} de você`, none: 'O Dev e o QA trabalham sozinhos', sub: 'O Dev constrói e o QA testa no navegador. O PR só abre com o seu ok.', empty: 'Nada em construção. O Dev começa quando você aprova um plano.', to: '/planos', go: 'Ver os planos' },
};

/** Portas 2 e 3: a lista vem primeiro, e clicar numa tarefa abre o detalhe dela. */
export function ListaPage({ door }: { door: 2 | 3 }) {
  const { data: s } = useAppState();
  const nav = useNavigate();
  const d = DOORS[door];
  const groups = s ? d.groups(s) : [];
  const shown = groups.filter(g => g.rows.length);
  const waiting = groups[0]?.rows.length ?? 0;
  const title = (n: number) => s?.issues.find(i => i.number === n)?.title ?? 'tarefa fechada';

  return (
    <Shell crumbs={['Mesa', stageCrumb(door)]} tabs={<DoorTabs active={door} />} hero={
      <Hero title={!s ? 'Carregando…' : waiting ? d.waiting(waiting) : d.none} sub={d.sub} />
    }>
      <div className="col">
        {s && !shown.length && <Panel title={d.label}><Empty>{d.empty}</Empty><div className="actions"><Button primary onClick={() => nav(d.to)}>{d.go}</Button></div></Panel>}
        {shown.map(g => (
          <Panel key={g.title} title={g.title} icon={g.icon} actions={g.rows.length}>
            <Well>{g.rows.map(r => (
              <Link className="row row-link" key={r.issue} to={`/issue/${r.issue}?aba=${r.aba}`}>
                <Avatar role={s!.runs[r.issue]?.role ?? (door === 2 ? 'tl' : 'dv')} />
                <span className="grow"><span>#{r.issue} · {title(r.issue)}</span><span className="sub">{r.sub}</span></span>
                {r.pill}
              </Link>
            ))}</Well>
          </Panel>
        ))}
      </div>
    </Shell>
  );
}

import type { ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ROLE_INFO, isResolved, type State } from '@cleandeski/shared';
import { useAppState } from '../../api/hooks';
import { DoorTabs, Shell, stageCrumb } from '../../app/Shell';
import { Avatar, Button, Empty, Hero, Panel, Pill, Well } from '../../ui/kit';
import { plural } from '../../lib/format';

interface Row { issue: number; sub: string; pill: ReactNode; aba: 'plano' | 'andamento' | 'previa' }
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
    { title: 'Já aprovados', icon: 'check', rows: plans.filter(p => p.status === 'approved' && s.runs[p.issue]?.phase !== 'done').map(p => ({ issue: p.issue, aba: 'plano', sub: s.runs[p.issue]?.phase === 'preview' ? 'A prévia espera você na porta 4' : 'Está com o Dev e o QA', pill: <Pill dot={false}>aprovado</Pill> })) },
  ];
}

function buildGroups(s: State): Group[] {
  const runs = Object.values(s.runs);
  const mine = runs.filter(r => r.role === 'dv');
  return [
    { title: 'Precisam de você', icon: 'refresh', rows: mine.filter(r => r.status === 'error').map(r => onTheWay(s, r.issue, 'andamento')) },
    { title: 'Em construção', icon: 'branch', rows: mine.filter(r => r.status === 'working').map(r => onTheWay(s, r.issue, 'andamento')) },
    { title: 'Já com o QA', icon: 'check', rows: runs.filter(r => r.phase === 'review' || r.phase === 'preview').map(r => ({ issue: r.issue, aba: 'andamento', sub: r.phase === 'preview' ? 'A prévia espera você na porta 4' : 'O QA está com esta issue', pill: <Pill dot={false}>construída</Pill> })) },
  ];
}

function previewGroups(s: State): Group[] {
  const runs = Object.values(s.runs);
  const reviews = Object.values(s.reviews);
  return [
    { title: 'Esperam você', icon: 'eye', rows: reviews.filter(r => !r.prUrl && s.runs[r.issue]?.phase === 'preview').map(r => ({ issue: r.issue, aba: 'previa', sub: `${r.checklist.filter(c => c.result).length} de ${r.checklist.length} itens testados`, pill: <Pill tone="a">É com você</Pill> })) },
    { title: 'A caminho', icon: 'clock', rows: runs.filter(r => r.phase === 'build' || r.phase === 'review').map(r => onTheWay(s, r.issue, 'andamento')) },
    { title: 'Com PR aberto', icon: 'pr', rows: runs.filter(r => r.phase === 'done').map(r => ({ issue: r.issue, aba: 'previa', sub: 'O PR está em rascunho no GitHub', pill: <Pill tone="g" dot={false}>PR aberto</Pill> })) },
  ];
}

const DOORS = {
  3: { label: 'Planos', groups: planGroups, waiting: (n: number) => `${plural(n, 'plano espera', 'planos esperam')} você`, none: 'Nenhum plano espera você', sub: 'O Tech Lead planeja as issues da fila. O Dev só começa depois do seu ok.', empty: 'Nenhum plano ainda. Mande a fila na porta 2, e o Tech Lead começa.', to: '/priorizar', go: 'Ver o backlog' },
  dv: { label: 'Construção', groups: buildGroups, waiting: (n: number) => `O Dev parou em ${plural(n, 'issue', 'issues')}`, none: 'O Dev trabalha sozinho', sub: 'Clique numa issue para ver o andamento. O Dev só chama você se der erro.', empty: 'Nada em construção. O Dev começa quando você aprova um plano.', to: '/planos', go: 'Ver os planos' },
  4: { label: 'Prévias', groups: previewGroups, waiting: (n: number) => `${plural(n, 'prévia espera', 'prévias esperam')} você`, none: 'Nenhuma prévia espera você', sub: 'O que o Dev construiu e o QA revisou. Você testa antes de abrir o PR.', empty: 'Nenhuma prévia ainda. O Dev começa quando você aprova um plano.', to: '/planos', go: 'Ver os planos' },
};

/** Portas 3 e 4, e o Dev: a lista vem primeiro, e clicar numa issue abre o detalhe dela. */
export function ListaPage({ door }: { door: 3 | 'dv' | 4 }) {
  const { data: s } = useAppState();
  const nav = useNavigate();
  const d = DOORS[door];
  const groups = s ? d.groups(s) : [];
  const shown = groups.filter(g => g.rows.length);
  const waiting = groups[0]?.rows.length ?? 0;
  const title = (n: number) => s?.issues.find(i => i.number === n)?.title ?? 'issue fechada';

  return (
    <Shell crumbs={['Mesa', stageCrumb(door)]} tabs={<DoorTabs active={door} />}>
      <div className="col">
        <Hero title={!s ? 'Carregando…' : waiting ? d.waiting(waiting) : d.none} sub={d.sub} />
        {s && !shown.length && <Panel title={d.label}><Empty>{d.empty}</Empty><div className="actions"><Button primary onClick={() => nav(d.to)}>{d.go}</Button></div></Panel>}
        {shown.map(g => (
          <Panel key={g.title} title={g.title} icon={g.icon} actions={g.rows.length}>
            <Well>{g.rows.map(r => (
              <Link className="row row-link" key={r.issue} to={`/issue/${r.issue}?aba=${r.aba}`}>
                <Avatar role={s!.runs[r.issue]?.role ?? (door === 3 ? 'tl' : 'qa')} />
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

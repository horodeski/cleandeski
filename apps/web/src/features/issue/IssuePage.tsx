import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useAppState } from '../../api/hooks';
import { DoorTabs, Shell, stageCrumb } from '../../app/Shell';
import { Empty, Hero, Panel } from '../../ui/kit';
import { ConstrucaoFolha } from '../folha/ConstrucaoFolha';
import { FROM_REFINAR } from '../folha/FolhaShell';
import { PlanoFolha } from '../folha/PlanoFolha';
import { lessMotion } from '../../lib/motion';

/** Uma issue do plano ao PR: a folha do plano (porta 2) e a da construção (porta 3). */
export function IssuePage() {
  const n = Number(useParams().n);
  const [params, setParams] = useSearchParams();
  const { data: s } = useAppState();
  const issue = s?.issues.find(i => i.number === n);
  const run = s?.runs[n];
  const plan = s?.plans[n];
  const asked = params.get('aba') ?? 'andamento';
  // Enquanto o Tech Lead cuida da issue, o andamento dela é o próprio plano: os passos dele e, quando fica pronto, a spec.
  const tab = asked === 'andamento' && run?.phase === 'plan' ? 'plano' : asked;
  // Ao aprovar, a folha do plano sai da mesa, e a da construção entra no lugar.
  const [handoff, setHandoff] = useState<number | null>(null);
  const passing = handoff === n;
  useEffect(() => {
    if (!passing) return;
    const t = setTimeout(() => { setHandoff(null); setParams({ aba: 'andamento' }, { state: FROM_REFINAR }); }, lessMotion() ? 0 : 1300);
    return () => clearTimeout(t);
  }, [passing, n]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!s) return null;
  // Se o Tech Lead parou com erro, a folha da construção mostra o motivo e deixa tentar de novo.
  // Com o plano aprovado e o Dev em ação, o plano é uma das folhas da pilha da construção.
  const building = plan?.status === 'approved' && run && run.phase !== 'plan' && run.phase !== 'refine';
  if (issue && plan && (passing || (!building && (tab === 'plano' && plan.status !== 'error' && !(run?.phase === 'plan' && run.status === 'error')))))
    return <PlanoFolha issue={issue} plan={plan} s={s} passing={passing} onApproved={() => setHandoff(n)} />;
  if (issue && run) return <ConstrucaoFolha key={n} issue={issue} run={run} s={s} start={tab === 'plano' && building ? 'plano' : undefined} />;

  const stage = tab === 'plano' ? 2 : 3;
  return (
    <Shell crumbs={['Mesa', stageCrumb(stage)]} tabs={<DoorTabs active={stage} />} hero={<Hero title={`#${n} ${issue?.title ?? ''}`} />}>
      <div className="col">
        <Panel title={issue ? 'Ainda não começou' : `#${n}`}><Empty>{issue ? <>Nenhum agente trabalhou nesta tarefa ainda. Leve para o Refinar pelo <Link to={`/?tarefa=${n}`}>backlog</Link>.</> : 'Tarefa não encontrada.'}</Empty></Panel>
      </div>
    </Shell>
  );
}

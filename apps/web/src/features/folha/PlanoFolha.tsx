import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { blockers, isResolved, type Issue, type Plan, type PlanEdits, type State } from '@cleandeski/shared';
import { api } from '../../api/client';
import { useAction } from '../../api/hooks';
import { Icon } from '../../ui/icons';
import { Button, ErrorNote } from '../../ui/kit';
import { plural } from '../../lib/format';
import { Espera } from '../portas/Espera';
import { Escrevendo, FROM_REFINAR, FolhaShell, Papel, faltam } from './FolhaShell';
import { PlanoPapel, PlanoRodape, asWritten } from './PlanoPapel';
import { folhaDoPO } from './RefinarPapel';

/** O que a pessoa já reescreveu e ainda não mandou. Voltar à Mesa não apaga. A chave tem a data: um plano novo começa limpo. */
const drafts = new Map<string, PlanEdits>();
const draftKey = (p: Plan) => `${p.issue}:${p.updatedAt}`;

/** Só o que mudou, sem as linhas que ficaram vazias. */
function clean(e: PlanEdits, now: PlanEdits): PlanEdits {
  const lines = (a?: string[]) => (a ?? []).map(x => x.trim()).filter(Boolean);
  const out: PlanEdits = {};
  if (e.title?.trim()) out.title = e.title.trim();
  if (e.summary?.trim()) out.summary = e.summary.trim();
  if (lines(e.criteria).length) out.criteria = lines(e.criteria);
  if (e.outOfScope) out.outOfScope = lines(e.outOfScope);
  const steps = e.steps?.filter(st => st.title.trim()).map(st => ({ ...st, title: st.title.trim(), detail: st.detail.trim(), ...(st.files && { files: lines(st.files) }) }));
  if (steps?.length) out.steps = steps;
  return Object.fromEntries(Object.entries(out).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(now[k as keyof PlanEdits] ?? [])));
}

/** A folha do Tech Lead. A do PO fica atrás, para espiar o que foi definido. */
export function PlanoFolha({ issue, plan, s, passing, onApproved }: { issue: Issue; plan: Plan; s: State; passing: boolean; onApproved: () => void }) {
  const n = issue.number;
  const nav = useNavigate();
  const answer = useAction(api.answerPlan);
  const approve = useAction(api.approvePlan);
  const changes = useAction(api.planChanges);
  const [fb, setFb] = useState<string | null>(null);
  const [, redraw] = useState(0);
  const proposal = s.proposals[n]?.status === 'accepted' ? s.proposals[n] : undefined;
  const foot = <PlanoRodape s={s} n={n} />;
  const shell = { issue: n, crumb: 'Plano · Tech Lead', title: `Plano da #${n}`, behind: folhaDoPO(issue, s) };

  if (plan.status === 'planning') {
    // Enquanto ele escreve, dá para seguir com a próxima do PO.
    const next = s.backlog.order.find(x => s.proposals[x]?.status === 'pending');
    return (
      <FolhaShell {...shell} sub="O Tech Lead está lendo o que você definiu e o código." actions={next !== undefined && <Button primary className="go" onClick={() => nav(`/refinar/${next}`)}>Refinar a #{next} <Icon name="arrow" size={15} stroke={2} /></Button>}>
        <Papel tour="issue-plano" foot={foot}><Escrevendo note={s.runs[n]?.note ?? 'O Tech Lead está lendo o código'} log={(s.runs[n]?.log ?? []).filter(l => l.role === 'tl')}><h2>{issue.title}</h2></Escrevendo></Papel>
      </FolhaShell>
    );
  }

  const open = plan.questions.filter(q => !isResolved(q, plan)).length;
  const mine = plan.status === 'pending' && !passing;
  const locked = mine && blockers(s, n).length > 0;
  const saving = approve.isPending || changes.isPending;
  const now = asWritten(issue, plan, proposal);
  const edits = mine ? drafts.get(draftKey(plan)) ?? {} : {};
  const v = { ...now, ...edits };
  const edit = (e: PlanEdits) => { if (!saving) { drafts.set(draftKey(plan), { ...edits, ...e }); redraw(x => x + 1); } };
  return (
    <FolhaShell {...shell} leaving={passing}
      sub={passing ? <span role="status"><b>Plano aprovado.</b> Passando para o Dev…</span> : mine ? <>O Tech Lead leu {plural(plan.filesRead, 'arquivo', 'arquivos')}. {faltam(open, locked ? 'Espera outra tarefa terminar.' : 'Pronto para você aprovar.')}</> : 'Aprovado. O Dev já recebeu.'}
      actions={mine ? <>
        <Button disabled={saving} onClick={() => setFb(fb ?? '')}>Pedir ajuste</Button>
        <Button primary className="go" disabled={open > 0 || saving || locked} onClick={() => approve.mutate([n, clean(edits, now)], { onSuccess: () => { drafts.delete(draftKey(plan)); onApproved(); } })}>Aprovar o plano <Icon name="arrow" size={15} stroke={2} /></Button>
      </> : passing ? undefined : <Button primary className="go" onClick={() => nav(`/issue/${n}?aba=andamento`, { state: FROM_REFINAR })}>Ver a construção <Icon name="arrow" size={15} stroke={2} /></Button>}
    >
      <ErrorNote error={answer.error ?? approve.error ?? changes.error} />
      <PlanoPapel tour="issue-plano" issue={issue} plan={plan} proposal={proposal} foot={foot} v={v} locked={!mine || approve.isPending}
        adr={Object.values(s.docs ?? {}).find(d => d.issue === n && d.kind === 'new' && d.status === 'pending')?.path}
        onEdit={mine ? edit : undefined} onAnswer={(q, a) => answer.mutate([n, q, a])}
        form={<>{mine && <Espera n={n} state={s} />}{fb !== null && mine && <form className="stub ajuste" onSubmit={e => { e.preventDefault(); if (fb.trim().length >= 3) changes.mutate([n, fb.trim(), clean(edits, now)], { onSuccess: () => { drafts.delete(draftKey(plan)); setFb(null); } }); }}>
          <h3><label htmlFor="fb">O que mudar no plano</label></h3>
          <textarea id="fb" data-unsaved={Boolean(fb.trim())} autoFocus value={fb} onChange={e => setFb(e.target.value)} />
          <div className="actions"><span className="grow">O Tech Lead refaz a folha e guarda o que você já decidiu.</span><Button onClick={() => setFb(null)}>Cancelar</Button><Button primary type="submit" disabled={fb.trim().length < 3 || changes.isPending}>Mandar para o Tech Lead</Button></div>
        </form>}</>}
      />
    </FolhaShell>
  );
}

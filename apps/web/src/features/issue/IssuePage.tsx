import { useEffect, useState, type ReactNode } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ROLE_INFO, isResolved, type Plan, type Proposal, type Review, type RoleId, type RunState } from '@cleandeski/shared';
import { api } from '../../api/client';
import { useAction, useAppState } from '../../api/hooks';
import { DoorTabs, Shell, stageCrumb, type Stage } from '../../app/Shell';
import { Avatar, Button, Code, Empty, Rich, ErrorNote, Hero, KVs, Panel, Pill, SecLabel, Well } from '../../ui/kit';
import { IssueUsage } from '../consumo/IssueUsage';
import { Handoff, handoffMs } from './Handoff';
import { Question } from '../perguntas/Question';
import { Icon } from '../../ui/icons';
import { time } from '../../lib/format';

/** Os passos da linha do tempo e a parte da issue que cada um abre. A revisão não tem tela: o resultado dela está na prévia. */
const PHASES = [['plan', 'Plano', 'plano'], ['build', 'Construção', 'andamento'], ['review', 'Revisão', null], ['preview', 'Prévia', 'previa']] as const;

/** Uma issue do plano ao PR: porta 3 (plano), o andamento e a porta 4 (prévia). */
export function IssuePage() {
  const n = Number(useParams().n);
  const [params, setParams] = useSearchParams();
  const { data: s } = useAppState();
  const issue = s?.issues.find(i => i.number === n);
  const run = s?.runs[n];
  const plan = s?.plans[n];
  const review = s?.reviews[n];
  const asked = params.get('aba') ?? (run?.phase === 'preview' ? 'previa' : 'andamento');
  // Enquanto o Tech Lead cuida da issue, o andamento dela é o próprio plano: os passos dele e, quando fica pronto, a spec.
  const tab = asked === 'andamento' && run?.phase === 'plan' ? 'plano' : asked;
  const planning = run?.phase === 'plan' && (run.status === 'working' || run.status === 'error');
  // Ao aprovar, o plano passa do Tech Lead para o Dev, e a tela segue para o Andamento.
  const [handoff, setHandoff] = useState<number | null>(null);
  const [arrived, setArrived] = useState<number | null>(null);
  const passing = handoff === n;
  useEffect(() => {
    if (!passing) return;
    const t = setTimeout(() => { setHandoff(null); setArrived(n); setParams({ aba: 'andamento' }); }, handoffMs());
    return () => clearTimeout(t);
  }, [passing, n]); // eslint-disable-line react-hooks/exhaustive-deps

  // As etapas nunca saem do topo. O andamento é a etapa do Dev, a não ser que a issue ainda esteja no PO.
  const stage: Stage = tab === 'plano' ? 3 : tab === 'previa' ? 4 : run?.phase === 'refine' ? 1 : !run ? 3 : 'dv';

  return (
    <Shell
      crumbs={['Mesa', stageCrumb(stage)]}
      tabs={<DoorTabs active={stage} />}
    >
      <div className="col">
        <Hero
          title={`#${n} ${issue?.title ?? ''}`}
          sub={<StatusPill run={run} />}
        />
        {!issue ? <Panel title={`#${n}`}><Empty>Issue não encontrada.</Empty></Panel>
          : passing ? <Handoff />
          : tab === 'plano' && !planning ? <PlanView n={n} plan={plan} proposal={s?.proposals[n]} onApproved={() => setHandoff(n)} />
          : tab === 'previa' ? <PreviewView n={n} review={review} run={run} />
          : <div className={arrived === n ? 'col arrive' : 'col'}><RunView run={run} /></div>}
      </div>
      <aside className="side">
        <Panel tour="issue-linha" title="Linha do tempo" icon="clock">
          {PHASES.map(([id, label, aba], i) => {
            const idx = PHASES.findIndex(p => p[0] === run?.phase);
            const st = run?.phase === 'done' || idx > i ? 'done' : idx === i ? 'now' : 'todo';
            return <SecLabel key={id} right={st === 'done' ? <Pill tone="g">feito</Pill> : st === 'now' ? <Pill tone={run?.status === 'error' ? 'r' : 'a'}>{run?.status === 'error' ? 'erro' : run?.status === 'waiting' ? 'com você' : 'agora'}</Pill> : <Pill dot={false}>depois</Pill>}>{aba && st !== 'todo' ? <Link to={`?aba=${aba}`} aria-current={tab === aba ? 'page' : undefined} onClick={() => { setHandoff(null); setArrived(null); }}>{i + 1}. {label}</Link> : <span>{i + 1}. {label}</span>}</SecLabel>;
          })}
          <KVs rows={[['Branch', run?.branch ? <Code key="b">{run.branch}</Code> : <span className="faint">—</span>], ...(run?.worktree ? [['Pasta', <Code key="w">{run.worktree}</Code>] as [string, ReactNode]] : []), ['Issue no GitHub', issue ? <a key="u" href={issue.url} target="_blank" rel="noreferrer">abrir ↗</a> : '—']]} />
        </Panel>
        <IssueUsage n={n} usage={s?.usage ?? []} working={run?.status === 'working'} />
      </aside>
    </Shell>
  );
}

function StatusPill({ run }: { run?: RunState }) {
  if (!run) return null;
  if (run.phase === 'done') return <Pill tone="g">PR aberto</Pill>;
  const tone = run.status === 'error' ? 'r' : run.status === 'waiting' ? 'a' : run.status === 'working' ? 'g' : 'n';
  return <Pill tone={tone}>{run.status === 'waiting' ? 'É com você' : run.status === 'error' ? 'Parou com erro' : run.status === 'working' ? `${ROLE_INFO[run.role].name} trabalhando` : 'Parado'}</Pill>;
}

/** A primeira frase diz o que muda. O resto só aparece se a pessoa quiser. */
function splitLead(text: string): [string, string] {
  const cut = text.search(/[.!?]\s+(?=\S)/);
  return cut < 0 ? [text, ''] : [text.slice(0, cut + 1), text.slice(cut + 1).trim()];
}

/** A spec: o que muda, o que a pessoa decide e como vai ser feito. O detalhe técnico, que é para o Dev, fica recolhido. */
function PlanView({ n, plan, proposal, onApproved }: { n: number; plan?: Plan; proposal?: Proposal; onApproved: () => void }) {
  const answer = useAction(api.answerPlan);
  const approve = useAction(api.approvePlan);
  const changes = useAction(api.planChanges);
  const [fb, setFb] = useState('');
  const [asking, setAsking] = useState(false);
  if (!plan) return <Panel title="Plano" icon="list"><Empty>Sem plano ainda. Mande a issue para a fila na <Link to="/priorizar">porta 2</Link>.</Empty></Panel>;
  if (plan.status === 'planning' || plan.status === 'error') return <Panel title="Plano" icon="list"><Empty>O plano ainda não está pronto.</Empty></Panel>;
  const open = plan.questions.filter(q => !isResolved(q, plan));
  const [lead, rest] = splitLead(plan.summary);
  const criteria = proposal?.status === 'accepted' ? proposal.criteria : [];
  const later = [...(proposal?.followUps ?? []), ...(plan.followUps ?? [])];
  return (
    <Panel tour="issue-plano" title={`Spec da #${n}`} icon="list" actions={<span style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}><Avatar role="tl" size={18} /> Tech Lead · leu {plan.filesRead} arquivos</span>}>
      <ErrorNote error={answer.error ?? approve.error ?? changes.error} />
      <div className="spec-lead">
        <p><Rich>{lead}</Rich></p>
        {rest && <details><summary>Ler mais</summary><p><Rich>{rest}</Rich></p></details>}
      </div>
      {plan.questions.length > 0 && <>
        <SecLabel right={<span>{plan.questions.length - open.length} / {plan.questions.length}</span>}>Só você responde</SecLabel>
        <Well>{plan.questions.map(q => (
          <Question key={`${plan.issue}-${q.id}`} door={3} source={plan} q={q} locked={plan.status !== 'pending' || approve.isPending} onAnswer={o => answer.mutate([n, q.id, o])} />
        ))}</Well>
      </>}
      <SecLabel right={<span>{plan.steps.length} {plan.steps.length === 1 ? 'passo' : 'passos'}</span>}>Como vai ser feito</SecLabel>
      <Well>{plan.steps.map((st, i) => (
        <details className="spec-step" key={i}>
          <summary><span className="mono faint">{i + 1}</span><span className="grow"><Rich>{st.title.replace(/^\d+\s*[.)·]\s*/, '')}</Rich></span><Icon name="fwd" size={13} /></summary>
          <p><Rich>{st.detail}</Rich></p>
        </details>
      ))}</Well>
      {criteria.length > 0 && <Well>
        <details className="spec-step">
          <summary><span className="grow">Pronto quando</span><span className="faint">{criteria.length} {criteria.length === 1 ? 'critério' : 'critérios'}, da porta 1</span><Icon name="fwd" size={13} /></summary>
          <ul>{criteria.map(c => <li key={c}><Rich>{c}</Rich></li>)}</ul>
        </details>
      </Well>}
      {later.length > 0 && <p className="faint" style={{ fontSize: 12.5 }}>Fica para depois: {later.map((f, i) => <span key={f.number}>{i > 0 && ', '}<a href={f.url} target="_blank" rel="noreferrer">#{f.number} {f.title}</a></span>)}</p>}
      {plan.status === 'approved' ? <Pill tone="g">Aprovado · o Dev já recebeu</Pill> : asking ? (
        <Well className="pad">
          <label className="seclab" htmlFor="fb">O que mudar no plano</label>
          <textarea id="fb" value={fb} onChange={e => setFb(e.target.value)} style={{ marginTop: 6 }} />
          <div className="actions" style={{ marginTop: 8 }}><span className="grow" /><Button onClick={() => setAsking(false)}>Cancelar</Button><Button primary disabled={fb.trim().length < 3} onClick={() => changes.mutate([n, fb], { onSuccess: () => setAsking(false) })}>Mandar para o Tech Lead</Button></div>
        </Well>
      ) : (
        <div className="actions">
          <span className="grow">{open.length ? `Falta ${open.length === 1 ? '1 pergunta' : `${open.length} perguntas`}. O Dev só começa depois do seu ok.` : 'O Dev começa assim que você aprovar.'}</span>
          <Button onClick={() => setAsking(true)}>Pedir ajuste</Button>
          <Button primary icon="check" disabled={open.length > 0 || approve.isPending} onClick={() => approve.mutate([n], { onSuccess: onApproved })}>Aprovar o plano</Button>
        </div>
      )}
    </Panel>
  );
}

function RunView({ run }: { run?: RunState }) {
  const retry = useAction(api.retry);
  if (!run) return <Panel title="Andamento" icon="clock"><Empty>Nenhum agente trabalhou nesta issue ainda.</Empty></Panel>;
  return (
    <Panel tour="issue-andamento" title="Andamento" icon="clock" actions={`${run.log.length} passos`}>
      {run.status === 'error' && <div role="alert" className="alert">{run.note}</div>}
      <ErrorNote error={retry.error} />
      {run.status === 'error' && <div className="actions"><Button primary icon="refresh" disabled={retry.isPending} onClick={() => retry.mutate([run.issue])}>Tentar de novo</Button></div>}
      {run.status === 'working' && <span className="saving" role="status"><i className="spin" />{run.note}</span>}
      <Well className="log">
        {!run.log.length && <Empty>{run.status === 'error' ? 'Parou antes do primeiro passo.' : 'Os passos aparecem aqui.'}</Empty>}
        {[...run.log].reverse().map((l, i) => <div key={i}><span className="mono faint">{time(l.at)}</span><Avatar role={l.role as RoleId} size={20} /><span>{l.text}</span></div>)}
      </Well>
    </Panel>
  );
}

function PreviewView({ n, review, run }: { n: number; review?: Review; run?: RunState }) {
  const sugg = useAction(api.reviewSuggestion);
  const check = useAction(api.check);
  const adjust = useAction(api.adjust);
  const pr = useAction(api.openPR);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [failing, setFailing] = useState<string | null>(null);
  if (!review) return <Panel title="Prévia" icon="eye"><Empty>{run?.phase === 'build' || run?.phase === 'review' ? 'O Dev e o QA ainda estão trabalhando.' : 'Sem revisão ainda.'}</Empty></Panel>;
  const passed = review.checklist.filter(c => c.result === 'pass').length;
  const failed = review.checklist.filter(c => c.result === 'fail').length;
  const toFix = failed + review.suggestions.filter(x => x.decision === 'accepted').length;
  return (
    <>
      <ErrorNote error={sugg.error ?? check.error ?? adjust.error ?? pr.error} />
      <Panel tour="issue-qa" title="O que o QA achou" icon="sparkle" actions={<span style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}><Avatar role="qa" size={18} /> QA</span>}>
        <Well className="pad"><p>{review.summary}</p></Well>
        {review.suggestions.length > 0 && <Well>{review.suggestions.map((x, i) => (
          <div className="row" key={i} style={{ padding: '10px 12px' }}>
            <Pill tone={x.severity === 'alta' ? 'r' : x.severity === 'media' ? 'a' : 'n'} dot={false}>{x.severity}</Pill>
            <span className="grow">{x.text}</span>
            {x.decision ? <Pill tone={x.decision === 'accepted' ? 'g' : 'n'} dot={false}>{x.decision === 'accepted' ? 'aceita' : 'recusada'}</Pill>
              : <><Button className="sm" onClick={() => sugg.mutate([n, i, 'accepted'])}>Aceitar</Button><Button className="sm" onClick={() => sugg.mutate([n, i, 'rejected'])}>Recusar</Button></>}
          </div>
        ))}</Well>}
      </Panel>
      <Panel tour="issue-checklist" title="Checklist para você" icon="check" actions={`${passed} passaram · ${failed} não · ${review.checklist.length - passed - failed} faltam`}>
        <p className="faint" style={{ fontSize: 13 }}>Rode o app {run?.worktree ? <>na pasta <Code>{run.worktree}</Code></> : <>na branch <Code>{run?.branch}</Code></>} e teste cada item.</p>
        <Well>
          <table className="t"><thead><tr><th>#</th><th>O que testar</th><th style={{ textAlign: 'right' }}>Resultado</th></tr></thead><tbody>
            {review.checklist.map((c, i) => (
              <tr key={c.id}>
                <td className="mono faint">{String(i + 1).padStart(2, '0')}</td>
                <td>{c.text}{c.note && <div className="reason">Seu comentário: “{c.note}”</div>}
                  {failing === c.id && <div style={{ marginTop: 8, display: 'flex', gap: 8 }}><input type="text" aria-label="O que aconteceu" placeholder="O que aconteceu?" value={notes[c.id] ?? ''} onChange={e => setNotes({ ...notes, [c.id]: e.target.value })} style={{ flex: 1 }} /><Button className="sm" onClick={() => { check.mutate([n, c.id, 'fail', notes[c.id]]); setFailing(null); }}>Salvar</Button></div>}
                </td>
                <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                  {c.result ? <Pill tone={c.result === 'pass' ? 'g' : 'r'}>{c.result === 'pass' ? 'passou' : 'não passou'}</Pill>
                    : <span style={{ display: 'inline-flex', gap: 6 }}><Button className="sm" onClick={() => check.mutate([n, c.id, 'pass', undefined])}>Passou</Button><Button className="sm" onClick={() => setFailing(c.id)}>Não passou</Button></span>}
                </td>
              </tr>
            ))}
          </tbody></table>
        </Well>
        {review.prUrl ? <div className="actions"><Pill tone="g">PR em rascunho aberto</Pill><a href={review.prUrl} target="_blank" rel="noreferrer">{review.prUrl}</a></div> : (
          <div className="actions">
            <span className="grow">Nada é mesclado sem você. O PR abre em rascunho.</span>
            <Button disabled={!toFix || adjust.isPending} onClick={() => adjust.mutate([n])}>Mandar {toFix || ''} ajuste{toFix === 1 ? '' : 's'} para o Dev</Button>
            <Button primary icon="pr" disabled={passed !== review.checklist.length || pr.isPending} onClick={() => pr.mutate([n])}>Abrir PR em rascunho</Button>
          </div>
        )}
      </Panel>
    </>
  );
}

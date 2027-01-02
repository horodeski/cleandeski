import type { ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { ROLE_INFO, type Issue, type RoleId, type RunState, type State } from '@cleandeski/shared';
import { api } from '../../api/client';
import { useAction } from '../../api/hooks';
import { Icon } from '../../ui/icons';
import { Avatar, Button, Code, ErrorNote } from '../../ui/kit';
import { plural, time } from '../../lib/format';
import { compact, costOf, money } from '../../lib/usage';
import type { DeVolta } from '../portas/PortasPage';
import { Celula, FRENTE, FolhaShell, Papel, Parte, type Atras } from './FolhaShell';
import { PlanoPapel, PlanoRodape } from './PlanoPapel';
import { folhaDoPO } from './RefinarPapel';
import { TestePapel, falhas } from './TestePapel';

const PHASES = [['refine', 'Refinar'], ['plan', 'Plano'], ['build', 'Construção'], ['review', 'Teste'], ['preview', 'PR']] as const;
const SHORT: Record<RoleId, string> = { po: 'PO', tl: 'TL', dv: 'Dev', qa: 'QA' };
const crumbOf = (run: RunState) => ({ refine: 'Refinar · PO', plan: 'Plano · Tech Lead', review: 'Teste · QA', build: 'Construção · Dev', preview: 'Teste · QA', done: 'Teste · QA' })[run.phase];

/** Onde a issue está. Cada etapa que já tem folha abre com um clique, e a folha aberta fica sublinhada. */
function Etapas({ run, sheets, open, go }: { run: RunState; sheets: string[]; open: string; go: (id: string) => void }) {
  const at = run.phase === 'done' ? PHASES.length : PHASES.findIndex(([id]) => id === run.phase);
  const now = run.status === 'error' ? 'parou com erro' : run.status === 'waiting' ? 'com você' : run.status === 'working' ? 'agora' : '';
  return (
    <span className="etapas" data-tour="issue-linha">
      {PHASES.map(([id, label], i) => {
        const sheet = i === at ? FRENTE : id === 'refine' ? 'po' : id === 'plan' ? 'plano' : FRENTE;
        const has = sheet === FRENTE || sheets.includes(sheet);
        // Uma issue que já estava clara não passa pelo Refinar.
        if (id === 'refine' && !has) return null;
        if (i > at) return <span key={id} className="todo">{label}</span>;
        const current = i === at;
        const cls = `${current ? (run.status === 'error' ? 'now err' : 'now') : ''} ${sheet === open && sheet !== FRENTE ? 'aberta' : ''}`;
        const text = current ? <><i />{label} {now}</> : <><Icon name="check" size={12} stroke={2} />{id === 'preview' ? 'PR aberto' : label}</>;
        return has && sheet !== open
          ? <button type="button" key={id} className={cls} aria-current={current ? 'step' : undefined} onClick={() => go(sheet)}>{text}</button>
          : <span key={id} className={cls} aria-current={current ? 'step' : undefined}>{text}</span>;
      })}
    </span>
  );
}

/** A folha da Construção, enquanto o Dev e o QA trabalham. Com a revisão pronta, ela é a folha do Teste (`TestePapel`), onde a pessoa decide. */
export function ConstrucaoFolha({ issue, run, s, start }: { issue: Issue; run: RunState; s: State; start?: string }) {
  const n = issue.number;
  const retry = useAction(api.retry);
  const suggest = useAction(api.reviewSuggestion);
  const adjust = useAction(api.adjust);
  const pr = useAction(api.openPR);
  const nav = useNavigate();

  // Enquanto o Dev ajusta, a revisão antiga não vale mais.
  const review = run.phase === 'preview' || run.phase === 'done' ? s.reviews[n] : undefined;
  const mine = Boolean(review) && run.phase === 'preview' && !review?.prUrl;
  const plan = s.plans[n]?.status === 'approved' ? s.plans[n] : undefined;
  const po = folhaDoPO(issue, s);
  const behind: Atras[] = [...po, ...(plan ? [{ id: 'plano', label: 'Ver o plano', node: <PlanoPapel issue={issue} plan={plan} proposal={po.length ? s.proposals[n] : undefined} foot={<PlanoRodape s={s} n={n} />} /> }] : [])];
  const spent = s.usage.filter(u => u.issue === n);
  /** A tarefa volta para a coluna da Construção, e a Mesa diz o que foi junto. */
  const send = (text?: string) => adjust.mutateAsync([n, text]).then(() => {
    const failed = review ? falhas(review) : [];
    const went = failed.some(c => c.shot) ? 'com a falha e a captura' : failed.length ? 'com a falha' : 'com o seu ajuste';
    nav('/', { state: { recado: `A #${n} voltou para a Construção, ${went}.`, landed: n } satisfies DeVolta });
  }, () => {});
  const actions = !review && run.status === 'error' ? <Button className="soft" icon="refresh" disabled={retry.isPending} onClick={() => retry.mutate([n])}>Tentar de novo</Button> : undefined;

  const where: Array<[string, ReactNode]> = [
    ...(run.worktree ? [['Pasta', <Code key="w">{run.worktree}</Code>] as [string, ReactNode]] : []),
    ...(run.branch ? [['Branch', <Code key="b">{run.branch}</Code>] as [string, ReactNode]] : []),
    ['Tarefa no GitHub', <a key="u" href={issue.url} target="_blank" rel="noreferrer">abrir ↗</a>],
  ];

  const onde = <Parte title={mine ? 'Para testar antes' : 'Onde está'}>{where.map(([k, v]) => <div className="onde" key={k}><span>{k}</span><span>{v}</span></div>)}</Parte>;
  const andamento = (
    <section className="parte" data-tour="issue-andamento">
      <h3>Andamento{run.log.length > 0 && <span>{plural(run.log.length, 'passo', 'passos')}</span>}</h3>
      {!run.log.length && <p className="faint">{run.status === 'error' ? 'Parou antes do primeiro passo.' : 'Os passos aparecem aqui.'}</p>}
      <div className="passos">{[...run.log].reverse().map((l, i) => <div key={i}><span className="mono faint">{time(l.at)}</span><Avatar role={l.role} size={20} /><span>{l.text}</span></div>)}</div>
    </section>
  );
  const foot = <>
    <Celula k="Feito pelo"><span className="ink-dv">Dev</span></Celula>
    {review && <Celula k="Revisado pelo"><span className="ink-qa">QA</span></Celula>}
    <Custo spent={spent} working={run.status === 'working'} />
  </>;

  return (
    <FolhaShell issue={n} crumb={crumbOf(run)} title={review ? 'Teste' : `#${n} ${issue.title}`} larga={Boolean(review)}
      sub={(open, go) => <Etapas run={run} sheets={behind.map(x => x.id)} open={open} go={go} />} actions={actions}
      behind={behind} back={run.phase === 'build' ? 'Voltar à construção' : 'Voltar ao teste'} start={start}
    >
      <ErrorNote error={suggest.error ?? adjust.error ?? pr.error ?? retry.error} />
      {review ? (
        <TestePapel issue={issue} review={review} mine={mine} busy={adjust.isPending || pr.isPending || suggest.isPending} opening={pr.isPending} foot={foot}
          onDecide={(i, d) => suggest.mutate([n, i, d])} onSend={text => { void send(text); }} onPR={() => pr.mutate([n])}>{onde}{andamento}</TestePapel>
      ) : (
        <Papel foot={foot}>
          {run.status === 'error' && <Parte><div role="alert" className="alert">{run.note}</div></Parte>}
          {run.status === 'working' && <Parte><span className="saving" role="status"><i className="spin" />{run.note || `${ROLE_INFO[run.role].name} trabalhando`}</span></Parte>}
          {onde}{andamento}
        </Papel>
      )}
    </FolhaShell>
  );
}

/** Só o que esta issue gastou, do refinamento à revisão, e quanto foi de cada papel. */
function Custo({ spent, working }: { spent: State['usage']; working: boolean }) {
  const roles = (Object.keys(ROLE_INFO) as RoleId[]).map(r => ({ r, items: spent.filter(u => u.role === r) })).filter(x => x.items.length);
  const sum = (k: 'inputTokens' | 'outputTokens') => compact(spent.reduce((a, u) => a + u[k], 0));
  return (
    <span className="celula custo" data-tour="issue-consumo" title={spent.length ? `${sum('inputTokens')} tokens lidos · ${sum('outputTokens')} escritos` : undefined}>
      Custo da tarefa<b>{spent.length ? money(costOf(spent)) : '—'}</b>
      <small>{!spent.length ? 'Nada contado ainda.' : roles.map(({ r, items }) => `${SHORT[r]} ${money(costOf(items)).replace(/US\$\s?/, '')}`).join(' · ')}{working && ' O trabalho de agora entra no fim.'}</small>
    </span>
  );
}

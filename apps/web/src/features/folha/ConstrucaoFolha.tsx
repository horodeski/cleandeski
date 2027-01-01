import { useState, type ReactNode } from 'react';
import { ROLE_INFO, type Issue, type Review, type RoleId, type RunState, type State } from '@cleandeski/shared';
import { api } from '../../api/client';
import { useAction } from '../../api/hooks';
import { Icon } from '../../ui/icons';
import { Avatar, Button, Code, ErrorNote, Pill, Rich } from '../../ui/kit';
import { plural, time } from '../../lib/format';
import { compact, costOf, money } from '../../lib/usage';
import { Arquivos } from '../issue/Arquivos';
import { Canhoto, Celula, FRENTE, FolhaShell, Papel, Parte, type Atras } from './FolhaShell';
import { PlanoPapel, PlanoRodape } from './PlanoPapel';
import { folhaDoPO } from './RefinarPapel';

const PHASES = [['refine', 'Refinar'], ['plan', 'Plano'], ['build', 'Construção'], ['review', 'Teste'], ['preview', 'PR']] as const;
const SEVERITY = { baixa: ['n', 'baixa'], media: ['a', 'média'], alta: ['r', 'alta'] } as const;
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

/** A folha da Construção: o que o QA achou no canhoto, o que o Dev mudou, e o PR, que só abre com o clique da pessoa. */
export function ConstrucaoFolha({ issue, run, s, start }: { issue: Issue; run: RunState; s: State; start?: string }) {
  const n = issue.number;
  const retry = useAction(api.retry);
  const suggest = useAction(api.reviewSuggestion);
  const adjust = useAction(api.adjust);
  const pr = useAction(api.openPR);
  const [fb, setFb] = useState<string | null>(null);

  // Enquanto o Dev ajusta, a revisão antiga não vale mais.
  const review = run.phase === 'preview' || run.phase === 'done' ? s.reviews[n] : undefined;
  const mine = Boolean(review) && run.phase === 'preview' && !review?.prUrl;
  const comments = review?.comments ?? [];
  const accepted = review?.suggestions.filter(x => x.decision === 'accepted').length ?? 0;
  const items = accepted + comments.length;
  const busy = adjust.isPending || pr.isPending;
  const plan = s.plans[n]?.status === 'approved' ? s.plans[n] : undefined;
  const po = folhaDoPO(issue, s);
  const behind: Atras[] = [...po, ...(plan ? [{ id: 'plano', label: 'Ver o plano', node: <PlanoPapel issue={issue} plan={plan} proposal={po.length ? s.proposals[n] : undefined} foot={<PlanoRodape s={s} n={n} />} /> }] : [])];
  const spent = s.usage.filter(u => u.issue === n);
  const send = (text?: string) => adjust.mutate([n, text], { onSuccess: () => setFb(null) });
  const goes = [accepted > 0 && (accepted === 1 ? 'a sugestão aceita' : `as ${accepted} sugestões aceitas`), comments.length > 0 && (comments.length === 1 ? 'o seu comentário' : `os seus ${comments.length} comentários`)].filter(Boolean).join(' e ');

  const actions = mine ? <span className="tools" data-tour="issue-pr">
    <Button disabled={busy} onClick={() => setFb(fb ?? '')}>Pedir ajuste</Button>
    {items > 0 && <Button className={comments.length ? 'soft' : undefined} disabled={busy} title={`Vai para o Dev: ${goes}.`} onClick={() => send()}>Mandar {plural(items, 'ajuste', 'ajustes')}</Button>}
    <Button className={comments.length ? undefined : 'soft'} icon="pr" disabled={busy} title="Nada é mesclado sem você." onClick={() => pr.mutate([n])}>{pr.isPending ? 'Abrindo o PR…' : 'Abrir PR em rascunho'}</Button>
  </span>
    : review?.prUrl ? <a className="btn soft" href={review.prUrl} target="_blank" rel="noreferrer"><Icon name="pr" size={14} />Ver o PR no GitHub</a>
    : run.status === 'error' ? <Button className="soft" icon="refresh" disabled={retry.isPending} onClick={() => retry.mutate([n])}>Tentar de novo</Button>
    : undefined;

  const where: Array<[string, ReactNode]> = [
    ...(run.worktree ? [['Pasta', <Code key="w">{run.worktree}</Code>] as [string, ReactNode]] : []),
    ...(run.branch ? [['Branch', <Code key="b">{run.branch}</Code>] as [string, ReactNode]] : []),
    ['Tarefa no GitHub', <a key="u" href={issue.url} target="_blank" rel="noreferrer">abrir ↗</a>],
  ];

  return (
    <FolhaShell issue={n} crumb={crumbOf(run)} title={`#${n} ${issue.title}`} noBack={mine}
      sub={(open, go) => <Etapas run={run} sheets={behind.map(x => x.id)} open={open} go={go} />} actions={actions}
      behind={behind} back={run.phase === 'build' ? 'Voltar à construção' : 'Voltar ao teste'} start={start}
    >
      <ErrorNote error={suggest.error ?? adjust.error ?? pr.error ?? retry.error} />
      <Papel
        foot={<>
          <Celula k="Feito pelo"><span className="ink-dv">Dev</span></Celula>
          {review && <Celula k="Revisado pelo"><span className="ink-qa">QA</span></Celula>}
          <Custo spent={spent} working={run.status === 'working'} />
        </>}
        stub={<>
          {fb !== null && mine && <form className="stub ajuste" onSubmit={e => { e.preventDefault(); if (fb.trim().length >= 3 && !busy) send(fb.trim()); }}>
            <h3><label htmlFor="adj">O que o Dev deve mudar</label></h3>
            <textarea id="adj" data-unsaved={Boolean(fb.trim())} autoFocus value={fb} onChange={e => setFb(e.target.value)} />
            <div className="actions"><span className="grow">{goes ? `Vai junto com ${goes}.` : 'O Dev ajusta, e o QA revisa de novo.'}</span><Button onClick={() => setFb(null)}>Cancelar</Button><Button primary type="submit" disabled={fb.trim().length < 3 || busy}>Mandar para o Dev</Button></div>
          </form>}
          {review && <OQueOQaAchou review={review} open={mine} busy={busy || suggest.isPending} onDecide={(i, d) => suggest.mutate([n, i, d])} />}
        </>}
      >
        {run.status === 'error' && <Parte><div role="alert" className="alert">{run.note}</div></Parte>}
        {run.status === 'working' && <Parte><span className="saving" role="status"><i className="spin" />{run.note || `${ROLE_INFO[run.role].name} trabalhando`}</span></Parte>}
        {review?.e2e && <NoNavegador e2e={review.e2e} />}
        {review && <Arquivos n={n} comments={comments} canComment={mine} />}
        <Parte title={mine ? 'Para testar antes' : 'Onde está'}>{where.map(([k, v]) => <div className="onde" key={k}><span>{k}</span><span>{v}</span></div>)}</Parte>
        <section className="parte" data-tour="issue-andamento">
          <h3>Andamento{run.log.length > 0 && <span>{plural(run.log.length, 'passo', 'passos')}</span>}</h3>
          {!run.log.length && <p className="faint">{run.status === 'error' ? 'Parou antes do primeiro passo.' : 'Os passos aparecem aqui.'}</p>}
          <div className="passos">{[...run.log].reverse().map((l, i) => <div key={i}><span className="mono faint">{time(l.at)}</span><Avatar role={l.role} size={20} /><span>{l.text}</span></div>)}</div>
        </section>
      </Papel>
    </FolhaShell>
  );
}

/** O que o QA testou no navegador, critério por critério. A falha abre com o esperado, o que aconteceu e a captura. */
function NoNavegador({ e2e }: { e2e: NonNullable<Review['e2e']> }) {
  const [aberto, setAberto] = useState<number | null>(() => { const k = e2e.checks.findIndex(c => c.status === 'falhou'); return k < 0 ? null : k; });
  const ok = e2e.checks.filter(c => c.status === 'passou').length, no = e2e.checks.filter(c => c.status === 'falhou').length;
  if (!e2e.checks.length) return <Parte title="Testado no navegador"><p className="faint">{e2e.note ?? 'O QA não deixou nenhum teste no navegador.'}</p></Parte>;
  return (
    <section className="parte nav-teste" aria-label="Testado no navegador">
      <h3>Testado no navegador<span>{ok} {ok === 1 ? 'passou' : 'passaram'}{no > 0 && ` · ${no} ${no === 1 ? 'falhou' : 'falharam'}`}</span></h3>
      <ul className="criterios">
        {e2e.checks.map((c, i) => {
          const falhou = c.status === 'falhou', open = aberto === i;
          return (
            <li key={i} className={c.status === 'passou' ? 'ok' : falhou ? 'no' : 'sem'}>
              <button type="button" className="crit" aria-expanded={falhou ? open : undefined} onClick={() => falhou && setAberto(open ? null : i)}>
                <span className="mk" aria-hidden="true">{c.status === 'passou' ? '✓' : falhou ? '✕' : '–'}</span>
                <span className="crit-t">{c.text}<small>{c.status === 'sem teste' ? 'sem teste · ' : ''}{c.how}</small></span>
                {c.file && <code>{c.file}</code>}
              </button>
              {falhou && open && <div className="falha">
                <dl>{c.expected && <><dt>Esperado</dt><dd>{c.expected}</dd></>}{c.actual && <><dt>Aconteceu</dt><dd>{c.actual}</dd></>}</dl>
                {c.shot && <a className="captura" href={`/api/images/${c.shot}`} target="_blank" rel="noreferrer"><img src={`/api/images/${c.shot}`} alt={`Captura do QA: ${c.text}`} /></a>}
              </div>}
            </li>
          );
        })}
      </ul>
      {e2e.url && <p className="faint nav-url">O QA testou no site da tarefa, em <code>{e2e.url}</code>. Os testes vão no PR, junto com o código.</p>}
    </section>
  );
}

function OQueOQaAchou({ review, open, busy, onDecide }: { review: Review; open: boolean; busy: boolean; onDecide: (i: number, d: 'accepted' | 'rejected') => void }) {
  const list = review.suggestions;
  const left = list.filter(x => !x.decision).length;
  const status = !list.length ? 'nenhuma sugestão' : !left ? 'tudo respondido' : open ? plural(left, 'sugestão aberta', 'sugestões abertas') : `${left} sem resposta`;
  return (
    <Canhoto role="qa" title="O QA revisou" open={left} status={status} tour="issue-qa">
      <p className="achou"><Icon name="check" size={14} stroke={2} /><span><Rich>{review.summary}</Rich></span></p>
      {list.map((x, i) => {
        const [tone, label] = SEVERITY[x.severity];
        return (
          <div className="q" key={i}>
            <span className="q-n">{i + 1}</span>
            <div className="q-t"><p><Rich>{x.text}</Rich> <Pill tone={tone} dot={false}>{label}</Pill></p>{x.why && <small><Rich>{x.why}</Rich></small>}</div>
            <div className="q-a">{x.decision ? <Pill tone={x.decision === 'accepted' ? 'g' : 'n'} dot={false}>{x.decision === 'accepted' ? 'aceita' : 'recusada'}</Pill>
              : open && <div className="picks" role="group" aria-label={`Sugestão ${i + 1}`}><button type="button" disabled={busy} onClick={() => onDecide(i, 'accepted')}>Aceitar</button><button type="button" disabled={busy} onClick={() => onDecide(i, 'rejected')}>Recusar</button></div>}</div>
          </div>
        );
      })}
    </Canhoto>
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

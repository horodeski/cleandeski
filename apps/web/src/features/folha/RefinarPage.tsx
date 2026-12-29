import { useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import { isResolved, type Proposal, type ProposalEdits } from '@cleandeski/shared';
import { api } from '../../api/client';
import { useAction, useAppState } from '../../api/hooks';
import { Icon } from '../../ui/icons';
import { Button, ErrorNote } from '../../ui/kit';
import { useHotkeys } from '../../lib/useHotkeys';
import { SIZE_NAME, goesToPO } from '../../lib/format';
import { Celula, FROM_REFINAR, FolhaShell, Papel, Parte, faltam } from './FolhaShell';
import { RefinarEscrevendo } from './RefinarEscrevendo';
import { RefinarPapel } from './RefinarPapel';

const SIZES = ['P', 'M', 'G'];

/** O que a pessoa já reescreveu e ainda não mandou. Voltar à Mesa não apaga. A chave tem a data: uma proposta nova começa limpa. */
const drafts = new Map<string, ProposalEdits>();
const draftKey = (p: Proposal) => `${p.issue}:${p.updatedAt}`;

/** Só o que mudou, sem as linhas que ficaram vazias. */
function clean(e: ProposalEdits, p: Proposal): ProposalEdits {
  const lines = (a?: string[]) => a?.map(x => x.trim()).filter(Boolean);
  const out: ProposalEdits = {};
  if (e.title?.trim()) out.title = e.title.trim();
  if (e.problem?.trim()) out.problem = e.problem.trim();
  if (lines(e.criteria)?.length) out.criteria = lines(e.criteria);
  if (e.rules) out.rules = lines(e.rules);
  if (e.scenarios) out.scenarios = e.scenarios.filter(c => c.given.trim() && c.when.trim() && c.then.trim());
  return Object.fromEntries(Object.entries(out).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(p[k as keyof ProposalEdits] ?? [])));
}

/** Refinar com o PO: uma folha por issue. Ao mandar, ela desliza para trás e entra a do Tech Lead. */
export function RefinarPage() {
  const n = Number(useParams().n);
  const { data: s } = useAppState();
  const nav = useNavigate();
  const answer = useAction(api.answerProposal);
  const accept = useAction(api.acceptProposal);
  const giveBack = useAction(api.returnToBacklog);
  const setWeek = useAction(api.setWeek);
  const retry = useAction(api.retry);
  const [, redraw] = useState(0);

  const p = s?.proposals[n];
  const issue = s?.issues.find(i => i.number === n);
  const edits = p ? drafts.get(draftKey(p)) ?? {} : {};
  const open = p?.questions.filter(q => !isResolved(q, p)).length ?? 0;
  const queued = s?.backlog.week.includes(n) ?? false;
  const saving = accept.isPending || giveBack.isPending;
  const mine = p?.status === 'pending';

  const send = () => {
    if (!p || !mine || saving || open) return;
    accept.mutate([n, clean(edits, p)], { onSuccess: () => drafts.delete(draftKey(p)) });
  };
  const goBack = () => { if (mine && !saving) giveBack.mutate([n, undefined], { onSuccess: () => nav('/') }); };
  /** A proposta seguinte que espera a pessoa, dando a volta. */
  const step = (d: 1 | -1) => {
    const all = (s?.backlog.order ?? []).filter(x => s!.proposals[x]?.status === 'pending' || x === n);
    const to = all[(all.indexOf(n) + d + all.length) % all.length];
    if (to !== undefined && to !== n) nav(`/refinar/${to}`);
  };
  useHotkeys({ a: send, d: goBack, j: () => step(1), k: () => step(-1) });

  if (!s) return null;
  if (!issue) return <Navigate to="/" replace />;
  // Já saiu daqui: a folha seguinte é a do Tech Lead.
  if (s.plans[n] && p?.status !== 'pending' && p?.status !== 'refining') return <Navigate to={`/issue/${n}?aba=plano`} replace state={FROM_REFINAR} />;
  if (!p || p.status === 'accepted' || p.status === 'discarded' || p.status === 'error') {
    // Ainda não começou, ou parou com erro: a tarefa como a pessoa escreveu, e o próximo passo.
    const failed = p?.status === 'error';
    const active = s.backlog.week.filter(x => x !== n && s.runs[x]?.phase !== 'done');
    const cap = s.settings.capacity, full = active.length >= cap;
    const toPO = goesToPO(issue, s);
    const guess = s.backlog.sizes[n];
    const starting = setWeek.isPending;
    return (
      <FolhaShell key={n} issue={n} crumb="Refinar · PO" title={`Refinar a #${n}`}
        sub={failed ? 'O PO parou com erro.' : full ? <><b>A fila está cheia.</b> {active.length} de {cap} {cap === 1 ? 'vaga' : 'vagas'}. Termine uma ou abra mais vagas em Time.</> : toPO ? 'O PO ainda não leu esta tarefa.' : 'Esta tarefa já está clara e pode ir direto para o Tech Lead.'}
        actions={failed ? <Button primary icon="refresh" disabled={retry.isPending} onClick={() => retry.mutate([n])}>Tentar de novo</Button>
          : <Button primary className="go" disabled={full || starting} onClick={() => setWeek.mutate([[...active, n]])}>{starting ? 'Mandando…' : toPO ? 'Refinar com o PO' : 'Mandar para o Plano'} <Icon name="arrow" size={15} stroke={2} /></Button>}
      >
        <ErrorNote error={setWeek.error ?? retry.error} />
        {p?.status === 'accepted' ? <RefinarPapel issue={issue} p={p} hint="O que você definiu no Refinar." /> : (
          <Papel foot={<><Celula k="Tamanho">{guess ? `parece ${SIZE_NAME[guess]}` : 'ainda não medido'}</Celula><Celula k="Escrito por">você</Celula></>}>
            {failed && <div role="alert" className="alert">{s.runs[n]?.note ?? p.error ?? 'O PO parou com erro.'}</div>}
            <Parte>
              <span className="mono faint">#{n} · tarefa</span>
              <h2>{issue.title}</h2>
              <p className="lead" style={{ whiteSpace: 'pre-wrap' }}>{issue.body || 'Sem descrição.'}</p>
            </Parte>
            {toPO && !failed && <Parte title="O que o PO vai trazer"><p className="faint">As regras, os critérios de aceite, os cenários de teste e até 3 perguntas para você.</p></Parte>}
          </Papel>
        )}
      </FolhaShell>
    );
  }
  if (p.status === 'refining') return (
    <FolhaShell key={n} issue={n} crumb="Refinar · PO" title={`Refinar a #${n}`} sub="O PO está lendo a tarefa e o código.">
      <RefinarEscrevendo issue={issue} run={s.runs[n]} since={p.updatedAt} />
    </FolhaShell>
  );

  // O tamanho medido pode mudar a prioridade: é a hora de repensar, antes de gastar com o plano.
  const guess = s.backlog.sizes[n];
  const bigger = guess ? SIZES.indexOf(p.size) > SIZES.indexOf(guess) : p.size === 'G';
  return (
    <FolhaShell key={n} issue={n} crumb="Refinar · PO" title={`Refinar a #${n}`}
      sub={accept.isPending ? <span role="status">Atualizando a issue no GitHub…</span> : <>O PO leu a tarefa e o código. {faltam(open, queued ? 'Pronta para o Plano.' : 'Pronta. Como está fora da fila, fica guardada na coluna do PO.')}</>}
      actions={<span data-tour="backlog-acoes"><Button primary className="go" title="Atalho: A" disabled={saving || open > 0} onClick={send}>{accept.isPending ? 'Mandando…' : queued ? 'Mandar para o Plano' : 'Guardar refinada'} <Icon name="arrow" size={15} stroke={2} /></Button></span>}
    >
      <ErrorNote error={accept.error ?? giveBack.error ?? answer.error} />
      <RefinarPapel issue={issue} p={{ ...p, ...edits }}
        onAnswer={(qid, a) => answer.mutate([n, qid, a])}
        onEdit={e => { if (!saving) { drafts.set(draftKey(p), { ...edits, ...e }); redraw(x => x + 1); } }}
        note={bigger && <p role="note" className="ink-po">{guess ? `Ficou maior do que parecia: de ${SIZE_NAME[guess]} para ${SIZE_NAME[p.size]}.` : 'É uma issue grande.'} Se não vale a vaga agora, deixe para depois.</p>}
        hint={<><span><Icon name="edit" size={13} />Clique em qualquer texto para editar.</span><button type="button" className="chg" title="Atalho: D" disabled={saving} onClick={goBack}>Deixar para depois</button></>}
      />
    </FolhaShell>
  );
}

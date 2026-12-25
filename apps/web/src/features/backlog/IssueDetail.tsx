import { useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ROLE_INFO, isResolved, type Issue, type Proposal, type State } from '@cleandeski/shared';
import { api } from '../../api/client';
import { useAction } from '../../api/hooks';
import { Avatar, Button, Chip, ErrorNote, FileRow, Kbd, KVs, Panel, Pill, SecLabel, Well } from '../../ui/kit';
import { Question } from '../perguntas/Question';
import { Icon } from '../../ui/icons';
import { useHotkeys } from '../../lib/useHotkeys';
import { SIZE_NAME, goesToPO } from '../../lib/format';

const SIZES = ['P', 'M', 'G'];

interface Props {
  issue: Issue;
  s: State;
  /** Está acima da linha: entra quando a pessoa mandar a fila. */
  inLine: boolean;
  /** A próxima proposta que espera a pessoa. */
  next?: number;
  onNext: () => void;
}

/** O lado direito do Backlog: o que o PO propõe para a issue selecionada ou, antes disso, por que ela está nesta posição. */
export function IssueDetail({ issue, s, inLine, next, onNext }: Props) {
  // O que acabou de ser decidido fica na tela até a pessoa escolher outra issue.
  const [outcome, setOutcome] = useState<'accepted' | 'returned' | null>(null);
  const retry = useAction(api.retry);
  const n = issue.number;
  const p = s.proposals[n];
  const run = s.runs[n];

  if (outcome) return <Decided issue={issue} accepted={outcome === 'accepted'} planning={outcome === 'accepted' && s.backlog.week.includes(n)} next={next} onNext={onNext} />;
  if (p?.status === 'pending') return <ProposalView issue={issue} p={p} s={s} onDecided={setOutcome} />;

  const title = `#${n} · ${issue.title}`;
  if (p?.status === 'refining') return (
    <Panel title={title} icon="sparkle" actions={<PO />}>
      <span className="saving" role="status"><i className="spin" />{run?.status === 'working' ? run.note : 'O PO está lendo a issue e o código'}</span>
      <p className="faint">Quando terminar, a proposta aparece aqui.</p>
      <Before issue={issue} open />
    </Panel>
  );
  if (p?.status === 'error') return (
    <Panel title={title} icon="refresh" actions={<PO />}>
      <div role="alert" className="alert">{run?.note ?? p.error ?? 'O PO parou com erro.'}</div>
      <ErrorNote error={retry.error} />
      <div className="actions"><Button primary icon="refresh" disabled={retry.isPending} onClick={() => retry.mutate([n])}>Tentar de novo</Button></div>
    </Panel>
  );

  const reason = s.backlog.reasons[n];
  const refined = p?.status === 'accepted';
  return (
    <Panel title={title} icon="list">
      {s.plans[n] && run ? <Well className="pad">
        <p>{run.phase === 'done' ? 'O PR já está aberto.' : `Já está com o ${ROLE_INFO[run.role].name}.`} <Link to={`/issue/${n}?aba=${run.phase === 'plan' ? 'plano' : 'andamento'}`}>Ver o andamento</Link></p>
      </Well> : <>
        {reason && <><SecLabel>Por que está nesta posição</SecLabel><Well className="pad"><p>{reason}</p></Well></>}
        <p className="faint" style={{ fontSize: 13 }}>{inLine ? 'Está na fila. ' : 'Está fora da fila. Arraste para cima da linha amarela se quiser fazer agora. '}
          {goesToPO(issue, s) ? 'Quando você mandar a fila, o PO aprofunda esta issue, e a proposta dele aparece aqui.' : 'Já está clara: na fila, vai direto para o Tech Lead.'}</p>
      </>}
      {refined && <><SecLabel>Pronto quando</SecLabel><Criteria items={p.criteria} /></>}
      <Before issue={issue} open={!refined} />
    </Panel>
  );
}

const PO = () => <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}><Avatar role="po" size={18} /> PO</span>;

const Criteria = ({ items }: { items: string[] }) => <Well>{items.map(c => <div className="crit" key={c}><span className="ok"><Icon name="check" size={14} stroke={2.4} /></span>{c}</div>)}</Well>;

/** A issue como a pessoa escreveu. */
function Before({ issue, open, children }: { issue: Issue; open?: boolean; children?: ReactNode }) {
  return (
    <Well><details className="spec-step" open={open}>
      <summary><span className="grow">Como você escreveu</span><Icon name="fwd" size={13} /></summary>
      <p style={{ whiteSpace: 'pre-wrap' }}><strong style={{ fontWeight: 500 }}>{issue.title}</strong>{'\n'}{issue.body || 'Sem descrição.'}</p>
      {children}
    </details></Well>
  );
}

/** A proposta do PO: ler, responder e então aceitar, editar ou devolver. */
function ProposalView({ issue, p, s, onDecided }: { issue: Issue; p: Proposal; s: State; onDecided: (o: 'accepted' | 'returned') => void }) {
  const n = issue.number;
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState({ title: '', criteria: '' });
  const answer = useAction(api.answerProposal);
  const accept = useAction(api.acceptProposal);
  const giveBack = useAction(api.returnToBacklog);
  const saving = accept.isPending || giveBack.isPending;

  // O tamanho medido pode mudar a prioridade: é a hora de repensar, antes de gastar com o plano.
  const guess = s.backlog.sizes[n];
  const bigger = guess ? SIZES.indexOf(p.size) > SIZES.indexOf(guess) : p.size === 'G';
  const queued = s.backlog.week.includes(n);

  const startEdit = () => { if (saving) return; setDraft({ title: p.title, criteria: p.criteria.join('\n') }); setEditing(true); };
  const doAccept = () => {
    if (saving) return;
    const edits = editing ? { title: draft.title, criteria: draft.criteria.split('\n').map(x => x.trim()).filter(Boolean) } : {};
    accept.mutate([n, edits], { onSuccess: () => onDecided('accepted') });
  };
  const doReturn = () => { if (!saving) giveBack.mutate([n, undefined], { onSuccess: () => onDecided('returned') }); };
  useHotkeys({ a: doAccept, e: startEdit, d: doReturn }, !editing);

  return (
    <Panel tour="backlog-proposta" title={`#${n} · proposta do PO`} icon="sparkle" actions={<PO />}>
      <ErrorNote error={accept.error ?? giveBack.error ?? answer.error} />
      {editing ? (
        <Well className="pad">
          <label className="seclab" htmlFor="t">Título</label>
          <input id="t" type="text" value={draft.title} onChange={e => setDraft({ ...draft, title: e.target.value })} style={{ width: '100%', margin: '6px 0 12px' }} />
          <label className="seclab" htmlFor="c">Pronto quando · um por linha</label>
          <textarea id="c" value={draft.criteria} onChange={e => setDraft({ ...draft, criteria: e.target.value })} style={{ marginTop: 6 }} />
        </Well>
      ) : <>
        <div className="spec-lead"><p style={{ fontWeight: 500 }}>{p.title}</p><p style={{ color: 'var(--t2)', fontSize: 14, marginTop: 4 }}>{p.problem}</p></div>
        <SecLabel>Pronto quando</SecLabel>
        <Criteria items={p.criteria} />
      </>}
      {bigger && <p role="note" style={{ fontSize: 13, color: '#fbbf24' }}>{guess ? `Ficou maior do que parecia: de ${SIZE_NAME[guess]} para ${SIZE_NAME[p.size]}.` : 'É uma issue grande.'} Se não vale a vaga agora, devolva ao backlog.</p>}
      {p.questions.length > 0 && <div data-tour="backlog-perguntas" style={{ display: 'contents' }}>
        <SecLabel right={<span>{p.questions.filter(q => isResolved(q, p)).length} / {p.questions.length}</span>}>Só você responde</SecLabel>
        <Well>{p.questions.map(q => <Question key={q.id} door={1} source={p} q={q} onAnswer={a => answer.mutate([n, q.id, a])} />)}</Well>
      </div>}
      <KVs rows={[
        ['Tamanho', <Chip key="s">{SIZE_NAME[p.size]}</Chip>],
        ...(p.goal ? [['Treina a sua meta', <Pill key="g" tone="p" dot={false}>{p.goal}</Pill>] as [string, ReactNode]] : []),
      ]} />
      <Before issue={issue}><p><strong style={{ fontWeight: 500 }}>O que o PO percebeu:</strong> {p.observation}</p></Before>
      {p.files.length > 0 && <Well><details className="spec-step">
        <summary><span className="grow">Arquivos prováveis</span><span className="faint">{p.files.length}</span><Icon name="fwd" size={13} /></summary>
        {p.files.map(f => <FileRow key={f} path={f} />)}
      </details></Well>}
      <div className="detail-actions" data-tour="backlog-acoes">
        <span className="faint" role="status">{accept.isPending ? <span className="saving"><i className="spin" />Atualizando a issue no GitHub…</span> : queued ? 'Aceitar atualiza a issue no GitHub, e o Tech Lead começa o plano.' : 'Esta issue está fora da fila. Aceitar atualiza a issue no GitHub e a deixa refinada no backlog.'}</span>
        <div className="actions">
          <Button onClick={doReturn} disabled={saving}>Devolver ao backlog</Button><Kbd>D</Kbd>
          {editing ? <Button onClick={() => setEditing(false)} disabled={saving}>Cancelar edição</Button> : <><Button icon="edit" onClick={startEdit} disabled={saving}>Editar</Button><Kbd>E</Kbd></>}
          <Button primary icon="check" onClick={doAccept} disabled={saving}>{accept.isPending ? 'Aceitando…' : 'Aceitar'}</Button><Kbd>A</Kbd>
        </div>
      </div>
    </Panel>
  );
}

/** Depois da decisão: o que aconteceu, onde a issue está e o que vem a seguir. */
function Decided({ issue, accepted, planning, next, onNext }: { issue: Issue; accepted: boolean; planning: boolean; next?: number; onNext: () => void }) {
  const nav = useNavigate();
  return (
    <Panel title={accepted ? `#${issue.number} refinada` : `#${issue.number} de volta ao backlog`} icon="check">
      <div role="status" style={{ display: 'contents' }}>
        <Well className="pad">
          <strong style={{ fontWeight: 500, fontSize: 15 }}>{issue.title}</strong>
          <p style={{ color: 'var(--t2)', marginTop: 6 }}>{!accepted ? 'Ela foi para o fim do backlog e não mudou no GitHub. A vaga dela na fila está livre.'
            : `A issue foi atualizada no GitHub. ${planning ? 'O Tech Lead já começou o plano, que chega na porta 2.' : 'Ela está no backlog: quando entrar na fila, vai direto para o Tech Lead.'}`}</p>
        </Well>
      </div>
      <div className="actions">
        <span className="grow" />
        {planning && <Button icon="check" onClick={() => nav('/planos')}>Ver os planos</Button>}
        {next !== undefined && <><Button primary onClick={onNext}>Ver a próxima · #{next}</Button><Kbd>J</Kbd></>}
      </div>
    </Panel>
  );
}

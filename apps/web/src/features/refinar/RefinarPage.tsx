import { useState, type ReactNode } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import type { Proposal } from '@cleandeski/shared';
import { api } from '../../api/client';
import { useAction, useAppState } from '../../api/hooks';
import { DoorTabs, Shell } from '../../app/Shell';
import { Avatar, Button, Chip, Code, Empty, ErrorNote, Kbd, KVs, Panel, Pill, SecLabel, Well } from '../../ui/kit';
import { Icon } from '../../ui/icons';
import { useHotkeys } from '../../lib/useHotkeys';

const isShallow = (body: string) => body.trim().length < 160 && !/pronto quando|crit[eé]rios? de aceite/i.test(body);

/** Porta 1: a issue como está, ao lado da proposta do PO. Aceitar, editar ou descartar. */
export function RefinarPage() {
  const { n } = useParams();
  const nav = useNavigate();
  const { data: s } = useAppState();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState({ title: '', criteria: '' });

  const refine = useAction(api.refine);
  const answer = useAction(api.answerProposal);
  const accept = useAction(api.acceptProposal);
  const discard = useAction(api.discardProposal);

  const proposals = Object.values(s?.proposals ?? {}).filter(p => p.status === 'pending' || p.status === 'refining' || p.status === 'error');
  const waiting = (s?.issues ?? []).filter(i => isShallow(i.body) && !s?.proposals[i.number]);
  const current = proposals.find(p => String(p.issue) === n) ?? proposals.find(p => p.status === 'pending');
  const issue = s?.issues.find(i => i.number === current?.issue);
  const idx = current ? proposals.indexOf(current) : -1;
  const go = (d: number) => { const p = proposals[idx + d]; if (p) { setEditing(false); nav(`/refinar/${p.issue}`); } };
  const ready = current?.status === 'pending';
  const next = () => { const p = proposals.find(x => x.issue !== current?.issue && x.status === 'pending'); nav(p ? `/refinar/${p.issue}` : '/'); };

  const startEdit = () => { if (!current) return; setDraft({ title: current.title, criteria: current.criteria.join('\n') }); setEditing(true); };
  const doAccept = () => {
    if (!current || !ready) return;
    const edits = editing ? { title: draft.title, criteria: draft.criteria.split('\n').map(x => x.trim()).filter(Boolean) } : {};
    accept.mutate([current.issue, edits], { onSuccess: () => { setEditing(false); next(); } });
  };
  const doDiscard = () => { if (current && ready) discard.mutate([current.issue, undefined], { onSuccess: next }); };
  useHotkeys({ a: doAccept, e: startEdit, d: doDiscard, j: () => go(1), k: () => go(-1) }, !editing);

  return (
    <Shell crumbs={['Mesa', 'Porta 1 · Refinar']} tabs={<DoorTabs active={1} />}>
      <aside style={{ width: 290, flex: 'none', display: 'flex', flexDirection: 'column', gap: 12 }}>
        <Panel tour="refinar-lista" title="Para refinar" icon="list" actions={proposals.length}>
          <Well className="list">
            {!proposals.length && <Empty>Nenhuma proposta. Peça ao PO para refinar as rasas.</Empty>}
            {proposals.map(p => (
              <button key={p.issue} className={`item ${p.issue === current?.issue ? 'sel' : ''}`} onClick={() => { setEditing(false); nav(`/refinar/${p.issue}`); }}>
                <span style={{ display: 'flex', gap: 8 }}><span className="mono faint">#{p.issue}</span><span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s?.issues.find(i => i.number === p.issue)?.title}</span></span>
                <Pill tone={p.status === 'pending' ? 'a' : p.status === 'error' ? 'r' : 'g'}>{p.status === 'pending' ? 'proposta pronta' : p.status === 'error' ? 'erro' : 'refinando…'}</Pill>
              </button>
            ))}
          </Well>
          <span className="faint" style={{ fontSize: 12 }}><Kbd>J</Kbd> <Kbd>K</Kbd> navega</span>
        </Panel>
        <Panel tour="refinar-rasas" title="Rasas sem proposta" icon="sparkle" actions={waiting.length}>
          <Button icon="sparkle" disabled={!waiting.length || refine.isPending} onClick={() => refine.mutate([undefined])}>Refinar as próximas {Math.min(waiting.length, s?.settings.maxSuggestionsPerWeek ?? 3)}</Button>
          <Well>{waiting.slice(0, 6).map(i => <div className="row" key={i.number} style={{ padding: '8px 12px' }}><span className="mono faint">#{i.number}</span><span className="grow" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{i.title}</span><Button className="sm" onClick={() => refine.mutate([i.number])}>Refinar</Button></div>)}</Well>
        </Panel>
      </aside>

      <div className="col">
        <ErrorNote error={accept.error ?? discard.error ?? refine.error ?? answer.error} />
        {!current || !issue ? <Panel title="Porta 1" icon="sparkle"><Empty>Nada para refinar agora.</Empty></Panel> : (
          <Panel title={`#${current.issue} · refinar`} icon="sparkle" actions={<span style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}><Avatar role="po" size={18} /> PO</span>}>
            {current.status !== 'pending' ? <Empty>{current.status === 'error' ? 'O PO parou com erro. Veja o andamento da issue.' : 'O PO está lendo a issue e o código…'}</Empty> : (
              <>
                <div className="two">
                  <div data-tour="refinar-antes">
                    <SecLabel>Como está hoje</SecLabel>
                    <Well className="pad"><strong style={{ fontWeight: 500 }}>{issue.title}</strong><p className="faint" style={{ marginTop: 6, whiteSpace: 'pre-wrap' }}>{issue.body || 'Sem descrição.'}</p></Well>
                    <SecLabel>O que o PO percebeu</SecLabel>
                    <Well className="pad"><p style={{ color: 'var(--t2)' }}>{current.observation}</p></Well>
                  </div>
                  <div data-tour="refinar-proposta">
                    <SecLabel>Proposta do PO</SecLabel>
                    {editing ? (
                      <Well className="pad">
                        <label className="seclab" htmlFor="t">Título</label>
                        <input id="t" type="text" value={draft.title} onChange={e => setDraft({ ...draft, title: e.target.value })} style={{ width: '100%', margin: '6px 0 12px' }} />
                        <label className="seclab" htmlFor="c">Pronto quando · um por linha</label>
                        <textarea id="c" value={draft.criteria} onChange={e => setDraft({ ...draft, criteria: e.target.value })} style={{ marginTop: 6 }} />
                      </Well>
                    ) : (
                      <>
                        <Well className="pad"><strong style={{ fontWeight: 500, fontSize: 15 }}>{current.title}</strong><p style={{ color: 'var(--t2)', marginTop: 6 }}>{current.problem}</p></Well>
                        <SecLabel>Pronto quando</SecLabel>
                        <Well>{current.criteria.map(c => <div className="crit" key={c}><span className="ok"><Icon name="check" size={14} stroke={2.4} /></span>{c}</div>)}</Well>
                      </>
                    )}
                    <KVs rows={[
                      ['Arquivos prováveis', current.files.length ? current.files.map(f => <Code key={f}>{f}</Code>) : <span className="faint">—</span>],
                      ['Tamanho', <Chip key="s">{current.size}</Chip>],
                      ...(current.goal ? [['Treina a sua meta', <Pill key="g" tone="p" dot={false}>{current.goal}</Pill>] as [string, ReactNode]] : []),
                    ]} />
                    {current.questions.length > 0 && <div data-tour="refinar-perguntas" style={{ display: 'contents' }}>
                      <SecLabel right={<span>{current.questions.filter(q => current.answers[q.id]).length} / {current.questions.length}</span>}>Só você responde</SecLabel>
                      <Well>{current.questions.map(q => <QuestionRow key={q.id} p={current} q={q} onAnswer={a => answer.mutate([current.issue, q.id, a])} />)}</Well>
                    </div>}
                  </div>
                </div>
                <div className="actions" data-tour="refinar-acoes">
                  <span className="grow">Aceitar atualiza a issue no GitHub e manda para a porta 2.</span>
                  <Button onClick={doDiscard}>Descartar</Button><Kbd>D</Kbd>
                  {editing ? <Button onClick={() => setEditing(false)}>Cancelar edição</Button> : <><Button icon="edit" onClick={startEdit}>Editar</Button><Kbd>E</Kbd></>}
                  <Button primary icon="check" onClick={doAccept} disabled={accept.isPending}>Aceitar</Button><Kbd>A</Kbd>
                </div>
              </>
            )}
          </Panel>
        )}
      </div>
    </Shell>
  );
}

function QuestionRow({ p, q, onAnswer }: { p: Proposal; q: Proposal['questions'][number]; onAnswer: (a: string) => void }) {
  return (
    <div className="q">
      <span>{q.text}</span>
      {q.options.map((o, i) => (
        <Button key={o} className={`sm ${p.answers[q.id] === o ? 'on' : ''}`} aria-pressed={p.answers[q.id] === o} onClick={() => onAnswer(o)}>
          {o}{q.recommended === i ? ' · recomendada' : ''}
        </Button>
      ))}
    </div>
  );
}

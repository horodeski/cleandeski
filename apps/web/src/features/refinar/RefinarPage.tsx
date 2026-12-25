import { useState, type ReactNode } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { isResolved } from '@cleandeski/shared';
import { api } from '../../api/client';
import { useAction, useAppState } from '../../api/hooks';
import { DoorTabs, Shell } from '../../app/Shell';
import { Avatar, Button, Chip, Empty, ErrorNote, FileRow, Kbd, KVs, Panel, Pill, SecLabel, Well } from '../../ui/kit';
import { Question } from '../perguntas/Question';
import { Icon } from '../../ui/icons';
import { useHotkeys } from '../../lib/useHotkeys';
import { needsRefining } from '../../lib/format';

/** Porta 1: a issue como está, ao lado da proposta do PO. Aceitar, editar ou descartar. */
export function RefinarPage() {
  const { n } = useParams();
  const nav = useNavigate();
  const { data: s } = useAppState();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState({ title: '', criteria: '' });

  /** O que acabou de ser decidido. Fica na tela até a pessoa seguir (a rota muda). */
  const [decided, setDecided] = useState<{ issue: number; accepted: boolean; at?: string } | null>(null);

  const refine = useAction(api.refine);
  const answer = useAction(api.answerProposal);
  const accept = useAction(api.acceptProposal);
  const discard = useAction(api.discardProposal);

  const proposals = Object.values(s?.proposals ?? {}).filter(p => p.status === 'pending' || p.status === 'refining');
  const waiting = (s?.issues ?? []).filter(i => needsRefining(i, s?.proposals[i.number]));
  const current = proposals.find(p => String(p.issue) === n) ?? proposals.find(p => p.status === 'pending');
  const issue = s?.issues.find(i => i.number === current?.issue);
  const idx = current ? proposals.indexOf(current) : -1;
  const go = (d: number) => { const p = proposals[idx + d]; if (p) { setEditing(false); setDecided(null); nav(`/refinar/${p.issue}`); } };
  const outcome = decided && decided.at === n ? decided : null;
  const saving = accept.isPending || discard.isPending;
  const ready = current?.status === 'pending' && !saving && !outcome;
  const upNext = proposals.find(p => p.status === 'pending' && p.issue !== outcome?.issue);
  const next = () => { setDecided(null); nav(upNext ? `/refinar/${upNext.issue}` : '/'); };

  const startEdit = () => { if (!current || !ready) return; setDraft({ title: current.title, criteria: current.criteria.join('\n') }); setEditing(true); };
  const doAccept = () => {
    if (!current || !ready) return;
    const edits = editing ? { title: draft.title, criteria: draft.criteria.split('\n').map(x => x.trim()).filter(Boolean) } : {};
    accept.mutate([current.issue, edits], { onSuccess: () => { setEditing(false); setDecided({ issue: current.issue, accepted: true, at: n }); } });
  };
  const doDiscard = () => { if (current && ready) discard.mutate([current.issue, undefined], { onSuccess: () => { setEditing(false); setDecided({ issue: current.issue, accepted: false, at: n }); } }); };
  useHotkeys({ a: doAccept, e: startEdit, d: doDiscard, j: () => go(1), k: () => go(-1), n: () => { if (outcome) next(); } }, !editing);

  return (
    <Shell crumbs={['Mesa', 'Porta 1 · Refinar']} tabs={<DoorTabs active={1} />}>
      <aside style={{ width: 290, flex: 'none', display: 'flex', flexDirection: 'column', gap: 12 }}>
        <Panel tour="refinar-lista" title="Para refinar" icon="list" actions={proposals.length}>
          <Well className="list">
            {!proposals.length && <Empty>Nenhuma proposta. Peça ao PO para refinar as rasas.</Empty>}
            {proposals.map(p => (
              <button key={p.issue} className={`item ${!outcome && p.issue === current?.issue ? 'sel' : ''}`} onClick={() => { setEditing(false); setDecided(null); nav(`/refinar/${p.issue}`); }}>
                <span style={{ display: 'flex', gap: 8 }}><span className="mono faint">#{p.issue}</span><span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s?.issues.find(i => i.number === p.issue)?.title}</span></span>
                <Pill tone={p.status === 'pending' ? 'a' : 'g'}>{p.status === 'pending' ? 'proposta pronta' : 'refinando…'}</Pill>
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
        {outcome ? (
          <Decided issue={outcome.issue} accepted={outcome.accepted} title={s?.issues.find(i => i.number === outcome.issue)?.title ?? ''} position={(s?.backlog.order ?? []).indexOf(outcome.issue) + 1} next={upNext?.issue} onNext={next} />
        ) : !current || !issue ? <Panel title="Porta 1" icon="sparkle"><Empty>Nada para refinar agora.</Empty></Panel> : (
          <Panel title={`#${current.issue} · refinar`} icon="sparkle" actions={<span style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}><Avatar role="po" size={18} /> PO</span>}>
            {current.status !== 'pending' ? <Empty>O PO está lendo a issue e o código…</Empty> : (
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
                    {current.files.length > 0 && <>
                      <SecLabel>Arquivos prováveis</SecLabel>
                      <Well>{current.files.map(f => <FileRow key={f} path={f} />)}</Well>
                    </>}
                    <KVs rows={[
                      ['Tamanho', <Chip key="s">{current.size}</Chip>],
                      ...(current.goal ? [['Treina a sua meta', <Pill key="g" tone="p" dot={false}>{current.goal}</Pill>] as [string, ReactNode]] : []),
                    ]} />
                    {current.questions.length > 0 && <div data-tour="refinar-perguntas" style={{ display: 'contents' }}>
                      <SecLabel right={<span>{current.questions.filter(q => isResolved(q, current)).length} / {current.questions.length}</span>}>Só você responde</SecLabel>
                      <Well>{current.questions.map(q => <Question key={`${current.issue}-${q.id}`} door={1} source={current} q={q} onAnswer={a => answer.mutate([current.issue, q.id, a])} />)}</Well>
                    </div>}
                  </div>
                </div>
                <div className="actions" data-tour="refinar-acoes">
                  <span className="grow" role="status">{accept.isPending ? <span className="saving"><i className="spin" />Atualizando a issue no GitHub…</span> : 'Aceitar atualiza a issue no GitHub e manda para a porta 2.'}</span>
                  <Button onClick={doDiscard} disabled={saving}>Descartar</Button><Kbd>D</Kbd>
                  {editing ? <Button onClick={() => setEditing(false)} disabled={saving}>Cancelar edição</Button> : <><Button icon="edit" onClick={startEdit} disabled={saving}>Editar</Button><Kbd>E</Kbd></>}
                  <Button primary icon="check" onClick={doAccept} disabled={saving}>{accept.isPending ? 'Aceitando…' : 'Aceitar'}</Button><Kbd>A</Kbd>
                </div>
              </>
            )}
          </Panel>
        )}
      </div>
    </Shell>
  );
}

/** Depois da decisão: o que aconteceu, onde a issue está e o que vem a seguir. */
function Decided({ issue, accepted, title, position, next, onNext }: { issue: number; accepted: boolean; title: string; position: number; next?: number; onNext: () => void }) {
  const nav = useNavigate();
  return (
    <Panel title={accepted ? `#${issue} refinada` : `Proposta da #${issue} descartada`} icon="check">
      <div role="status" style={{ display: 'contents' }}>
        <Well className="pad">
          <strong style={{ fontWeight: 500, fontSize: 15 }}>{title}</strong>
          <p style={{ color: 'var(--t2)', marginTop: 6 }}>{accepted
            ? `A issue foi atualizada no GitHub${position > 0 ? ` e está em ${position}º no backlog` : ''}.`
            : 'A issue continua como estava, no GitHub e no backlog.'}</p>
        </Well>
      </div>
      {accepted && <>
        <SecLabel>O que vem agora</SecLabel>
        <Well>
          <div className="crit"><span className="mono faint">1</span>Na porta 2, você confere a ordem e manda a fila para a Mesa.</div>
          <div className="crit"><span className="mono faint">2</span>O Tech Lead planeja as issues da fila, e os planos chegam na porta 3.</div>
        </Well>
      </>}
      <div className="actions">
        <span className="grow" />
        <Button icon="list" onClick={() => nav(`/priorizar?issue=${issue}`)}>Ver no backlog</Button>
        <Button primary onClick={onNext}>{next ? `Refinar a próxima · #${next}` : 'Voltar para a Mesa'}</Button><Kbd>N</Kbd>
      </div>
    </Panel>
  );
}

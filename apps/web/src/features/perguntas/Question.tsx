import { useState } from 'react';
import type { Proposal, Question as Q } from '@cleandeski/shared';
import { api } from '../../api/client';
import { useAction } from '../../api/hooks';
import { Button, ErrorNote } from '../../ui/kit';

type Source = Pick<Proposal, 'issue' | 'answers' | 'followUps'>;

/** Uma pergunta para a pessoa: o texto em cima e uma opção por linha. Cada opção pode virar uma issue separada. Com `locked`, só mostra o que foi escolhido. */
export function Question({ door, source, q, locked = false, onAnswer }: { door: 1 | 2; source: Source; q: Q; locked?: boolean; onAnswer: (a: string) => void }) {
  return (
    <div className="q" role="group" aria-label={q.text}>
      <p>{q.text}</p>
      {q.options.map((o, i) => <Option key={o} door={door} source={source} qid={q.id} text={o} recommended={q.recommended === i} locked={locked} onPick={() => onAnswer(o)} />)}
    </div>
  );
}

function Option({ door, source, qid, text, recommended, locked, onPick }: { door: 1 | 2; source: Source; qid: string; text: string; recommended: boolean; locked: boolean; onPick: () => void }) {
  const create = useAction(api.createIssue);
  const [title, setTitle] = useState<string | null>(null);
  const moved = source.followUps?.find(f => f.qid === qid && f.option === text);
  const on = !moved && source.answers[qid] === text;

  if (moved) return (
    <div className="opt moved">
      <button type="button" className="opt-pick" disabled><i className="opt-mark" /><span className="opt-text">{text}</span></button>
      <a className="opt-new" href={moved.url} target="_blank" rel="noreferrer" title={moved.title}>virou a #{moved.number} ↗</a>
    </div>
  );

  // Enquanto a pessoa escreve o título, a opção não pode ser escolhida.
  if (title !== null && !locked) return (
    <form className="opt opt-form" onSubmit={e => { e.preventDefault(); if (title.trim().length >= 3 && !create.isPending) create.mutate([{ door, from: source.issue, qid, option: text, title: title.trim() }]); }}>
      <input type="text" autoFocus onFocus={e => e.target.select()} maxLength={200} aria-label="Título da nova issue" value={title} onChange={e => setTitle(e.target.value)} />
      <Button disabled={create.isPending} onClick={() => { setTitle(null); create.reset(); }}>Cancelar</Button>
      <Button primary type="submit" disabled={title.trim().length < 3 || create.isPending}>{create.isPending ? 'Criando…' : 'Criar no GitHub'}</Button>
      <ErrorNote error={create.error} />
    </form>
  );

  return (
    <div className={`opt ${on ? 'on' : ''} ${locked ? 'locked' : ''}`}>
      <button type="button" className="opt-pick" aria-pressed={on} disabled={locked} onClick={onPick}>
        <i className="opt-mark" /><span className="opt-text">{text}</span>{' '}{recommended && <span className="opt-rec">recomendada</span>}
      </button>
      {!locked && <button type="button" className="opt-new" aria-label={`Criar uma issue para “${text}”`} title="Levar para uma issue separada" onClick={() => setTitle(text.slice(0, 200))}>+ Issue</button>}
    </div>
  );
}

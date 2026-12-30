import { useState } from 'react';
import type { Proposal, Question as Q } from '@cleandeski/shared';
import { api } from '../../api/client';
import { useAction } from '../../api/hooks';
import { Icon } from '../../ui/icons';
import { Button, ErrorNote, Rich } from '../../ui/kit';

type Source = Pick<Proposal, 'issue' | 'answers' | 'followUps'>;
interface Props { n: number; door: 1 | 2; source: Source; q: Q; locked?: boolean; onAnswer: (a: string) => void }

/** Uma pergunta para a pessoa: escolher uma opção, escrever outra resposta ou levar uma opção para outra issue. Com `locked`, só mostra o que foi escolhido. */
export function Question({ n, door, source, q, locked = false, onAnswer }: Props) {
  const [mode, setMode] = useState<'pick' | 'other' | 'issue' | null>(null);
  const [own, setOwn] = useState('');
  const moved = (source.followUps ?? []).filter(f => f.qid === q.id);
  const free = q.options.filter(o => !moved.some(f => f.option === o));
  const answer = source.answers[q.id];
  const send = (a: string) => { onAnswer(a); setMode(null); };
  // Opções compridas não cabem lado a lado: vão uma por linha, embaixo da pergunta.
  const long = q.options.join('').length > 46;
  const shown = locked || (answer && mode === null);

  return (
    <div className={`q ${long ? 'long' : ''}`} role="group" aria-label={q.text}>
      <span className="q-n">{n}</span>
      <div className="q-t"><p><Rich>{q.text}</Rich></p>{q.why && <small>{q.why}</small>}</div>
      <div className="q-a">
        {shown ? <span className="got">{answer ? <><Icon name="check" size={15} stroke={2.2} />{answer}</> : <span className="faint">{moved.length ? 'virou outra tarefa' : 'sem resposta'}</span>}{!locked && <button type="button" className="chg" aria-label={`Mudar a resposta de “${q.text}”`} onClick={() => setMode('pick')}>mudar</button>}</span>
          : mode === 'other' ? (
            <form className="typed" onSubmit={e => { e.preventDefault(); if (own.trim()) send(own.trim()); }}>
              <input type="text" autoFocus aria-label="Sua resposta" data-unsaved={Boolean(own.trim())} placeholder="Escreva a sua resposta" maxLength={400} value={own} onChange={e => setOwn(e.target.value)} />
              <button type="submit" disabled={!own.trim()}>Salvar</button>
              <button type="button" aria-label="Cancelar" onClick={() => setMode(null)}><Icon name="x" size={13} /></button>
            </form>
          ) : (
            <div className="picks">
              {free.map(o => <button type="button" key={o} aria-pressed={answer === o} onClick={() => send(o)}>{o}{q.options[q.recommended ?? -1] === o && <> <small>recomendada</small></>}</button>)}
              <button type="button" onClick={() => setMode('other')}><Icon name="edit" size={13} />Outra</button>
            </div>
          )}
        {moved.map(f => <a key={f.number} className="q-moved" href={f.url} target="_blank" rel="noreferrer" title={f.title}>“{f.option}” virou a #{f.number} ↗</a>)}
        {!shown && mode !== 'issue' && free.length > 0 && <button type="button" className="chg" onClick={() => setMode('issue')}>levar para outra tarefa</button>}
      </div>
      {mode === 'issue' && !locked && <ToIssue door={door} from={source.issue} qid={q.id} options={free} onClose={() => setMode(null)} />}
    </div>
  );
}

/** A opção merece um trabalho à parte: vira uma tarefa nova, no backlog. */
function ToIssue({ door, from, qid, options, onClose }: { door: 1 | 2; from: number; qid: string; options: string[]; onClose: () => void }) {
  const create = useAction(api.createIssue);
  const [option, setOption] = useState(options[0]!);
  const [title, setTitle] = useState(options[0]!.slice(0, 200));
  const ready = title.trim().length >= 3 && !create.isPending;
  return (
    <form className="q-issue" onSubmit={e => { e.preventDefault(); if (ready) create.mutate([{ door, from, qid, option, title: title.trim() }], { onSuccess: onClose }); }}>
      <select aria-label="Qual opção vira tarefa" value={option} onChange={e => { setOption(e.target.value); setTitle(e.target.value.slice(0, 200)); }}>{options.map(o => <option key={o}>{o}</option>)}</select>
      <input type="text" autoFocus onFocus={e => e.target.select()} maxLength={200} aria-label="Título da nova tarefa" data-unsaved={title !== option.slice(0, 200)} value={title} onChange={e => setTitle(e.target.value)} />
      <Button disabled={create.isPending} onClick={onClose}>Cancelar</Button>
      <Button primary type="submit" disabled={!ready}>{create.isPending ? 'Criando…' : 'Criar no GitHub'}</Button>
      <ErrorNote error={create.error} />
    </form>
  );
}

import type { ReactNode } from 'react';
import { isResolved, type Issue, type Proposal, type ProposalEdits, type State } from '@cleandeski/shared';
import { Icon } from '../../ui/icons';
import { Chip, Pill, Rich } from '../../ui/kit';
import { Texto } from '../../ui/Texto';
import { SIZE_NAME } from '../../lib/format';
import { Question } from '../perguntas/Question';
import { Imagens } from './Imagens';
import { Canhoto, Celula, Papel, Parte, type Atras } from './FolhaShell';

interface Props {
  issue: Issue;
  p: Proposal;
  /** Sem isto, a folha é só leitura. */
  onEdit?: (e: ProposalEdits) => void;
  onAnswer?: (qid: string, a: string) => void;
  note?: ReactNode;
  hint?: ReactNode;
}

/** A folha do PO: as perguntas no canhoto, e a tarefa como ela vai ficar. */
export function RefinarPapel({ issue, p, onEdit, onAnswer, note, hint }: Props) {
  const open = p.questions.filter(q => !isResolved(q, p)).length;
  const rules = p.rules ?? [], scenarios = p.scenarios ?? [];
  const list = (key: 'rules' | 'criteria', items: string[], one: string, cls: string) => <>
    {items.map((t, i) => <div className={cls} key={i}><i /><Texto label={`${one} ${i + 1}`} value={t} autoFocus={!t} placeholder="Escreva aqui. Vazio, sai da folha." onChange={onEdit && (v => onEdit({ [key]: items.map((x, k) => (k === i ? v : x)) }))} /></div>)}
    {onEdit && items.length < 6 && <button type="button" className="add" onClick={() => onEdit({ [key]: [...items, ''] })}>+ {one.toLowerCase()}</button>}
  </>;
  const WORDS = [['given', 'Dado'], ['when', 'Quando'], ['then', 'Então']] as const;
  return (
    <Papel tour={onEdit && 'backlog-proposta'}
      stub={p.questions.length > 0 && <Canhoto role="po" title="Perguntas do PO" open={open} tour={onEdit && 'backlog-perguntas'}>{p.questions.map((q, i) => <Question key={q.id} n={i + 1} door={1} source={p} q={q} locked={!onAnswer} onAnswer={a => onAnswer?.(q.id, a)} />)}</Canhoto>}
      foot={<><Celula k="Tamanho">{SIZE_NAME[p.size]}</Celula><Celula k="Escrito pelo"><span className="ink-po">PO</span></Celula><span className="papel-hint">{hint}</span></>}
    >
      <Parte>
        <span className="mono faint">#{issue.number} · tarefa</span>
        <h2><Texto label="Título" value={p.title} onChange={onEdit && (title => onEdit({ title }))} /></h2>
        <div className="lead"><Texto label="Descrição" value={p.problem} onChange={onEdit && (problem => onEdit({ problem }))} /></div>
        <Imagens n={issue.number} />
        {note}
      </Parte>
      {(rules.length > 0 || onEdit) && <Parte title="Regras de negócio">{list('rules', rules, 'Regra', 'rule')}</Parte>}
      <Parte title="Critérios de aceite">{list('criteria', p.criteria, 'Critério', 'rule box')}</Parte>
      {(scenarios.length > 0 || onEdit) && <Parte title="Cenários de teste" hint="dado · quando · então">
        {scenarios.map((c, i) => <div className="gwt" key={i}>{WORDS.map(([k, w]) => <div key={k}><b>{w}</b><Texto label={`${w}, no cenário ${i + 1}`} value={c[k]} autoFocus={k === 'given' && !c.given} placeholder="…" onChange={onEdit && (v => onEdit({ scenarios: scenarios.map((x, j) => (j === i ? { ...x, [k]: v } : x)) }))} /></div>)}</div>)}
        {onEdit && scenarios.length < 6 && <button type="button" className="add" onClick={() => onEdit({ scenarios: [...scenarios, { given: '', when: '', then: '' }] })}>+ cenário</button>}
      </Parte>}
      {p.files.length > 0 && <Parte title="Arquivos que devem mudar"><div className="chips">{p.files.map(f => <Chip key={f}>{f}</Chip>)}</div></Parte>}
      {p.goal && <Parte title="Treina a sua meta"><Pill tone="p" dot={false}>{p.goal}</Pill></Parte>}
      <Parte><details className="spec-step">
        <summary><span className="grow">Como você escreveu, e o que o PO percebeu</span><Icon name="fwd" size={13} /></summary>
        <p style={{ whiteSpace: 'pre-wrap' }}>{issue.body || 'Sem descrição.'}</p>
        <p><strong>O PO percebeu:</strong> <Rich>{p.observation}</Rich></p>
      </details></Parte>
    </Papel>
  );
}

/** A folha do PO, só para ler, atrás das etapas seguintes. Uma issue que já estava clara não tem uma. */
export function folhaDoPO(issue: Issue, s: State): Atras[] {
  const p = s.proposals[issue.number];
  return p?.status === 'accepted' ? [{ id: 'po', label: 'Ver a tarefa do PO', node: <RefinarPapel issue={issue} p={p} hint="O que você definiu no Refinar." /> }] : [];
}

import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { isResolved, type Issue, type Plan, type PlanEdits, type Proposal, type State } from '@cleandeski/shared';
import { Icon } from '../../ui/icons';
import { Rich } from '../../ui/kit';
import { Texto } from '../../ui/Texto';
import { SIZE_NAME } from '../../lib/format';
import { costOf, money } from '../../lib/usage';
import { Question } from '../perguntas/Question';
import { Canhoto, Celula, Papel, Parte } from './FolhaShell';

/** A primeira frase diz o que muda. O resto explica o jeito escolhido. */
function splitLead(text: string): [string, string] {
  const cut = text.search(/[.!?]\s+(?=\S)/);
  return cut < 0 ? [text, ''] : [text.slice(0, cut + 1), text.slice(cut + 1).trim()];
}

type Step = Plan['steps'][number];
const stepTitle = (t: string) => t.replace(/^\d+\s*[.)·]\s*/, '');
const Arquivos = ({ files }: { files?: string[] }) => (files?.some(Boolean) ? <span className="stp-f">{files.filter(Boolean).map(f => <span key={f} title={f}>{f.split('/').pop()}</span>)}</span> : null);

/** Um passo que se edita no lugar. O detalhe abre só pela seta: clicar no título é escrever. */
function PassoEditavel({ n, step, onChange }: { n: number; step: Step; onChange: (s: Step) => void }) {
  const [open, setOpen] = useState(!step.title);
  const files = step.files ?? [];
  return (
    <div className={`stp ${open ? 'open' : ''}`}>
      <div className="stp-h">
        <span className="stp-n">{n}</span>
        <span className="stp-t"><Texto label={`Passo ${n}`} value={stepTitle(step.title)} autoFocus={!step.title} placeholder="Escreva aqui. Vazio, sai da folha." onChange={title => onChange({ ...step, title })} /></span>
        <button type="button" className="stp-x" aria-expanded={open} aria-label={`Detalhe do passo ${n}`} title="Ver o detalhe técnico" onClick={() => setOpen(!open)}><Icon name="fwd" size={13} /></button>
        {!open && <Arquivos files={files} />}
      </div>
      {open && <div className="stp-d">
        <Texto multiline label={`Detalhe técnico do passo ${n}`} value={step.detail} placeholder="O detalhe técnico para o Dev." onChange={detail => onChange({ ...step, detail })} />
        <div className="stp-e">{files.map((f, i) => <Texto key={i} label={`Arquivo ${i + 1} do passo ${n}`} value={f} autoFocus={!f} placeholder="pasta/arquivo.ts" onChange={v => onChange({ ...step, files: files.map((x, k) => (k === i ? v : x)) })} />)}</div>
        {files.length < 6 && <button type="button" className="add" onClick={() => onChange({ ...step, files: [...files, ''] })}>+ arquivo</button>}
      </div>}
    </div>
  );
}

/** O plano como o Tech Lead escreveu, com o título e os critérios que valem para a issue. */
export const asWritten = (issue: Issue, plan: Plan, proposal?: Proposal): Required<PlanEdits> => ({ title: issue.title, summary: plan.summary, steps: plan.steps, criteria: proposal?.criteria ?? [], outOfScope: plan.outOfScope ?? [] });

export function PlanoRodape({ s, n }: { s: State; n: number }) {
  const proposal = s.proposals[n]?.status === 'accepted' ? s.proposals[n] : undefined;
  const spent = s.usage.filter(u => u.issue === n);
  return <>
    {proposal && <Celula k="Tamanho">{SIZE_NAME[proposal.size]}</Celula>}
    <Celula k="Escrito pelo"><span className="ink-tl">Tech Lead</span></Celula>
    {spent.length > 0 && <Celula k="Consumo até aqui">{money(costOf(spent))}</Celula>}
  </>;
}

interface Props {
  issue: Issue;
  plan: Plan;
  proposal?: Proposal;
  foot: ReactNode;
  v?: Required<PlanEdits>;
  /** Sem isto, a folha é só leitura. */
  onEdit?: (e: PlanEdits) => void;
  onAnswer?: (qid: string, a: string) => void;
  locked?: boolean;
  /** A decisão que o Tech Lead propôs junto com o plano, em docs/. */
  adr?: string;
  /** O pedido de ajuste, em cima das perguntas. */
  form?: ReactNode;
  tour?: string;
}

/** A folha do Tech Lead: as perguntas no canhoto, os passos e como saber que funcionou. */
export function PlanoPapel({ issue, plan, proposal, foot, v = asWritten(issue, plan, proposal), onEdit, onAnswer, locked = true, adr, form, tour }: Props) {
  const n = issue.number;
  const open = plan.questions.filter(q => !isResolved(q, plan)).length;
  const [lead, rest] = splitLead(plan.summary);
  /** Uma lista em que cada linha se edita. */
  const list = (key: 'criteria' | 'outOfScope', one: string, add: string, max: number) => <>
    {v[key].map((t, i) => <div className="rule" key={i}><i />{onEdit ? <Texto label={`${one} ${i + 1}`} value={t} autoFocus={!t} placeholder="Escreva aqui. Vazio, sai da folha." onChange={x => onEdit({ [key]: v[key].map((y, k) => (k === i ? x : y)) })} /> : <span><Rich>{t}</Rich></span>}</div>)}
    {onEdit && v[key].length < max && <button type="button" className="add" onClick={() => onEdit({ [key]: [...v[key], ''] })}>+ {add}</button>}
  </>;
  const tests = proposal?.scenarios?.length ? `${proposal.scenarios.length === 1 ? 'O cenário' : `Os ${proposal.scenarios.length} cenários`} de teste do Refinar ${proposal.scenarios.length === 1 ? 'vira teste automático' : 'viram testes automáticos'}.` : '';
  const later = [...(proposal?.followUps ?? []), ...(plan.followUps ?? [])];
  return (
    <Papel tour={tour} foot={<>{foot}<span className="papel-hint">{onEdit ? <><span><Icon name="edit" size={13} />Clique em qualquer texto para editar.</span><span>A seta do passo abre o detalhe técnico.</span></> : 'Clique num passo para ver o detalhe técnico.'}</span></>} stub={<>
      {form}
      {plan.questions.length > 0 && <Canhoto role="tl" title="O Tech Lead pergunta" open={open}>{plan.questions.map((q, i) => <Question key={`${plan.updatedAt}-${q.id}`} n={i + 1} door={2} source={plan} q={q} locked={locked} onAnswer={a => onAnswer?.(q.id, a)} />)}</Canhoto>}
    </>}>
      <Parte>
        <span className="mono faint">#{n} · plano</span>
        {onEdit ? <>
          <h2><Texto label="Título" value={v.title} onChange={title => onEdit({ title })} /></h2>
          <div className="lead"><Texto multiline label="Resumo do plano" value={v.summary} onChange={summary => onEdit({ summary })} /></div>
        </> : <>
          <h2>{issue.title}</h2>
          <p className="lead"><Rich>{lead}</Rich></p>
          {rest && <p className="lead"><Rich>{rest}</Rich></p>}
        </>}
      </Parte>
      <Parte title="Passos">{onEdit ? <>
        {v.steps.map((st, i) => <PassoEditavel key={i} n={i + 1} step={st} onChange={x => onEdit({ steps: v.steps.map((y, k) => (k === i ? x : y)) })} />)}
        {v.steps.length < 8 && <button type="button" className="add" onClick={() => onEdit({ steps: [...v.steps, { title: '', detail: '' }] })}>+ passo</button>}
      </> : plan.steps.map((st, i) => (
        <details className="stp" key={i}>
          <summary><span className="stp-n">{i + 1}</span><span className="stp-t"><Rich>{stepTitle(st.title)}</Rich></span><Icon name="fwd" size={13} /><Arquivos files={st.files} /></summary>
          <p><Rich>{st.detail}</Rich></p>
        </details>
      ))}</Parte>
      {adr && plan.decision && <Parte title="Decisão proposta"><div className="rule"><i /><span>{plan.decision.title}. <Link to={`/documentacao?p=${encodeURIComponent(adr)}`}>Ler e decidir na Documentação</Link></span></div></Parte>}
      {proposal && <Parte title="Como vamos saber que funcionou">
        {tests && <div className="rule"><i /><span>{tests}</span></div>}
        {list('criteria', 'Critério', 'critério', 6)}
      </Parte>}
      {(onEdit || later.length > 0 || v.outOfScope.length > 0) && <Parte title="Fora deste plano">
        {list('outOfScope', 'Fora do plano', 'item', 4)}
        {later.map(f => <div className="rule" key={f.number}><i /><a href={f.url} target="_blank" rel="noreferrer">#{f.number} {f.title}</a></div>)}
      </Parte>}
    </Papel>
  );
}

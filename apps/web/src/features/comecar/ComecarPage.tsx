import { useState } from 'react';
import { Link } from 'react-router-dom';
import { KICKOFF_QUESTIONS, STANDARD_LABEL, type Kickoff, type KickoffAnswers, type Standards } from '@cleandeski/shared';
import { api } from '../../api/client';
import { useAction, useAppState } from '../../api/hooks';
import { Shell } from '../../app/Shell';
import { plural } from '../../lib/format';
import { useStored } from '../../lib/useStored';
import { Button, Empty, ErrorNote, Hero, KVs, Panel } from '../../ui/kit';

const BLANK: KickoffAnswers = { about: '', picks: {}, stack: '' };
const FIELDS = Object.keys(STANDARD_LABEL) as Array<keyof Standards>;

/** Um projeto novo, sem tarefas nem código: a pessoa conta o que quer, e o Tech Lead propõe por onde começar. */
export function ComecarPage() {
  const { data: s } = useAppState();
  const [again, setAgain] = useState(false);
  const k = s?.kickoff;
  const asking = !k || (again && k.status !== 'working');
  return (
    <Shell crumbs={['Mesa', 'Por onde começar']} hero={<Hero title="Por onde começar" sub="Conte o que você quer construir. O Tech Lead propõe a arquitetura, os padrões e as primeiras tarefas." />}>
      <div className="col comecar">
        {s && (asking ? <Perguntas from={k?.answers} repo={s.settings.repo} onSent={() => setAgain(false)} onCancel={k ? () => setAgain(false) : undefined} />
          : k.status === 'working' ? <Panel title="Escrevendo a proposta" icon="clock"><span className="saving" role="status"><i className="spin" />{k.note ?? 'O Tech Lead está trabalhando'}</span><p className="faint">Pode sair desta tela: um aviso chama você quando estiver pronta.</p></Panel>
          : k.status === 'error' ? <Parou k={k} onAgain={() => setAgain(true)} />
          : k.status === 'done' ? <Pronto k={k} />
          : <Proposta key={k.updatedAt} k={k} onAgain={() => setAgain(true)} />)}
      </div>
    </Shell>
  );
}

function Perguntas({ from, repo, onSent, onCancel }: { from?: KickoffAnswers; repo: string; onSent: () => void; onCancel?: () => void }) {
  const send = useAction(api.startKickoff);
  // O que ela já escreveu continua aqui se sair da tela antes de mandar.
  const [draft, setDraft] = useStored<KickoffAnswers | null>(`comecar.${repo}`, null);
  const a = draft ?? from ?? BLANK;
  const set = (patch: Partial<KickoffAnswers>) => setDraft({ ...a, ...patch });
  const none = (o: string) => /^(Nada disso|Nenhum)$/.test(o);
  const pick = (id: string, o: string, many?: boolean) => {
    const now = a.picks[id] ?? [];
    const next = now.includes(o) ? now.filter(x => x !== o) : many && !none(o) ? [...now.filter(x => !none(x)), o] : [o];
    set({ picks: { ...a.picks, [id]: next } });
  };
  const missing = Math.max(0, 20 - a.about.trim().length);
  return (
    <Panel title="O seu projeto" icon="edit">
      <form className="task-form" onSubmit={e => { e.preventDefault(); if (!missing) send.mutate([a], { onSuccess: () => { setDraft(null); onSent(); } }); }}>
        <label className="seclab" htmlFor="k-about">O que você quer construir</label>
        <textarea id="k-about" className="alta" maxLength={4000} placeholder="Ex.: Um sistema de orçamentos. A costureira cadastra os serviços, monta o orçamento e manda um link. A cliente aprova ou recusa." value={a.about} onChange={e => set({ about: e.target.value })} />
        {KICKOFF_QUESTIONS.map(q => (
          <fieldset className="escolha" key={q.id} aria-describedby={`k-${q.id}`}>
            <legend>{q.text}</legend>
            <p id={`k-${q.id}`} className="faint">{q.why}{q.many && ' Pode marcar mais de uma.'}</p>
            <div className="escolha-o">{q.options.map(o => <button type="button" key={o} className={`btn sm ${a.picks[q.id]?.includes(o) ? 'on' : ''}`} aria-pressed={Boolean(a.picks[q.id]?.includes(o))} onClick={() => pick(q.id, o, q.many)}>{o}</button>)}</div>
          </fieldset>
        ))}
        <label className="seclab" htmlFor="k-stack">Tecnologias que você quer usar ou evitar · se quiser</label>
        <input id="k-stack" type="text" maxLength={1000} placeholder="Ex.: React e TypeScript. Nada de Java." value={a.stack} onChange={e => set({ stack: e.target.value })} />
        <ErrorNote error={send.error} />
        <div className="actions">
          <span className="grow" role="status">{missing ? 'Conte em uma ou duas frases o que ele faz e para quem.' : 'Não sabe alguma? Deixe em branco, e o Tech Lead escolhe o mais simples.'}</span>
          {onCancel && <Button onClick={onCancel}>Voltar</Button>}
          <Button primary type="submit" disabled={Boolean(missing) || send.isPending}>Pedir a proposta</Button>
        </div>
      </form>
    </Panel>
  );
}

function Parou({ k, onAgain }: { k: Kickoff; onAgain: () => void }) {
  const retry = useAction(api.retryKickoff);
  return (
    <Panel title="A proposta parou" icon="x">
      <ErrorNote error={retry.error ?? k.error} />
      <div className="actions"><span className="grow">As suas respostas estão guardadas.</span><Button onClick={onAgain}>Mudar as respostas</Button><Button primary disabled={retry.isPending} onClick={() => retry.mutate([])}>Tentar de novo</Button></div>
    </Panel>
  );
}

function Proposta({ k, onAgain }: { k: Kickoff; onAgain: () => void }) {
  const accept = useAction(api.acceptKickoff);
  const adjust = useAction(api.adjustKickoff);
  const d = k.draft!;
  const [standards, setStandards] = useState<Standards>(d.standards);
  const [tasks, setTasks] = useState(() => d.tasks.map((t, id) => ({ ...t, id, on: true })));
  const [feedback, setFeedback] = useState('');
  const chosen = tasks.filter(t => t.on).map(({ title, body }) => ({ title: title.trim(), body: body.trim() }));
  const short = chosen.some(t => t.title.length < 3);
  const busy = accept.isPending || adjust.isPending;
  const edit = (id: number, patch: Partial<(typeof tasks)[number]>) => setTasks(l => l.map(t => (t.id === id ? { ...t, ...patch } : t)));
  return (
    <>
      {k.created.length > 0 && <Panel title="Faltou criar uma parte" icon="refresh"><p>{plural(k.created.length, 'tarefa já foi criada', 'tarefas já foram criadas')}. Abaixo está só o que falta.</p></Panel>}
      <Panel title="A arquitetura" icon="board">
        <p>{d.summary}</p>
        <KVs rows={[['Escolha', <b key="c">{d.architecture.choice}</b>], ['Por quê', d.architecture.why], ['Quando mudar', d.architecture.later], ...d.stack.map(t => [t.name, t.why] as [string, string])]} />
        {d.assumptions.length > 0 && <div className="supos"><b>O que eu supus</b><ul>{d.assumptions.map(x => <li key={x}>{x}</li>)}</ul></div>}
      </Panel>
      <Panel title="As primeiras tarefas" icon="list" actions="desmarque o que não quiser">
        <ol className="kt">
          {tasks.map((t, i) => (
            <li key={t.id} className={t.on ? '' : 'fora'}>
              <input type="checkbox" checked={t.on} aria-label={`Criar a tarefa ${i + 1}`} onChange={e => edit(t.id, { on: e.target.checked })} />
              <div>
                <input type="text" maxLength={200} aria-label={`Título da tarefa ${i + 1}`} disabled={!t.on} value={t.title} onChange={e => edit(t.id, { title: e.target.value })} />
                <textarea aria-label={`Detalhes da tarefa ${i + 1}`} disabled={!t.on} value={t.body} onChange={e => edit(t.id, { body: e.target.value })} />
              </div>
            </li>
          ))}
        </ol>
        {!tasks.length && <Empty>Nenhuma tarefa falta criar.</Empty>}
      </Panel>
      <Panel title="Os padrões" icon="check" actions="os quatro agentes seguem em toda tarefa">
        {FIELDS.map(f => <div className="standard" key={f}><label htmlFor={`k-${f}`}>{STANDARD_LABEL[f]}</label><textarea id={`k-${f}`} maxLength={4000} value={standards[f]} onChange={e => setStandards(x => ({ ...x, [f]: e.target.value }))} /></div>)}
      </Panel>
      <Panel title="É com você" icon="edit">
        <label className="seclab" htmlFor="k-fb">Quer mudar algo? Conte ao Tech Lead</label>
        <textarea id="k-fb" maxLength={4000} placeholder="Ex.: Quero usar PostgreSQL, e o link deve vencer em 7 dias." value={feedback} onChange={e => setFeedback(e.target.value)} />
        <ErrorNote error={accept.error ?? adjust.error} />
        <div className="actions">
          <span className="grow" role="status">{short ? 'Há uma tarefa sem título.' : feedback.trim() ? 'Mande o ajuste, ou apague o texto para aceitar.' : 'Aceitar guarda os padrões e cria as tarefas no backlog. Nenhum agente começa sozinho.'}</span>
          <Button disabled={busy} onClick={onAgain}>Mudar as respostas</Button>
          <Button disabled={busy || short || feedback.trim().length < 3} onClick={() => adjust.mutate([feedback.trim(), { standards, tasks: chosen }])}>Pedir ajuste</Button>
          <Button primary disabled={busy || short || Boolean(feedback.trim())} onClick={() => accept.mutate([{ standards, tasks: chosen }])}>{accept.isPending ? 'Criando…' : chosen.length ? `Aceitar e criar ${plural(chosen.length, 'tarefa', 'tarefas')}` : 'Aceitar só os padrões'}</Button>
        </div>
      </Panel>
    </>
  );
}

function Pronto({ k }: { k: Kickoff }) {
  const first = k.created[0];
  return (
    <Panel title="Pronto para começar" icon="check">
      <p>{k.created.length ? `${plural(k.created.length, 'tarefa entrou', 'tarefas entraram')} no backlog, e os padrões estão guardados.` : 'Os padrões estão guardados.'}</p>
      {first !== undefined && <p>Comece pela #{first}: as outras precisam dela. Junte o PR dela na branch principal, e atualize o seu clone, antes de levar a próxima.</p>}
      <div className="actions"><span className="grow" /><Link className="btn" to="/padroes">Ver os padrões</Link><Link className="btn btn-p" to={first === undefined ? '/' : `/?tarefa=${first}`}>{first === undefined ? 'Ir para a Mesa' : `Abrir a #${first}`}</Link></div>
    </Panel>
  );
}

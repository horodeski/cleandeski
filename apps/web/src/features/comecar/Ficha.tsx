import { useEffect, useRef } from 'react';
import { KICKOFF_QUESTIONS, kickoffMeans, type KickoffAnswers } from '@cleandeski/shared';
import { api } from '../../api/client';
import { useAction } from '../../api/hooks';
import { piscar } from '../../lib/motion';
import { useStored } from '../../lib/useStored';
import { Button, ErrorNote } from '../../ui/kit';

const BLANK: KickoffAnswers = { about: '', picks: {}, stack: '' };
/** O servidor pede pelo menos isto para o Tech Lead ter de onde partir. */
const MIN = 20;
const EXEMPLOS = [
  ['Orçamentos para uma costureira', 'Um sistema de orçamentos. A costureira cadastra os serviços, monta o orçamento e manda um link. A cliente aprova ou recusa.'],
  ['Agenda de um salão', 'Uma agenda para um salão de beleza. A cliente escolhe o serviço e o horário livre. A dona do salão vê o dia, confirma e remarca.'],
  ['Estoque de uma loja', 'O estoque de uma loja pequena. A vendedora registra o que entrou e o que saiu, e o sistema avisa quando um produto está acabando.'],
] as const;
/** “Nada disso” e “Nenhum” não combinam com as outras respostas. */
const sozinha = (o: string) => /^(Nada disso|Nenhum)$/.test(o);
const frase = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/** A ficha do projeto: o que ela quer construir, umas perguntas rápidas e, na margem, o que cada resposta decide. */
export function Ficha({ repo, from, error, onBack }: { repo: string; from?: KickoffAnswers; error?: string; onBack: () => void }) {
  const send = useAction(api.startKickoff);
  // O que ela já escreveu continua aqui se sair da folha antes de mandar.
  const [draft, setDraft] = useStored<KickoffAnswers | null>(`comecar.${repo}`, null);
  const sent = useRef<KickoffAnswers>(undefined);
  const a = draft ?? sent.current ?? from ?? BLANK;
  const set = (patch: Partial<KickoffAnswers>) => setDraft({ ...a, ...patch });
  const pick = (id: string, o: string, many?: boolean) => {
    const now = a.picks[id] ?? [];
    const next = now.includes(o) ? now.filter(x => x !== o) : many && !sozinha(o) ? [...now.filter(x => !sozinha(x)), o] : [o];
    set({ picks: { ...a.picks, [id]: next } });
  };
  const about = a.about.trim(), ready = about.length >= MIN;
  // Um exemplo nunca apaga o que ela escreveu.
  const free = !about || EXEMPLOS.some(([, t]) => t === a.about);
  const submit = () => { if (ready && !send.isPending) { sent.current = a; send.mutateAsync([a]).then(() => setDraft(null), () => {}); } };
  return (
    <form className="ficha-c" onSubmit={e => { e.preventDefault(); submit(); }}>
      <div className="ficha-e">
        <header className="ficha-h"><h2 id="ficha-t" className="rotulo">Ficha do projeto <b>{repo}</b></h2><button type="button" className="chg" onClick={onBack}>Voltar</button></header>
        {error && <ErrorNote error={`O Tech Lead parou: ${error}`} />}
        <section data-tour="comecar-texto">
          <h3><i>1</i><label htmlFor="k-about">O que você quer construir?</label><small>uma ou duas frases: o que faz e para quem</small></h3>
          <textarea id="k-about" className="pauta" rows={4} maxLength={4000} placeholder="Escreva aqui…" value={a.about} onChange={e => set({ about: e.target.value })} />
          {free && <p className="exemplos">Sem ideia de como escrever? Comece de um exemplo: {EXEMPLOS.map(([name, text]) => <button type="button" key={name} onClick={() => set({ about: text })}>{name}</button>)}</p>}
        </section>
        <section data-tour="comecar-perguntas">
          <h3><i>2</i>Umas perguntas rápidas<small>não sabe alguma? deixe em branco</small></h3>
          <div className="perguntas">
            {KICKOFF_QUESTIONS.map(q => (
              <fieldset key={q.id} aria-describedby={`k-${q.id}`}>
                <legend>{q.text}</legend>
                <p id={`k-${q.id}`}>{q.why}{q.many && ' Pode marcar mais de uma.'}</p>
                <div>{q.options.map(({ text: o }) => {
                  const on = Boolean(a.picks[q.id]?.includes(o));
                  // Clicar de novo na bolinha marcada deixa a pergunta em branco.
                  return <label key={o}><input type={q.many ? 'checkbox' : 'radio'} name={`k-${q.id}`} checked={on} onChange={() => pick(q.id, o, q.many)} onClick={() => { if (on && !q.many) pick(q.id, o); }} />{o}</label>;
                })}</div>
              </fieldset>
            ))}
          </div>
        </section>
        <section>
          <h3><i>3</i><label htmlFor="k-stack">Tecnologias que quer usar ou evitar</label><small>se quiser</small></h3>
          <input id="k-stack" className="linha" type="text" maxLength={1000} placeholder="Ex.: React e TypeScript. Nada de Java." value={a.stack} onChange={e => set({ stack: e.target.value })} />
        </section>
      </div>
      <aside className="ficha-m" data-tour="comecar-margem" aria-labelledby="k-m">
        <div className="ficha-r">
          <h3 id="k-m" className="rotulo amarelo">O que isso vai decidir</h3>
          <p>Cada resposta já aponta um caminho. É isso que o Tech Lead vai levar em conta.</p>
          <dl className="decide">{KICKOFF_QUESTIONS.map(q => <Decide key={q.id} label={q.label} text={kickoffMeans(q, a.picks[q.id])} />)}</dl>
          <div className="volta"><h4>Você recebe de volta</h4><ol><li>a arquitetura, e por quê</li><li>os padrões do projeto</li><li>as primeiras tarefas, para você marcar</li></ol></div>
        </div>
        <footer>
          <ErrorNote error={send.error} />
          <p role="status">{ready ? 'Aceitar ou ajustar fica com você. Nada é criado antes disso.' : about ? 'Conte um pouco mais na parte 1: o que ele faz e para quem.' : 'Falta só a parte 1: o que ele faz e para quem.'}</p>
          <Button primary type="submit" disabled={!ready || send.isPending}>{send.isPending ? 'Pedindo…' : 'Pedir as sugestões'}</Button>
        </footer>
      </aside>
    </form>
  );
}

/** Uma linha da margem: o que a resposta decide. A que acabou de mudar pisca em amarelo. */
function Decide({ label, text }: { label: string; text: string }) {
  const row = useRef<HTMLDivElement>(null), last = useRef(text);
  useEffect(() => { if (last.current !== text && row.current) piscar(row.current); last.current = text; }, [text]);
  return <div ref={row}><dt>{label}</dt><dd className={text ? '' : 'branco'}>{text ? frase(text) : 'Em branco: ele escolhe o mais simples'}</dd></div>;
}

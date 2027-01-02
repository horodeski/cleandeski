import { useEffect, useReducer, useRef, useState } from 'react';
import { KICKOFF_CHOSEN, STANDARD_LABEL, type Kickoff, type KickoffAccept, type Standards } from '@cleandeski/shared';
import { api } from '../../api/client';
import { useAction } from '../../api/hooks';
import { plural } from '../../lib/format';
import { lessMotion } from '../../lib/motion';
import { prontoQuando } from '../../lib/tarefa';
import { Button, ErrorNote } from '../../ui/kit';

const FIELDS = Object.keys(STANDARD_LABEL) as Array<keyof Standards>;
const juntar = (l: string[]) => l.join(', ').replace(/, (?=[^,]*$)/, ' e ');

/** O que ela já mudou nesta versão das sugestões. */
interface Edicao { stack: string[]; standards: Standards; off: number[]; /** Ela disse que acerta o resto sozinha. */ calado: boolean; ajuste: string | null }
/** Voltar à Mesa não apaga. A chave tem a data: uma proposta nova começa limpa. */
const edicoes = new Map<string, Edicao>();

/** As sugestões do Tech Lead: ela troca, edita, desmarca ou pede um ajuste, e só o aceite cria as tarefas. */
export function Sugestoes({ repo, k: now, onBack, onAgain }: { repo: string; k: Kickoff; onBack: () => void; onAgain: () => void }) {
  const accept = useAction(api.acceptKickoff);
  const adjust = useAction(api.adjustKickoff);
  // As tarefas saem da proposta uma a uma enquanto são criadas: a folha só acompanha no fim.
  const still = useRef(now);
  if (!accept.isPending) still.current = now;
  const k = still.current, d = k.draft!;
  // Se só uma parte foi criada, a proposta que sobrou começa limpa: ela já tem o que a pessoa mudou.
  const id = `${repo}:${k.updatedAt}:${k.created.length}:${d.tasks.length}`;
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  const v: Edicao = edicoes.get(id) ?? { stack: d.stack.map(t => t.name), standards: d.standards, off: [], calado: false, ajuste: null };
  const set = (patch: Partial<Edicao>) => { edicoes.set(id, { ...v, ...patch }); redraw(); };
  /** O campo aberto agora, um de cada vez: assim nada que ela escreveu some sem querer. */
  const [campo, setCampo] = useState<{ id: string; was: string; text: string }>();
  const writing = campo !== undefined && campo.text.trim() !== campo.was.trim();

  const busy = accept.isPending || adjust.isPending;
  const swaps = d.stack.flatMap((t, i) => (v.stack[i] !== t.name ? [[t.name, v.stack[i]!] as const] : []));
  const tasks = d.tasks.filter((_, i) => !v.off.includes(i));
  const edits = (): KickoffAccept => ({ standards: v.standards, tasks, ...(swaps.length > 0 && { stack: d.stack.map((t, i) => (v.stack[i] === t.name ? t : { name: v.stack[i]!, why: KICKOFF_CHOSEN })) }) });
  const mandar = (text: string) => adjust.mutate([text, edits()]);
  const trocas = juntar(swaps.map(([a, b]) => `${a} por ${b}`));
  const changed = k.redone?.changed;
  // O aviso nasce embaixo da lista: a folha rola até ele aparecer inteiro.
  const aviso = useRef<HTMLDivElement>(null);
  useEffect(() => { if (swaps.length) aviso.current?.scrollIntoView?.({ block: 'nearest', behavior: lessMotion() ? 'auto' : 'smooth' }); }, [trocas]); // eslint-disable-line react-hooks/exhaustive-deps
  const open = (key: string, was: string) => setCampo({ id: key, was, text: was });

  return (
    <div className="ficha-c">
      <div className="ficha-e">
        <header className="ficha-h"><h2 id="ficha-t" className="rotulo">Sugestões para o projeto <b>{repo}</b></h2><button type="button" className="chg" onClick={onBack}>Voltar à mesa</button></header>
        {k.redone && <p className="refiz"><b>Refiz com o seu ajuste:</b> “{k.redone.feedback}”</p>}
        {k.created.length > 0 && <p className="refiz"><b>Faltou criar uma parte.</b> {plural(k.created.length, 'tarefa já foi criada', 'tarefas já foram criadas')}. Aqui está só o que falta.</p>}
        <section className={`entendi ${changed?.summary ? 'mudou' : ''}`}><h3 className="rotulo">O que eu entendi</h3><p>{d.summary}</p></section>
        <section className={`arquitetura ${changed?.architecture ? 'mudou' : ''}`}>
          <h3 className="rotulo">Arquitetura</h3>
          <h4>{d.architecture.choice}</h4>
          <p>{d.architecture.why}</p>
          <p><b>Quando mudar</b> {d.architecture.later}</p>
        </section>
        <div className="sug-2">
          <section data-tour="sugestoes-trocar">
            <h3>Tecnologias<small>pode trocar qualquer uma</small></h3>
            <ul className="tecs">
              {d.stack.map((t, i) => {
                const name = v.stack[i]!, key = `t${i}`, hers = name !== t.name || k.swaps?.some(w => w.to === name);
                if (campo?.id === key) {
                  const text = campo.text.trim(), twice = v.stack.some((x, j) => j !== i && x.toLowerCase() === text.toLowerCase());
                  const save = () => { if (!text || twice) return; set({ stack: v.stack.map((x, j) => (j === i ? text : x)), calado: false }); setCampo(undefined); };
                  return (
                    <li key={key} className="trocando"><form onSubmit={e => { e.preventDefault(); save(); }}>
                      <input className="linha" type="text" autoFocus maxLength={200} aria-label={`Trocar ${name} por`} value={campo.text} onFocus={e => e.target.select()} onChange={e => setCampo({ ...campo, text: e.target.value })} onKeyDown={e => { if (e.key === 'Escape') setCampo(undefined); }} />
                      <Button primary className="sm" type="submit" disabled={!text || twice}>Trocar</Button><Button className="sm" onClick={() => setCampo(undefined)}>Cancelar</Button>
                    </form></li>
                  );
                }
                return <li key={key} className={hers || changed?.stack.includes(name) ? 'mudou' : ''}><b>{name}</b><span>{hers ? KICKOFF_CHOSEN : t.why}</span><Lapis acao="trocar" alvo={name} disabled={busy || writing} onClick={() => open(key, name)} /></li>;
              })}
            </ul>
            {swaps.length > 0 && !v.calado && <div className="desencontro" role="status" ref={aviso}>
              <p>Você trocou {trocas}. A arquitetura e os padrões ainda falam {swaps.length === 1 ? `de ${swaps[0]![0]}` : 'das anteriores'}.</p>
              <div><Button primary className="sm" disabled={busy || writing} onClick={() => mandar(`Trocar ${trocas}, e acertar o resto.`)}>Pedir para o Tech Lead acertar o resto</Button><Button className="sm" onClick={() => set({ calado: true })}>Eu mesma acerto</Button></div>
            </div>}
          </section>
          <section>
            <h3>O que eu supus<small>se não for assim, peça um ajuste</small></h3>
            {d.assumptions.length ? <ul className="supus">{d.assumptions.map(x => <li key={x}>{x}</li>)}</ul> : <p className="branco">Nada: as suas respostas bastaram.</p>}
          </section>
        </div>
        <section>
          <h3>Padrões<small>os quatro agentes seguem em toda tarefa</small></h3>
          <ul className="regras">
            {FIELDS.map(f => {
              const key = `p-${f}`, label = STANDARD_LABEL[f], text = v.standards[f];
              if (campo?.id === key) return (
                <li key={f} className="editando"><label htmlFor={key}>{label}</label>
                  <textarea id={key} autoFocus maxLength={4000} value={campo.text} onChange={e => setCampo({ ...campo, text: e.target.value })} />
                  <div><Button primary className="sm" onClick={() => { set({ standards: { ...v.standards, [f]: campo.text.trim() } }); setCampo(undefined); }}>Pronto</Button><Button className="sm" onClick={() => setCampo(undefined)}>Cancelar</Button></div>
                </li>
              );
              return <li key={f} className={text.trim() !== d.standards[f].trim() || changed?.standards.includes(f) ? 'mudou' : ''}><b>{label}</b><p className={text.trim() ? '' : 'branco'}>{text.trim() || 'Em branco: eles tiram do código.'}</p><Lapis acao="editar" alvo={label} disabled={busy || writing} onClick={() => open(key, text)} /></li>;
            })}
          </ul>
        </section>
      </div>
      <aside className="ficha-m" data-tour="sugestoes-tarefas" aria-labelledby="s-m">
        <div className="ficha-r">
          <h3 id="s-m" className="rotulo amarelo">Primeiras tarefas</h3>
          <p>Na ordem de fazer. Desmarque o que não quer agora.</p>
          <ol className="primeiras-t">
            {d.tasks.map((t, i) => {
              const on = !v.off.includes(i), antes = d.tasks.flatMap((x, j) => (t.after?.includes(x.title) && !v.off.includes(j) ? [j + 1] : [])), { itens, resto } = prontoQuando(t.body);
              return (
                <li key={i} className={on ? '' : 'fora'}>
                  <label className="caixa"><input type="checkbox" checked={on} disabled={busy} onChange={() => set({ off: on ? [...v.off, i] : v.off.filter(x => x !== i) })} /><i>{i + 1}</i><span>{t.title}</span></label>
                  {changed?.tasks.includes(t.title) && <em>Mudou com o seu ajuste</em>}
                  {on && antes.length > 0 && <p>Só começa depois da {juntar(antes.map(String))}</p>}
                  {itens.length > 0 && <p>Pronto quando: {itens.join(' · ')}</p>}
                  {resto && <details><summary>ler a descrição</summary><p>{resto}</p></details>}
                </li>
              );
            })}
          </ol>
          {!d.tasks.length && <p>Nenhuma tarefa falta criar.</p>}
        </div>
        <footer>
          <ErrorNote error={accept.error ?? adjust.error} />
          {v.ajuste === null ? <>
            <p role="status">{writing ? 'Termine o que você está escrevendo: salve ou cancele.' : 'Nada é criado antes disso. As tarefas entram no backlog, sem nenhum agente começar.'}</p>
            <Button primary disabled={busy || writing} onClick={() => accept.mutate([edits()])}>{accept.isPending ? 'Criando…' : tasks.length ? `Criar ${plural(tasks.length, 'tarefa', 'tarefas')} e salvar os padrões` : 'Salvar só os padrões'}</Button>
            <div className="ficha-links"><button type="button" className="chg" disabled={busy || writing} onClick={() => set({ ajuste: '' })}>Pedir um ajuste</button><button type="button" className="chg" disabled={busy} onClick={onAgain}>Mudar as respostas</button></div>
          </> : <form onSubmit={e => { e.preventDefault(); if (v.ajuste!.trim().length >= 3 && !busy) mandar(v.ajuste!.trim()); }}>
            <label htmlFor="k-fb">O que mudar? O Tech Lead refaz as sugestões com isso.</label>
            <textarea id="k-fb" className="pauta" rows={3} autoFocus maxLength={4000} value={v.ajuste} onChange={e => set({ ajuste: e.target.value })} />
            <div><Button primary type="submit" disabled={busy || writing || v.ajuste.trim().length < 3}>{adjust.isPending ? 'Mandando…' : 'Mandar o ajuste'}</Button><Button disabled={busy} onClick={() => set({ ajuste: null })}>Cancelar</Button></div>
          </form>}
        </footer>
      </aside>
    </div>
  );
}

/** O que dá para mudar ali mesmo: o botão está sempre à vista. */
const Lapis = ({ acao, alvo, ...rest }: { acao: string; alvo: string; disabled: boolean; onClick: () => void }) => (
  <button type="button" className="lapis" aria-label={`${acao} ${alvo}`} {...rest}><span aria-hidden="true">✎</span> {acao}</button>
);

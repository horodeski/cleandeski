import { useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import type { Issue } from '@cleandeski/shared';
import { api } from '../../api/client';
import { useAction } from '../../api/hooks';
import { ago, plural } from '../../lib/format';
import { KINDS, KIND_IDS, kindOf, refsOf } from '../../lib/tarefa';
import { useHotkeys } from '../../lib/useHotkeys';
import { useStored } from '../../lib/useStored';
import { Icon } from '../../ui/icons';
import { ErrorNote, Kbd } from '../../ui/kit';
import { esperaPor } from './Espera';
import { matcher } from './matcher';

export interface LousaState { open: boolean; full: boolean; q: string }
export const LOUSA_FECHADA: LousaState = { open: false, full: false, q: '' };

/** A altura do quadro: como ele abre, com “Ver tudo”, a menor, e quanto da Mesa sobra embaixo (o mesmo do CSS). */
const ALTURA = 330, INTEIRA = 640, MENOR = 200, SOBRA = 98, PASSO = 40;

interface Props {
  tasks: Issue[];
  /** O que cada tarefa precisa esperar terminar. */
  waits?: (n: number) => number[];
  /** As primeiras tarefas de um projeto novo, na ordem de fazer: aparecem juntas, e cada uma já vai daqui para o Refinar. */
  primeiras?: number[];
  onTaken?: (n: number) => void;
  state: LousaState;
  onChange: (s: LousaState) => void;
  /** Quantas batem com a busca do topo. Sem busca, vem vazio. */
  hits?: number;
  tour?: string;
}

/** O backlog: uma faixa em cima da Mesa, e o quadro que desce por cima dela. */
export function Lousa({ tasks, waits = () => [], primeiras = [], onTaken, state, onChange, hits, tour }: Props) {
  const { open, full, q } = state;
  const input = useRef<HTMLInputElement>(null);
  const box = useRef<HTMLDivElement>(null);
  // A altura que a pessoa escolheu fica guardada. Durante o arrasto, só a tela muda.
  const [saved, save] = useStored('lousa', ALTURA);
  const [pulled, setPulled] = useState<number>();
  const grab = useRef<{ y: number; from: number }>(undefined);
  const room = () => Math.max(MENOR, (box.current?.closest('.mesa')?.clientHeight || INTEIRA + SOBRA) - SOBRA);
  const fit = (h: number) => Math.round(Math.min(room(), Math.max(MENOR, h)));
  const height = pulled ?? (full ? INTEIRA : saved);
  const resize = (h: number) => { save(fit(h)); if (full) set({ full: false }); };
  const drop = () => { grab.current = undefined; if (pulled !== undefined) resize(pulled); setPulled(undefined); };
  const set = (p: Partial<LousaState>) => onChange({ ...state, ...p });
  useHotkeys({ '/': () => input.current?.focus() }, open);
  const text = q.trim().replace(/^#/, ''), hit = matcher(q);
  const found = tasks.filter(i => hit({ issue: i.number, title: i.title }));
  const n = tasks.length;
  const take = useAction(api.takeToRefine);
  const novas = primeiras.flatMap(x => found.find(i => i.number === x) ?? []), outras = found.filter(i => !primeiras.includes(i.number));
  const kinds = primeiras.length ? KIND_IDS.filter(k => outras.some(i => kindOf(i) === k)) : KIND_IDS;
  return (
    <div ref={box} className={`lousa ${open ? 'aberta' : ''} ${full ? 'inteira' : ''} ${pulled !== undefined ? 'puxando' : ''}`}>
      <button type="button" className="lousa-f" data-tour={tour} aria-expanded={open} aria-controls="lousa" onClick={() => onChange(open ? LOUSA_FECHADA : { ...LOUSA_FECHADA, open: true })}>
        <span className="lousa-n">Backlog<b>{hits === undefined ? n : `${hits} de ${n}`}</b></span>
        <span className="lousa-p">{primeiras.length > 0 ? 'As primeiras tarefas do projeto estão aqui.' : n ? tasks.map(i => i.title).join(' · ') : 'Nada esperando para começar'}</span>
        <span className="lousa-a">{open ? 'Recolher o quadro' : 'Abrir o quadro'}<span className="chev"><Icon name="down" size={14} stroke={2} /></span></span>
      </button>
      <div className="lousa-c" id="lousa" role="region" aria-label="Quadro do backlog" inert={!open} aria-hidden={!open} style={open ? { height } : undefined}>
        <div className="quadro-b">
          <div className="quadro-t">
            <div className="busca-b" role="search">
              <Icon name="search" size={13} stroke={2.2} />
              <input ref={input} type="text" aria-label="Buscar no backlog" placeholder="Buscar no backlog" value={q} onChange={e => set({ q: e.target.value })}
                onKeyDown={e => { if (e.key === 'Escape') { set({ q: '' }); e.currentTarget.blur(); } }} />
              {q ? <button type="button" aria-label="Limpar a busca do backlog" onClick={() => { set({ q: '' }); input.current?.focus(); }}><Icon name="x" size={12} stroke={2.2} /></button> : <span aria-hidden="true"><Kbd>/</Kbd></span>}
            </div>
            <span className="achadas" role="status">{text && plural(found.length, 'encontrada', 'encontradas')}</span>
            <button type="button" className="ver-tudo" aria-pressed={full} onClick={() => set({ full: !full })}><Icon name={full ? 'encolher' : 'expandir'} size={12} stroke={2.2} />{full ? 'Ver menos' : 'Ver tudo'}</button>
          </div>
          {/* Rola pelo teclado mesmo quando não há nenhum cartão. */}
          <div className="quadro-c" tabIndex={open ? 0 : -1} role="group" aria-label="Tarefas do backlog">
            {primeiras.length > 0 && <section className="tipo das-sugestoes" aria-label="As primeiras tarefas">
              <h2>As primeiras tarefas<b>{novas.length}</b><span>Na ordem de fazer. Junte o PR de uma e atualize o seu clone antes de levar a próxima.</span></h2>
              <ErrorNote error={take.error} />
              <div className="cartoes">
                {novas.map(i => <div key={i.number} className={`cartao-n ${i.number === primeiras[0] ? 'primeira' : ''}`}><Cartao issue={i} waits={waits(i.number)} /><button type="button" aria-label={`Levar a #${i.number} para o Refinar`} disabled={take.isPending || waits(i.number).length > 0} onClick={() => take.mutate([[i.number]], { onSuccess: () => onTaken?.(i.number) })}>Levar para o Refinar</button></div>)}
                {!novas.length && <p>Nada aqui com essa busca</p>}
              </div>
            </section>}
            {kinds.map(k => {
              const list = outras.filter(i => kindOf(i) === k);
              return (
                <section key={k} className={`tipo ${k}`} aria-label={KINDS[k].many}>
                  <h2>{KINDS[k].many}<b>{list.length}</b></h2>
                  <div className="cartoes">
                    {list.map(i => <Cartao key={i.number} issue={i} waits={waits(i.number)} />)}
                    {!list.length && <p>{text ? 'Nada aqui com essa busca' : 'Nada aqui por enquanto'}</p>}
                  </div>
                </section>
              );
            })}
          </div>
          <div className="canaleta" aria-hidden="true"><i /><i /><i /></div>
        </div>
        <div className="puxa" role="separator" aria-orientation="horizontal" aria-label="Altura do quadro" aria-controls="lousa" tabIndex={open ? 0 : -1} title="Arraste para mudar a altura. Dois cliques voltam ao normal."
          aria-valuemin={MENOR} aria-valuemax={room()} aria-valuenow={fit(height)}
          onPointerDown={e => { if (e.button) return; e.currentTarget.setPointerCapture?.(e.pointerId); grab.current = { y: e.clientY, from: fit(height) }; }}
          onPointerMove={e => { const g = grab.current; if (g && (pulled !== undefined || Math.abs(e.clientY - g.y) > 2)) setPulled(fit(g.from + e.clientY - g.y)); }}
          onPointerUp={drop} onPointerCancel={drop} onDoubleClick={() => resize(ALTURA)}
          onKeyDown={e => {
            const to = { ArrowDown: fit(height) + PASSO, ArrowUp: fit(height) - PASSO, Home: MENOR, End: room() }[e.key];
            if (to !== undefined) { e.preventDefault(); resize(to); }
          }} />
      </div>
    </div>
  );
}

function Cartao({ issue: i, waits }: { issue: Issue; waits: number[] }) {
  const [params] = useSearchParams();
  const to = new URLSearchParams(params);
  to.set('tarefa', String(i.number));
  const notes = i.notes?.length ?? 0, files = refsOf(i).filter(r => r.file).length;
  const foot = [notes > 0 && plural(notes, 'nota', 'notas'), files > 0 && plural(files, 'anexo', 'anexos')].filter(Boolean);
  return (
    <Link className="cartao" to={{ search: `?${to}` }} data-cartao={i.number}>
      <span className="cartao-h"><span className="mono">#{i.number}</span><span>{ago(i.createdAt)}</span></span>
      <span className="cartao-t">{i.title}</span>
      <span className="cartao-r">{waits.length > 0 && <b className="dep"><Icon name="lock" size={11} />{esperaPor(waits)}</b>}{foot.length ? foot.map(f => <b key={String(f)}>{f}</b>) : <span>{i.body.trim() ? 'com descrição' : 'só o título'}</span>}</span>
    </Link>
  );
}

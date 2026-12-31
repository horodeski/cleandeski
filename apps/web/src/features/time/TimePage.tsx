import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { HarnessView, RoleId, Settings, Skip } from '@cleandeski/shared';
import { api } from '../../api/client';
import { useAction, useAppState, useOverview } from '../../api/hooks';
import { Shell } from '../../app/Shell';
import { ErrorNote, Hero } from '../../ui/kit';
import { Rulers } from '../portas/Quadro';
import { lessMotion } from '../../lib/motion';
import { roleNow } from '../portas/now';
import { Explicacao } from './Explicacao';
import { PAPEL, PODE_ED, modelo, pacote, type Folha } from './papeis';

const usd = (n: number) => `US$ ${n.toFixed(2).replace('.', ',')}`;
type Role = HarnessView['roles'][number];

/**
 * Time: os quatro agentes como o harness os monta neste projeto, e o que você pode mudar em cada um.
 * Dá para ligar e desligar, trocar o modelo e tirar o que é opcional. O que define o papel fica fixo,
 * e push, rede e apagar nunca são liberados. A explicação fica atrás do "?".
 */
export function TimePage() {
  const { data: h, isError } = useQuery({ queryKey: ['harness'], queryFn: api.harness });
  const { data: s } = useAppState();
  const { data: o } = useOverview();
  const save = useAction(api.settings);
  const [ajuda, setAjuda] = useState(false);
  const [saindo, setSaindo] = useState(false);
  const [lendo, setLendo] = useState<Folha | null>(null);
  const [salvo, setSalvo] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const fechar = () => { setAjuda(false); setSaindo(true); setTimeout(() => setSaindo(false), lessMotion() ? 0 : 650); };
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key !== 'Escape') return; if (lendo) setLendo(null); else if (ajuda) fechar(); };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });
  useEffect(() => () => clearTimeout(timer.current), []);

  const guardar = (patch: Partial<Settings>) => save.mutate([patch], {
    onSuccess: () => { setSalvo(true); clearTimeout(timer.current); timer.current = setTimeout(() => setSalvo(false), 1600); },
  });
  const mudar = (r: Role, patch: Partial<{ enabled: boolean; model: 'big' | 'fast'; skip: Skip[] }>) => {
    if (!s) return;
    const atual = { enabled: r.enabled, model: r.model, skip: r.skip };
    guardar({ roles: { ...s.settings.roles, [r.role]: { ...atual, ...patch } } });
  };

  return (
    <Shell crumbs={['Configurações', 'Time']} bare hero={<Hero title="Time" sub="Os quatro agentes: o que cada um recebe, pode fazer e entrega" />}>
      <section className="mat desk hz-base" aria-label="Time">
        <Rulers />
        <div className={`hz-vista ${ajuda ? 'longe' : ''}`} inert={ajuda || Boolean(lendo)}>
          <div className="hz-topo">
            <span className="hz-rotulo">O time de {h?.repo ?? 'seu projeto'}</span>
            <span className="hz-salvo" aria-live="polite">{salvo ? 'Salvo' : ''}</span>
            <button className="hz-q" onClick={() => setAjuda(true)} aria-haspopup="dialog"><span aria-hidden="true">?</span>Como o harness cuida do time</button>
          </div>
          {isError && <p className="hz-erro" role="alert">Não consegui ler o time agora. Tente de novo em instantes.</p>}
          <ErrorNote error={save.error} />
          {h && (
            <div className="hz-quatro">
              {h.roles.map(r => <Agente key={r.role} h={h} r={r} agora={s ? roleNow(r.role, s, o?.doors ?? []) : ''} mudar={p => mudar(r, p)} abrir={setLendo} ocupado={save.isPending} />)}
            </div>
          )}
          {h && <Regua h={h} />}
          {s && (
            <section className="hz-regua hz-regras" aria-label="Regras do time">
              <h3>Regras do time</h3>
              <div><small>Tarefas ao mesmo tempo</small>
                <input type="number" min={1} max={10} aria-label="Tarefas ao mesmo tempo" value={s.settings.capacity} onChange={e => guardar({ capacity: Number(e.target.value) })} />
              </div>
              <Metas metas={s.settings.goals} guardar={goals => guardar({ goals })} />
            </section>
          )}
        </div>
        {(ajuda || saindo) && <Explicacao aberta={ajuda} fechar={fechar} abrir={setLendo} h={h} />}
        {lendo && <Leitura folha={lendo} fechar={() => setLendo(null)} />}
      </section>
    </Shell>
  );
}

function Agente({ h, r, agora, mudar, abrir, ocupado }: { h: HarnessView; r: Role; agora: string; mudar: (p: Partial<{ enabled: boolean; model: 'big' | 'fast'; skip: Skip[] }>) => void; abrir: (f: Folha) => void; ocupado: boolean }) {
  const p = PAPEL[r.role];
  const tira = (k: Skip) => mudar({ skip: r.skip.includes(k) ? r.skip.filter(x => x !== k) : [...r.skip, k] });
  const fixo = r.role === 'dv';
  return (
    <article className={`hz-ag ${r.enabled ? '' : 'off'}`} aria-label={p.nome} data-testid={`papel-${r.role}`}>
      <div className="hz-ag-h">
        <span className={`hz-chip ${r.role}`}>{p.ab}</span><b>{p.nome}</b>
        <button className={`hz-sw ${r.enabled ? 'on' : ''}`} role="switch" aria-checked={r.enabled} aria-label={`Ligar ${p.nome}`}
          disabled={fixo || ocupado} title={fixo ? 'O Dev não desliga: sem ele, nada é construído.' : undefined} onClick={() => mudar({ enabled: !r.enabled })}><i /></button>
      </div>
      <div className="hz-corpo" inert={!r.enabled}>
        <p className="hz-agora"><small>Agora</small> <span>{agora}</span></p>
        <div className="hz-seg" role="radiogroup" aria-label={`Modelo do ${p.nome}`}>
          {(['big', 'fast'] as const).map(m => (
            <button key={m} role="radio" aria-checked={r.model === m} className={r.model === m ? 'on' : ''} disabled={ocupado} onClick={() => r.model !== m && mudar({ model: m })}>
              <b>{m === 'big' ? 'Grande' : 'Rápido'}</b><small>{modelo(h.models[m])}</small>
            </button>
          ))}
        </div>
        <h4>Recebe</h4>
        <ul className="hz-ed">
          {pacote(h, r.role).map(f => {
            const k = f.skip, pode = k && r.skippable.includes(k), off = Boolean(k && r.skip.includes(k));
            const marca = !k ? 'fixo' : f.vazio ? 'vazio' : off ? 'off' : '';
            return (
              <li key={f.t} className={marca}>
                <Caixa nome={f.t} ligado={!f.vazio && !off} fixo={!pode || f.vazio} ocupado={ocupado} onClick={() => k && tira(k)}
                  nota={!k ? 'sempre vai' : f.vazio ? f.d : off ? 'não entra' : f.d} />
                {!f.vazio && f.texto.length > 0 && <button className="hz-ler" onClick={() => abrir(f)} aria-label={`Ler ${f.t}`}>ler</button>}
              </li>
            );
          })}
        </ul>
        <h4>Pode</h4>
        <ul className="hz-ed">
          {PODE_ED[r.role].map(x => {
            const off = Boolean(x.skip && r.skip.includes(x.skip)), fixoX = !x.skip || !r.skippable.includes(x.skip);
            return (
              <li key={x.t} className={fixoX ? 'fixo' : off ? 'off' : ''}>
                <Caixa nome={x.t} ligado={!off} fixo={fixoX} ocupado={ocupado} onClick={() => x.skip && tira(x.skip)} nota={fixoX ? x.porque : off ? x.sem : ''} />
              </li>
            );
          })}
        </ul>
        <h4>Entrega</h4><p>{p.entrega.join(' · ')}</p>
      </div>
      <div className="hz-ag-pe"><b className={p.porta ? 'porta' : ''}>{p.para}</b><small>{r.desk ? 'Trabalha na pasta da tarefa' : 'Não usa pasta própria'}</small></div>
    </article>
  );
}

/** Uma caixa de marcar. A fixa mostra um cadeado e não muda. */
function Caixa({ nome, ligado, fixo, ocupado, nota, onClick }: { nome: string; ligado: boolean; fixo: boolean; ocupado: boolean; nota: string; onClick: () => void }) {
  return (
    <button className="hz-ck" role="checkbox" aria-checked={ligado} aria-disabled={fixo || undefined} aria-label={nome}
      aria-description={nota || undefined} onClick={() => { if (!fixo && !ocupado) onClick(); }}>
      <i aria-hidden="true">{fixo ? <Cadeado /> : ligado ? '✓' : ''}</i><span>{nome}</span>{nota && <small>{nota}</small>}
    </button>
  );
}

const Cadeado = () => (
  <svg viewBox="0 0 12 12" width="11" height="11" aria-hidden="true"><rect x="2" y="5.2" width="8" height="5.8" rx="1.2" fill="currentColor" /><path d="M4 5.2V3.8a2 2 0 0 1 4 0v1.4" fill="none" stroke="currentColor" strokeWidth="1.3" /></svg>
);

function Regua({ h }: { h: HarnessView }) {
  const pct = h.limitUsd > 0 ? Math.min(100, Math.round((h.spentUsd / h.limitUsd) * 100)) : 0;
  return (
    <section className="hz-regua" aria-label="Para os quatro">
      <h3>Para os quatro</h3>
      <div><small>Gasto de hoje</small><span className="hz-gasto" aria-hidden="true"><i style={{ width: `${pct}%` }} /></span><span className="mono">{usd(h.spentUsd)} de {usd(h.limitUsd)}</span></div>
      <div><small>Nunca, para nenhum · fica com você</small><span className="hz-cmds">{h.blocked.map(b => <code key={b}>{b}</code>)}</span></div>
      <div><small>Cada tarefa, uma pasta</small><span className="mono">{h.worktrees}/…</span></div>
      <div><small>A resposta</small><span>Só passa no formato combinado</span></div>
    </section>
  );
}

function Metas({ metas, guardar }: { metas: string[]; guardar: (m: string[]) => void }) {
  const [nova, setNova] = useState('');
  return (
    <div className="hz-metas"><small>Suas metas · o PO usa para refinar</small>
      <ul>{metas.map(g => <li key={g}><span>{g}</span><button onClick={() => guardar(metas.filter(x => x !== g))} aria-label={`Remover ${g}`}>Remover</button></li>)}</ul>
      <form onSubmit={e => { e.preventDefault(); if (nova.trim()) { guardar([...metas, nova.trim()]); setNova(''); } }}>
        <input type="text" aria-label="Nova meta" placeholder="Nova meta, ex.: Performance" value={nova} onChange={e => setNova(e.target.value)} />
        <button type="submit">Adicionar</button>
      </form>
    </div>
  );
}

/** Uma folha do pacote, aberta por cima da base. */
export function Leitura({ folha, fechar }: { folha: Folha; fechar: () => void }) {
  return (
    <div className="hz-abre" onClick={fechar}>
      <div className="hz-abre-folha" role="dialog" aria-modal="true" aria-labelledby="hz-lido" onClick={e => e.stopPropagation()}>
        <div className="hz-canhoto"><b id="hz-lido">{folha.t}</b><span>De onde vem: {folha.src}</span><button className="hz-fechar" onClick={fechar} autoFocus>Fechar</button></div>
        <div className="hz-abre-corpo">{folha.texto.map((t, i) => <p key={i}>{t}</p>)}{folha.nota && <p className="hz-nota">{folha.nota}</p>}</div>
      </div>
    </div>
  );
}

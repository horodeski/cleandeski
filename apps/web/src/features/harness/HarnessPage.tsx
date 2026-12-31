import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { HarnessView } from '@cleandeski/shared';
import { api } from '../../api/client';
import { Shell } from '../../app/Shell';
import { Hero } from '../../ui/kit';
import { Rulers } from '../portas/Quadro';
import { lessMotion } from '../../lib/motion';
import { Explicacao } from './Explicacao';
import { PAPEL, PODE, modelo, pacote, type Folha } from './papeis';

const usd = (n: number) => `US$ ${n.toFixed(2).replace('.', ',')}`;

/**
 * A tela Harness: o programa entre você e o modelo, como está montado neste projeto. Só leitura.
 * Abre no harness em si. A explicação fica atrás do "?", e entra animada por cima da base.
 */
export function HarnessPage() {
  const { data: h, isError } = useQuery({ queryKey: ['harness'], queryFn: api.harness });
  const [ajuda, setAjuda] = useState(false);
  const [saindo, setSaindo] = useState(false);
  const [lendo, setLendo] = useState<Folha | null>(null);

  const fechar = () => { setAjuda(false); setSaindo(true); setTimeout(() => setSaindo(false), lessMotion() ? 0 : 650); };
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key !== 'Escape') return; if (lendo) setLendo(null); else if (ajuda) fechar(); };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });

  return (
    <Shell crumbs={['Configurações', 'Harness']} bare hero={<Hero title="Harness" sub="O que acontece entre a sua ideia e o modelo" />}>
      <section className="mat desk hz-base" aria-label="Harness">
        <Rulers />
        <div className={`hz-vista ${ajuda ? 'longe' : ''}`} inert={ajuda || Boolean(lendo)}>
          <div className="hz-topo">
            <span className="hz-rotulo">O harness de {h?.repo ?? 'seu projeto'}</span>
            <button className="hz-q" onClick={() => setAjuda(true)} aria-haspopup="dialog"><span aria-hidden="true">?</span>Não sabe o que é o harness? Veja como funciona</button>
          </div>
          {isError && <p className="hz-erro" role="alert">Não consegui ler o harness agora. Tente de novo em instantes.</p>}
          {h && <Quatro h={h} abrir={setLendo} />}
          {h && <Regua h={h} />}
        </div>
        {(ajuda || saindo) && <Explicacao aberta={ajuda} fechar={fechar} abrir={setLendo} h={h} />}
        {lendo && <Leitura folha={lendo} fechar={() => setLendo(null)} />}
      </section>
    </Shell>
  );
}

function Quatro({ h, abrir }: { h: HarnessView; abrir: (f: Folha) => void }) {
  return (
    <div className="hz-quatro">
      {h.roles.map(r => {
        const p = PAPEL[r.role];
        return (
          <article key={r.role} className={`hz-ag ${r.enabled ? '' : 'off'}`} aria-label={p.nome}>
            <div className="hz-ag-h"><span className={`hz-chip ${r.role}`}>{p.ab}</span><b>{p.nome}</b>{!r.enabled && <small>desligado</small>}</div>
            <div className="hz-ag-m"><span className="mono">{modelo(r.modelName)}</span><small>{r.model === 'big' ? 'modelo grande' : 'modelo rápido'}</small></div>
            <h4>Recebe</h4>
            <ul className="hz-recebe">
              {pacote(h, r.role).map(f => (
                <li key={f.t} className={f.vazio ? 'vazio' : ''}>
                  <button disabled={f.vazio} onClick={() => abrir(f)}><i /><span>{f.t}</span><small>{f.d}</small></button>
                </li>
              ))}
            </ul>
            <h4>Pode</h4><p>{PODE[r.mode]}</p>
            <h4>Entrega</h4><p>{p.entrega.join(' · ')}</p>
            <div className="hz-ag-pe"><b className={p.porta ? 'porta' : ''}>{p.para}</b><small>{r.desk ? 'Trabalha na pasta da tarefa' : 'Não usa pasta própria'}</small></div>
          </article>
        );
      })}
    </div>
  );
}

function Regua({ h }: { h: HarnessView }) {
  const pct = h.limitUsd > 0 ? Math.min(100, Math.round((h.spentUsd / h.limitUsd) * 100)) : 0;
  return (
    <section className="hz-regua" aria-label="Para os quatro">
      <h3>Para os quatro</h3>
      <div><small>Gasto de hoje</small><span className="hz-gasto" aria-hidden="true"><i style={{ width: `${pct}%` }} /></span><span className="mono">{usd(h.spentUsd)} de {usd(h.limitUsd)}</span></div>
      <div><small>Comandos bloqueados</small><span className="hz-cmds">{h.blocked.map(b => <code key={b}>{b}</code>)}</span></div>
      <div><small>Cada tarefa, uma pasta</small><span className="mono">{h.worktrees}/…</span></div>
      <div><small>A resposta</small><span>Só passa no formato combinado</span></div>
    </section>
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

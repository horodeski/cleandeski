import { useEffect, useState } from 'react';
import type { HarnessView, RoleId } from '@cleandeski/shared';
import { lessMotion } from '../../lib/motion';
import { CAMINHO, CICLO, EXEMPLO } from './exemplo';
import { PAPEL, PODE, modelo, pacote, type Folha } from './papeis';
const AB: Record<string, string> = { voce: 'você', po: 'PO', tl: 'TL', dv: 'Dev', qa: 'QA', pr: 'PR' };

/**
 * Como funciona o harness: o caminho de uma ideia de exemplo, com as portas, e o ciclo de cada agente.
 * Abre em círculo a partir do "?", e as partes chegam uma a uma.
 */
export function Explicacao({ aberta, fechar, abrir, h }: { aberta: boolean; fechar: () => void; abrir: (f: Folha) => void; h?: HarnessView }) {
  const [on, setOn] = useState(false);
  const [i, setI] = useState(1);
  const [voltou, setVoltou] = useState(false);
  const [ag, setAg] = useState<RoleId>('po');
  const [ph, setPh] = useState(0);
  const [tocando, setTocando] = useState(false);

  // Abre no quadro seguinte, para a animação começar do fechado.
  useEffect(() => { const t = requestAnimationFrame(() => setOn(aberta)); return () => cancelAnimationFrame(t); }, [aberta]);
  const passos = CICLO[ag].length * 4;
  const recomecar = () => { setPh(lessMotion() ? 99 : 0); setTocando(!lessMotion()); };
  useEffect(() => { const t = setTimeout(recomecar, lessMotion() ? 0 : 1400); return () => clearTimeout(t); }, [ag]);
  useEffect(() => {
    if (!tocando) return;
    if (ph >= passos) { setTocando(false); return; }
    const t = setTimeout(() => setPh(p => p + 1), 650);
    return () => clearTimeout(t);
  }, [tocando, ph, passos]);

  const ir = (k: number) => { setI(k); setVoltou(false); const c = CAMINHO[k]!; if (c.tipo === 'agente') setAg(c.id as RoleId); };
  const cur = CAMINHO[i]!, P = PAPEL[ag], r = h?.roles.find(x => x.role === ag);

  return (
    <div className={`hz-ajuda ${on ? 'on' : ''}`} role="dialog" aria-modal="true" aria-labelledby="hz-como"
      onKeyDown={e => { if (e.key === 'ArrowRight') ir(Math.min(CAMINHO.length - 1, i + 1)); if (e.key === 'ArrowLeft') ir(Math.max(0, i - 1)); }}>
      <div className="hz-topo"><span className="hz-rotulo" id="hz-como">Como funciona o harness</span><button className="hz-fechar" onClick={fechar}>Voltar ao harness</button></div>
      <p className="hz-oque"><b>Harness</b> é o programa entre você e o modelo de IA. Ele monta o pacote que o modelo recebe, executa as ferramentas que o modelo pede, aplica os limites, confere a resposta e para nas portas. Quem pensa é o modelo: o harness não reescreve a sua ideia.</p>

      <div className="hz-rotulo">O caminho da sua ideia <span className="hz-ex">exemplo</span></div>
      <div className="hz-caminho">
        <span className="hz-linha" aria-hidden="true" />
        <div className={`hz-folhinha ${cur.tipo === 'porta' ? 'parada' : ''}`} style={{ ['--i' as string]: i }} aria-hidden="true"><span>{EXEMPLO}</span></div>
        <ol className="hz-nos">
          {CAMINHO.map((c, k) => (
            <li key={c.id}>
              <button className={`hz-no ${c.tipo} ${c.id} ${k === i ? 'aqui' : ''} ${c.id === ag ? 'sel' : ''}`} aria-current={k === i ? 'step' : undefined}
                onClick={() => (c.tipo === 'agente' ? setAg(c.id as RoleId) : ir(k))}>
                <span className="o">{AB[c.id] ?? ''}</span><span className="lb">{c.nome}</span>
                <small>{c.tipo === 'porta' ? 'É com você' : c.tipo === 'agente' ? modelo(h?.roles.find(x => x.role === c.id)?.modelName ?? '') : ''}</small>
              </button>
            </li>
          ))}
        </ol>
        <span className={`hz-laco ${voltou || cur.id === 'construcao' ? 'on' : ''}`} aria-hidden="true"><em>Pedir ajustes: volta para o Dev</em></span>
      </div>
      <div className="hz-barra">
        <div className="hz-legenda" aria-live="polite">
          <b>{voltou ? 'Pedir ajustes · ' : ''}{cur.nome}</b>
          <span>{voltou ? 'Você pediu ajustes na Construção. A folha volta para o Dev, com os seus comentários, e passa pelo QA de novo.' : cur.texto}</span>
          {cur.def && !voltou && <small>{cur.def}</small>}
        </div>
        <button className="hz-bt" disabled={i === 0} onClick={() => ir(i - 1)}>← Voltar</button>
        {cur.id === 'construcao' && <button className="hz-bt porta" onClick={() => { setI(CAMINHO.findIndex(c => c.id === 'dv')); setVoltou(true); setAg('dv'); }}>Pedir ajustes</button>}
        <button className="hz-bt cheio" disabled={i === CAMINHO.length - 1} onClick={() => ir(i + 1)}>{cur.tipo === 'porta' ? 'Decidir e seguir →' : 'Avançar →'}</button>
      </div>

      <div className="hz-mesa">
        <div className="hz-macos">
          <h3 className="hz-h"><span className="n">a</span>O pacote que o {P.nome} recebe</h3>
          <p className="hz-def"><b>Pacote:</b> tudo o que o harness junta e manda para o modelo antes de ele começar. Clique numa folha para ler.</p>
          <div className="hz-maco">
            <span className="hz-clipe" aria-hidden="true" />
            {pacote(h, ag).map(f => <button key={f.t} className="hz-pk" disabled={f.vazio} onClick={() => abrir(f)}><b>{f.t}</b><small>De onde vem: {f.src}</small></button>)}
          </div>
        </div>
        <article className="hz-papel" aria-labelledby="hz-ag">
          <div className="hz-canhoto"><span className={`hz-chip ${ag}`}>{P.ab}</span><b id="hz-ag">{P.nome}</b><span>{r ? `${modelo(r.modelName)} · ${r.model === 'big' ? 'modelo grande' : 'modelo rápido'}` : ''}</span><span className={`hz-para ${P.porta ? '' : 'segue'}`}>{P.para}</span></div>
          <p className="hz-def hz-solto"><b>Modelo:</b> a IA que pensa e escreve. Esses são os padrões, e dá para trocar.</p>
          <section className="hz-parte">
            <h3 className="hz-h"><span className="n">b</span>O ciclo <span className="hz-ex">exemplo</span></h3>
            <p className="hz-def"><b>Ferramenta:</b> uma ação que o modelo pede, como ler um arquivo ou rodar um comando. Quem executa é o harness.</p>
            <ol className="hz-ciclo">
              {CICLO[ag].map((c, k) => {
                const n = Math.max(0, Math.min(4, ph - k * 4));
                return (
                  <li key={k} className={`ph${n} ${n > 0 && n < 4 ? 'agora' : ''}`}>
                    <span className="k">{String(k + 1).padStart(2, '0')}</span><span>{c.pede}</span><span className="ar" aria-hidden="true">→</span><span>{c.confere}</span>
                    <span className={`hz-carimbo ${c.ok ? 'ok' : 'no'}`}>{c.ok ? 'Executa' : 'Recusa'}</span><span>{c.devolve}</span>
                  </li>
                );
              })}
            </ol>
            <div className="hz-ciclo-pe">
              <button onClick={() => ph < passos && setTocando(t => !t)}>{tocando ? 'Pausar' : ph >= passos ? 'Terminou' : 'Continuar'}</button>
              <button onClick={recomecar}>Ver de novo</button>
              <span>Depois de cada resultado, o modelo pede a próxima, até entregar.</span>
            </div>
          </section>
          <section className="hz-parte">
            <h3 className="hz-h"><span className="n">c</span>O que pode</h3>
            <p className="hz-texto">{r ? PODE[r.mode] : ''}</p>
          </section>
          <section className="hz-parte">
            <h3 className="hz-h"><span className="n">d</span>O que entrega e para onde vai</h3>
            <p className="hz-texto">{P.entrega.join(' · ')}</p>
            <div className="hz-vai">Vai para <b className={P.porta ? 'porta' : ''}>{P.para.replace(/^Para em /, '').replace(/^Segue direto para o /, '')}{P.porta ? ' · é com você' : ' · sem porta no meio'}</b></div>
          </section>
        </article>
      </div>
    </div>
  );
}

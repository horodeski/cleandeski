import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import type { RoleId } from '@cleandeski/shared';
import { Rail, TourButton } from '../../app/Shell';
import { Avatar, Button } from '../../ui/kit';
import { useHotkeys } from '../../lib/useHotkeys';
import { zoomIn, zoomOut } from '../../lib/motion';
import { useStored } from '../../lib/useStored';
import type { View } from '../portas/Busca';
import { Pastas } from '../portas/Pastas';
import { Quadro } from '../portas/Quadro';
import { Capa } from './Capa';

/** Quem chega da folha anterior manda isto: a folha nova entra deslizando, e não crescendo da Mesa. */
export const FROM_REFINAR = { from: 'refinar' };

/** O clique caiu na mesa em volta da folha, e não no papel nem num botão. */
const onDesk = (e: MouseEvent) => e.target === e.currentTarget || (e.target as Element).matches('.folha-bg, .folha-head, .stage, .stage-in');

/** Uma folha já decidida, que continua na mesa atrás da que está em andamento. `label` diz o que o clique nela faz. */
export interface Atras { id: string; label: string; node: ReactNode }
/** A folha em andamento, a última da pilha. */
export const FRENTE = 'frente';

interface Props {
  issue: number;
  crumb: string;
  title: string;
  /** Pode depender de qual folha está aberta, e trocar de folha. */
  sub: ReactNode | ((open: string, go: (id: string) => void) => ReactNode);
  actions?: ReactNode;
  /** As folhas das etapas anteriores, da mais antiga para a mais nova. Um clique traz qualquer uma para a frente. */
  behind?: Atras[];
  /** O que o clique na folha em andamento faz, quando ela está de lado. */
  back?: string;
  /** Com qual folha aberta a tela começa. */
  start?: string;
  /** A folha já tem botões demais: volta-se pelo caminho no topo, pelo Esc ou clicando na mesa. */
  noBack?: boolean;
  /** Uma folha com a decisão numa margem ao lado do texto: precisa de mais largura. */
  larga?: boolean;
  /** A folha foi decidida e está saindo da mesa. */
  leaving?: boolean;
  children: ReactNode;
}

/** Uma folha aberta: ela cresce da Mesa (ou da Lista), que continua atrás, desfocada. */
export function FolhaShell({ issue, crumb, title, sub, actions, behind = [], back: backLabel = 'Voltar ao plano', start = FRENTE, noBack, larga, leaving, children }: Props) {
  const nav = useNavigate();
  const slid = (useLocation().state as { from?: string } | null)?.from === FROM_REFINAR.from;
  // A folha abre por cima da vista em que a pessoa estava, e volta para ela.
  const [view] = useStored<View>('vista', 'mesa');
  const front = useRef<HTMLDivElement>(null);
  const [wanted, setWanted] = useState(start);
  // Depois da primeira troca, as folhas só andam de um lugar para o outro: a entrada não se repete.
  const [moved, setMoved] = useState(false);
  const sheets: Atras[] = [...behind, { id: FRENTE, label: backLabel, node: children }];
  const last = sheets.length - 1;
  const found = sheets.findIndex(x => x.id === wanted);
  const at = found < 0 ? last : found;
  const go = (id: string) => { setMoved(true); setWanted(id); };
  useEffect(() => { setWanted(start); }, [start]);
  const [closing, setClosing] = useState(false);
  useLayoutEffect(() => { if (!slid && front.current) zoomIn(front.current, issue); }, [issue]); // eslint-disable-line react-hooks/exhaustive-deps
  const close = () => { if (closing) return; setClosing(true); zoomOut(front.current, issue, () => nav('/')); };
  const back = () => (at < last ? go(FRENTE) : close());
  useHotkeys({ n: () => nav('/nova'), escape: back });
  // Só vale se o clique também começou na mesa: selecionar um texto e soltar fora do papel não fecha.
  const pressed = useRef(false);
  const clickDesk = (e: MouseEvent) => {
    if (!pressed.current || !onDesk(e)) return;
    // Um texto que ainda não foi mandado se perderia: em vez de fechar, volta para ele.
    const unsaved = at === last && front.current?.querySelector<HTMLElement>('[data-unsaved="true"]');
    if (unsaved) unsaved.focus(); else back();
  };
  return (
    <div className="app">
      <Rail />
      <main className={`main folha-main ${larga ? 'larga' : ''} ${closing ? 'closing' : ''}`} onMouseDown={e => { pressed.current = onDesk(e); }} onClick={clickDesk}>
        <div className="folha-bg"><Quadro still>{view === 'lista' ? <Pastas q="" /> : undefined}</Quadro></div>
        <header className="folha-head">
          <div className="top-l">
            <div className="crumbs"><Link to="/">Mesa</Link><span aria-hidden="true">/</span><span>{crumb}</span></div>
            <div className="hero"><div><h1>{title}</h1><p>{typeof sub === 'function' ? sub(sheets[at]?.id ?? FRENTE, go) : sub}</p></div></div>
          </div>
          <div className="tools"><TourButton />{!noBack && <Button onClick={close} title="Atalho: Esc">{view === 'lista' ? 'Voltar à lista' : 'Voltar à mesa'}</Button>}{actions}</div>
        </header>
        <div className={`stage ${slid && !moved ? 'slid' : ''}`}>
          {sheets.map((x, i) => {
            const d = i - at;
            const place = d === 0 ? `stage-front ${at < last ? 'pulled' : ''} ${leaving ? 'leaving' : ''}` : `${d < 0 ? 'stage-back' : 'stage-ahead'} ${Math.abs(d) > 1 ? 'far' : ''}`;
            return (
              <div key={x.id} className={place} ref={d === 0 ? front : undefined}>
                <div className="stage-in" inert={d !== 0 || leaving}>{x.node}</div>
                {d !== 0 && !leaving && <Capa label={x.label} onOpen={() => go(x.id)} />}
              </div>
            );
          })}
        </div>
      </main>
    </div>
  );
}

/** O papel: o canhoto das perguntas no alto, o texto no meio e um rodapé que não rola. */
export function Papel({ stub, children, foot, tour, busy }: { stub?: ReactNode; children: ReactNode; foot: ReactNode; tour?: string; busy?: boolean }) {
  return <article className="papel" aria-busy={busy} data-tour={tour}><div className="papel-b">{stub}{children}</div><footer className="papel-f">{foot}</footer></article>;
}
export const Parte = ({ title, hint, children }: { title?: string; hint?: string; children: ReactNode }) => (
  <section className="parte">{title && <h3>{title}{hint && <span>{hint}</span>}</h3>}{children}</section>
);
export const Celula = ({ k, children }: { k: string; children: ReactNode }) => <span className="celula">{k}<b>{children}</b></span>;
export const Canhoto = ({ role, title, open, status, tour, children }: { role: RoleId; title: string; open: number; status?: string; tour?: string; children: ReactNode }) => (
  <section className="stub" data-tour={tour}><h3><Avatar role={role} size={20} />{title}<span>{status ? status : open ? `${open} ${open === 1 ? 'aberta' : 'abertas'}` : 'todas respondidas'}</span></h3>{children}</section>
);
/** O agente ainda está escrevendo a folha: mostra o que ele já fez. */
export function Escrevendo({ note, log, children }: { note: string; log: Array<{ text: string }>; children?: ReactNode }) {
  return (
    <div className="escrevendo">
      <span className="saving" role="status"><i className="spin" />{note}</span>
      <ol>{log.map((l, i) => <li key={i}>{l.text}</li>)}</ol>
      <div className="linhas" aria-hidden="true"><i /><i /><i /><i /></div>
      {children}
    </div>
  );
}
/** Faltam respostas, ou está pronta. */
export const faltam = (n: number, ready: string) => <b>{n ? `${n === 1 ? 'Falta 1 resposta sua' : `Faltam ${n} respostas suas`}.` : ready}</b>;

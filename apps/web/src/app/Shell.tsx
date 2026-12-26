import { useState, type PointerEvent, type ReactNode } from 'react';
import { NavLink, Link, useNavigate } from 'react-router-dom';
import { ROLE_INFO, type RoleId } from '@cleandeski/shared';
import { useOverview } from '../api/hooks';
import { Icon } from '../ui/icons';
import { Avatar, Button, Kbd, Pill } from '../ui/kit';
import { Popover } from '../ui/Popover';
import { useFocus } from '../lib/focus';
import { useHotkeys } from '../lib/useHotkeys';
import { useAvisos, type Aviso } from '../lib/avisos';
import { UsageMenu } from '../features/consumo/UsageMenu';
import { useTour } from '../features/tour/TourProvider';

const RAIL = [
  { to: '/', icon: 'bench', label: 'Mesa', end: true },
  { to: '/documentacao', icon: 'book', label: 'Documentação' },
];
const CONFIG = [
  { to: '/conectar', icon: 'branch', label: 'Projeto' },
  { to: '/padroes', icon: 'rules', label: 'Padrões' },
  { to: '/time', icon: 'people', label: 'Time' },
];

/** Cada tela monta o próprio Shell. Guardar aqui evita que a barra feche e abra de novo quando você clica num item. */
let railOpen = false;

/** A barra lateral: só ícones, e abre por cima da tela com o mouse ou com o Tab. */
function Rail() {
  const { data } = useOverview();
  const tour = useTour();
  const [open, setOpen] = useState(railOpen);
  // No toque não há "passar por cima": o ícone já leva direto.
  const hover = (on: boolean) => (e: PointerEvent) => { if (e.pointerType !== 'touch') { railOpen = on; setOpen(on); } };
  const item = (r: { to: string; icon: string; label: string; end?: boolean }) => (
    <NavLink key={r.to} to={r.to} end={r.end} className={({ isActive }) => (isActive ? 'active' : '')}><Icon name={r.icon} size={17} /><span className="lbl">{r.label}</span></NavLink>
  );
  const status = data?.agents === 'claude' ? 'Claude conectado' : 'Modo de exemplo';
  return (
    <nav className="rail" aria-label="Navegação" data-tour="rail">
      <div className={`rail-panel${open ? ' open' : ''}`} onPointerEnter={hover(true)} onPointerLeave={hover(false)}>
        <span className="brand">
          <span className="logo" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M2 18 8.5 8l4 6 2.5-4 7 8z" /></svg></span>
          <b className="lbl">Cleandeski</b>
        </span>
        {RAIL.map(item)}
        <span className="rail-h lbl">Configurações</span>
        {CONFIG.map(item)}
        <button type="button" data-tour="tour-button" onClick={tour.startForPage}><Icon name="sparkle" size={17} /><span className="lbl">Tour desta tela</span><span className="lbl key" aria-hidden="true"><Kbd>?</Kbd></span></button>
        {data && <span className="me">
          <span className="face" aria-hidden="true">{data.repo.slice(0, 2).toUpperCase()}</span>
          <span className="lbl who">
            <span className="st"><i className="dot" style={{ background: data.agents === 'claude' ? '#4ade80' : '#fbbf24' }} />{status}</span>
            <span className="faint" title={data.repo}>{data.repo}</span>
          </span>
        </span>}
      </div>
    </nav>
  );
}

/** Para onde cada porta leva. Planos e Construção abrem a lista; o detalhe fica a um clique dela. */
export function doorHref(n: number, firstIssue?: number) {
  if (n === 1) return firstIssue ? `/backlog/${firstIssue}` : '/backlog';
  return n === 2 ? '/planos' : '/construcao';
}

/** As etapas do topo: uma por porta. O Dev e o QA dividem a Construção. */
export type Stage = 1 | 2 | 3;
export const STAGES: { id: Stage; label: string; icon: string; role: RoleId }[] = [
  { id: 1, label: 'Backlog', icon: 'list', role: 'po' },
  { id: 2, label: 'Planos', icon: 'check', role: 'tl' },
  { id: 3, label: 'Construção', icon: 'branch', role: 'dv' },
];
export const stageCrumb = (id: Stage) => `Porta ${id} · ${STAGES.find(x => x.id === id)!.label}`;

export function DoorTabs({ active }: { active?: Stage }) {
  const { data } = useOverview();
  return (
    <nav aria-label="Etapas" data-tour="door-tabs">
      {STAGES.map(({ id, label, icon, role }) => {
        const d = data?.doors.find(x => x.n === id);
        return <Link key={id} to={doorHref(id, d?.items[0]?.issue)} className={active === id ? 'active' : ''}><Icon name={icon} size={14} /><span>{label} · {d?.count ?? 0}</span> <span className="faint">{ROLE_INFO[role].name}</span></Link>;
      })}
    </nav>
  );
}

const AVISOS = 5;

/** O sino: o que deu erro e o que espera você. No foco, só um erro acende. */
function Bell() {
  const { data } = useOverview();
  const { focusing } = useFocus();
  const { avisos, clear } = useAvisos(data);
  const error = avisos.some(a => a.kind === 'error');
  const lit = error || (!focusing && avisos.length > 0);
  return (
    <Popover label={error ? 'Avisos: há um erro' : lit ? 'Avisos: algo espera você' : 'Avisos'} className="btn icon-btn" trigger={<><Icon name="bell" size={16} />{lit && <i className="bell-dot" style={{ background: error ? '#f87171' : '#fbbf24' }} />}</>}>
      {close => <BellMenu avisos={avisos} clear={clear} close={close} />}
    </Popover>
  );
}

/** Mostra os primeiros avisos; o resto fica em "Ver mais", que recolhe ao fechar o sino. */
function BellMenu({ avisos, clear, close }: { avisos: Aviso[]; clear: () => void; close: () => void }) {
  const nav = useNavigate();
  const [all, setAll] = useState(false);
  const go = (to: string) => { close(); nav(to); };
  if (!avisos.length) return <div className="menu"><p className="faint">Nenhum aviso agora.</p></div>;
  const hidden = all ? 0 : Math.max(0, avisos.length - AVISOS);
  return (
    <div className="menu">
      <div className="menu-h"><span className="faint">Avisos</span><Button onClick={clear}>Limpar</Button></div>
      <div className="menu menu-scroll">
        {(all ? avisos : avisos.slice(0, AVISOS)).map(a => a.kind === 'error'
          ? <button type="button" key={`e${a.run.issue}`} onClick={() => go(`/issue/${a.run.issue}?aba=andamento`)}><Pill tone="r">erro</Pill><span>#{a.run.issue} · {a.run.note}</span></button>
          : <button type="button" key={`p${a.door.n}`} onClick={() => go(doorHref(a.door.n, a.door.items[0]?.issue))}><Avatar role={a.door.role} size={22} /><span>{a.door.count} {a.door.title}</span></button>)}
      </div>
      {hidden > 0 && <button type="button" className="faint" onClick={() => setAll(true)}>Ver mais {hidden}</button>}
    </div>
  );
}

export function Shell({ crumbs, tabs, right, children }: { crumbs: string[]; tabs?: ReactNode; right?: ReactNode; children: ReactNode }) {
  const nav = useNavigate();
  // Sem tarefa não há fluxo: criar uma fica à mão em toda tela.
  const newTask = () => nav('/backlog?nova=1');
  useHotkeys({ n: newTask });
  return (
    <div className="app">
      <div className="frame">
        <Rail />
        <div className="main">
          <header className="top">
            <button type="button" className="btn icon-btn" aria-label="Tela anterior" title="Tela anterior" onClick={() => nav(-1)}><Icon name="back" size={14} /></button>
            <button type="button" className="fwd" aria-label="Próxima tela" title="Próxima tela" onClick={() => nav(1)}><Icon name="fwd" size={14} /></button>
            <div className="crumbs">{crumbs.map((c, i) => <span key={c} style={{ display: 'contents' }}>{i > 0 && <Icon name="fwd" size={13} />}{i === crumbs.length - 1 ? <b>{c}</b> : <span>{c}</span>}</span>)}</div>
            <span className="spacer" />
            <UsageMenu />
            <Bell />
            <Button primary icon="plus" data-tour="nova-tarefa" title="Atalho: N" onClick={newTask}>Nova tarefa</Button>
          </header>
          {(tabs || right) && <div className="tabs">{tabs}<span style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>{right}</span></div>}
          <div className="content">{children}</div>
        </div>
      </div>
    </div>
  );
}

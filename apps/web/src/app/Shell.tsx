import type { ReactNode } from 'react';
import { NavLink, Link, useNavigate } from 'react-router-dom';
import { ROLE_INFO, type RoleId } from '@cleandeski/shared';
import { useOverview } from '../api/hooks';
import { Icon } from '../ui/icons';
import { Avatar, Kbd, Pill } from '../ui/kit';
import { Popover } from '../ui/Popover';
import { clock, useFocus } from '../lib/focus';
import { UsageMenu } from '../features/consumo/UsageMenu';
import { useTour } from '../features/tour/TourProvider';

const RAIL = [
  { to: '/', icon: 'flow', label: 'Mesa', end: true },
  { to: '/diario', icon: 'book', label: 'Diário' },
  { to: '/priorizar', icon: 'bars', label: 'Backlog' },
];

/** Para onde cada porta leva. Planos e Prévias abrem a lista; o detalhe fica a um clique dela. */
export function doorHref(n: number, firstIssue?: number) {
  if (n === 1) return firstIssue ? `/refinar/${firstIssue}` : '/refinar';
  return n === 2 ? '/priorizar' : n === 3 ? '/planos' : '/previas';
}

/** Uma etapa do topo: uma das 4 portas, ou o Dev, que não tem porta. */
export type Stage = 1 | 2 | 3 | 'dv' | 4;
export const STAGES: { id: Stage; label: string; icon: string; role: RoleId }[] = [
  { id: 1, label: 'Refinar', icon: 'sparkle', role: 'po' },
  { id: 2, label: 'Priorizar', icon: 'list', role: 'sm' },
  { id: 3, label: 'Planos', icon: 'check', role: 'tl' },
  { id: 'dv', label: 'Construção', icon: 'branch', role: 'dv' },
  { id: 4, label: 'Prévias', icon: 'eye', role: 'qa' },
];
export const stageCrumb = (id: Stage) => `${id === 'dv' ? 'Dev' : `Porta ${id}`} · ${STAGES.find(x => x.id === id)!.label}`;

export function DoorTabs({ active }: { active?: Stage }) {
  const { data } = useOverview();
  return (
    <nav aria-label="Etapas" data-tour="door-tabs">
      {STAGES.map(({ id, label, icon, role }) => {
        const d = data?.doors.find(x => x.n === id);
        const count = id === 'dv' ? data?.running.filter(r => r.role === 'dv').length : d?.count;
        return <Link key={id} to={id === 'dv' ? '/construcao' : doorHref(id, d?.items[0]?.issue)} className={active === id ? 'active' : ''}><Icon name={icon} size={14} /><span>{label} · {count ?? 0}</span> <span className="faint">{ROLE_INFO[role].name}</span></Link>;
      })}
    </nav>
  );
}

/** O sino: o que deu erro e o que espera você. No foco, só um erro acende. */
function Bell() {
  const { data } = useOverview();
  const { focusing } = useFocus();
  const nav = useNavigate();
  const errors = data?.running.filter(r => r.status === 'error') ?? [];
  const doors = data?.doors.filter(d => d.count > 0) ?? [];
  const lit = errors.length > 0 || (!focusing && doors.length > 0);
  return (
    <Popover label={errors.length ? 'Avisos: há um erro' : lit ? 'Avisos: algo espera você' : 'Avisos'} className="btn icon-btn" trigger={<><Icon name="bell" size={16} />{lit && <i className="bell-dot" style={{ background: errors.length ? '#f87171' : '#fbbf24' }} />}</>}>
      {close => <div className="menu">
        {!errors.length && !doors.length && <p className="faint">Nenhum aviso agora.</p>}
        {errors.map(r => <button type="button" key={r.issue} onClick={() => { close(); nav(`/issue/${r.issue}?aba=andamento`); }}><Pill tone="r">erro</Pill><span>#{r.issue} · {r.note}</span></button>)}
        {doors.map(d => <button type="button" key={d.n} onClick={() => { close(); nav(doorHref(d.n, d.items[0]?.issue)); }}><Avatar role={d.role} size={22} /><span>{d.count} {d.title}</span></button>)}
      </div>}
    </Popover>
  );
}

export function Shell({ crumbs, tabs, right, children }: { crumbs: string[]; tabs?: ReactNode; right?: ReactNode; children: ReactNode }) {
  const { data } = useOverview();
  const tour = useTour();
  const nav = useNavigate();
  const { focus, running, toggle } = useFocus();
  const focusLabel = running ? `Pausar o foco · ${clock(focus.left)}` : 'Ligar o foco';
  const link = ({ isActive }: { isActive: boolean }) => (isActive ? 'active' : '');
  return (
    <div className="app">
      <div className="frame">
        <nav className="rail" aria-label="Navegação" data-tour="rail">
          <span className="logo" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M2 18 8.5 8l4 6 2.5-4 7 8z" /></svg></span>
          {RAIL.map(r => <NavLink key={r.to} to={r.to} end={r.end} title={r.label} aria-label={r.label} className={link}><Icon name={r.icon} size={17} /></NavLink>)}
          <span className="sep" />
          <NavLink to="/time" title="Seu time" aria-label="Seu time" className={link}><Icon name="shield" size={17} /></NavLink>
          <button type="button" title={focusLabel} aria-label={focusLabel} aria-pressed={running} className={running ? 'active' : ''} onClick={toggle}><Icon name="timer" size={17} /></button>
          <span className="bottom">
            <Popover label="Configurações" side="right" tour="tour-button" trigger={<Icon name="gear" size={17} />}>
              {close => <div className="menu">
                {data && <span className="menu-status" data-tour="status"><i className="dot" style={{ background: data.agents === 'claude' ? '#4ade80' : '#fbbf24' }} />{data.agents === 'claude' ? 'Claude conectado' : 'Modo de exemplo'}<span className="faint mono">{data.repo}</span></span>}
                <button type="button" onClick={() => { close(); nav('/conectar'); }}><Icon name="branch" />Conectar</button>
                <button type="button" onClick={() => { close(); tour.startForPage(); }}><Icon name="sparkle" />Tour desta tela<span className="right"><Kbd>?</Kbd></span></button>
              </div>}
            </Popover>
            {data && <span className="me" title={data.repo}>{data.repo.slice(0, 2).toUpperCase()}</span>}
          </span>
        </nav>
        <div className="main">
          <header className="top">
            <button type="button" className="btn icon-btn" aria-label="Tela anterior" title="Tela anterior" onClick={() => nav(-1)}><Icon name="back" size={14} /></button>
            <button type="button" className="fwd" aria-label="Próxima tela" title="Próxima tela" onClick={() => nav(1)}><Icon name="fwd" size={14} /></button>
            <div className="crumbs">{crumbs.map((c, i) => <span key={c} style={{ display: 'contents' }}>{i > 0 && <Icon name="fwd" size={13} />}{i === crumbs.length - 1 ? <b>{c}</b> : <span>{c}</span>}</span>)}</div>
            <span className="spacer" />
            <UsageMenu />
            <Bell />
          </header>
          {(tabs || right) && <div className="tabs">{tabs}<span style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>{right}</span></div>}
          <div className="content">{children}</div>
        </div>
      </div>
    </div>
  );
}

import type { ReactNode } from 'react';
import { NavLink, Link } from 'react-router-dom';
import { useOverview } from '../api/hooks';
import { Icon } from '../ui/icons';
import { useTour } from '../features/tour/TourProvider';

const RAIL = [
  { to: '/', icon: 'flow', label: 'Mesa', end: true },
  { to: '/priorizar', icon: 'list', label: 'Backlog' },
  { to: '/diario', icon: 'book', label: 'Diário' },
  { to: '/time', icon: 'shield', label: 'Mini empresa' },
];

/** Para onde cada porta leva: o primeiro item dela, ou a lista. */
export function doorHref(n: number, firstIssue?: number) {
  if (n === 1) return firstIssue ? `/refinar/${firstIssue}` : '/refinar';
  if (n === 2) return '/priorizar';
  if (n === 3) return firstIssue ? `/issue/${firstIssue}?aba=plano` : '/';
  return firstIssue ? `/issue/${firstIssue}?aba=previa` : '/';
}

export function DoorTabs({ active }: { active?: number }) {
  const { data } = useOverview();
  const labels = ['Refinar', 'Priorizar', 'Planos', 'Prévias'];
  const icons = ['sparkle', 'list', 'check', 'eye'];
  return (
    <nav aria-label="Portas" data-tour="door-tabs">
      {labels.map((l, i) => {
        const d = data?.doors[i];
        return <Link key={l} to={doorHref(i + 1, d?.items[0]?.issue)} className={active === i + 1 ? 'active' : ''}><Icon name={icons[i]!} size={14} />{l} · {d?.count ?? 0}</Link>;
      })}
    </nav>
  );
}

export function Shell({ crumbs, tabs, right, children }: { crumbs: string[]; tabs?: ReactNode; right?: ReactNode; children: ReactNode }) {
  const { data } = useOverview();
  const tour = useTour();
  return (
    <div className="app">
      <div className="frame">
        <nav className="rail" aria-label="Navegação" data-tour="rail">
          <span className="logo" aria-hidden="true">m</span>
          {RAIL.map(r => <NavLink key={r.to} to={r.to} end={r.end} title={r.label} aria-label={r.label} className={({ isActive }) => (isActive ? 'active' : '')}><Icon name={r.icon} size={17} /></NavLink>)}
          <span className="sep" />
          <NavLink to="/conectar" title="Conectar" aria-label="Conectar" className={({ isActive }) => (isActive ? 'active' : '')}><Icon name="branch" size={17} /></NavLink>
        </nav>
        <div className="main">
          <header className="top">
            <div className="crumbs">{crumbs.map((c, i) => <span key={c} style={{ display: 'contents' }}>{i > 0 && <Icon name="fwd" size={13} />}{i === crumbs.length - 1 ? <b>{c}</b> : <span>{c}</span>}</span>)}</div>
            <span className="spacer" />
            <button type="button" className="btn" data-tour="tour-button" onClick={() => tour.startForPage()} title="Tour desta tela (?)"><Icon name="sparkle" size={14} />Tour</button>
            {data && <span className="status" data-tour="status"><span className="dot" style={{ background: data.agents === 'claude' ? '#4ade80' : '#fbbf24' }} />{data.agents === 'claude' ? 'Claude conectado' : 'Modo de exemplo'}<span className="faint mono">{data.repo}</span></span>}
          </header>
          {(tabs || right) && <div className="tabs">{tabs}<span style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>{right}</span></div>}
          <div className="content">{children}</div>
        </div>
      </div>
    </div>
  );
}

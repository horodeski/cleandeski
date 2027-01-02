import { Fragment, useState, type ReactNode } from 'react';
import { NavLink, Link, useLocation, useNavigate } from 'react-router-dom';
import { ROLE_INFO, type RoleId } from '@cleandeski/shared';
import { useOverview } from '../api/hooks';
import { Icon } from '../ui/icons';
import { Avatar, Button, Pill } from '../ui/kit';
import { Marca } from '../ui/Marca';
import { Popover } from '../ui/Popover';
import { useHotkeys } from '../lib/useHotkeys';
import { useAvisos, type Aviso } from '../lib/avisos';
import { UsageMenu } from '../features/consumo/UsageMenu';
import { useTour } from '../features/tour/TourProvider';

interface Item { to: string; label: string; end?: boolean; /** Ainda não abre. */ soon?: boolean }
const RAIL: Item[] = [
  { to: '/', label: 'Mesa', end: true },
  { to: '/tarefas', label: 'Tarefas' },
  { to: '/documentacao', label: 'Documentação' },
  { to: '/dados', label: 'Dados' },
];
const CONFIG: Item[] = [
  { to: '/conectar', label: 'Projeto' },
  { to: '/padroes', label: 'Padrões', soon: true },
  { to: '/time', label: 'Time' },
  { to: '/preferencias', label: 'Preferências' },
];

/** A barra lateral: só o nome de cada tela, sempre à vista. */
export function Rail() {
  const here = useLocation().pathname; // a ficha do projeto fica por cima da Mesa
  const { data } = useOverview();
  const item = (r: Item) => (r.soon ? <span key={r.to} className="rail-soon">{r.label}<small>em breve</small></span> :
    <NavLink key={r.to} to={r.to} end={r.end} className={({ isActive }) => (isActive || (r.to === '/' && here === '/comecar') ? 'active' : '')}>{r.label}</NavLink>
  );
  return (
    <nav className="rail" aria-label="Navegação" data-tour="rail">
      <span className="brand"><Marca /><span>Cleandeski</span></span>
      <span className="rail-h">Trabalho</span>
      {RAIL.map(item)}
      <span className="rail-h sec">Configurações</span>
      {CONFIG.map(item)}
      {data && <span className="me">
        <span className="st"><i className="dot" style={{ background: data.agents === 'claude' ? 'var(--g)' : 'var(--a)' }} />{data.agents === 'claude' ? 'Claude conectado' : 'Modo de exemplo'}</span>
        <span className="faint" title={data.repo}>{data.repo}</span>
      </span>}
    </nav>
  );
}

/** O tour da tela em que a pessoa está. */
export function TourButton() {
  const tour = useTour();
  return <Button className="icon-btn" aria-label="Tour desta tela" title="Tour desta tela · Atalho: ?" data-tour="tour-button" onClick={tour.startForPage}>?</Button>;
}

/** Para onde cada porta leva. Planos e Construção abrem a lista; o detalhe fica a um clique dela. */
export function doorHref(n: number, firstIssue?: number) {
  if (n === 1) return firstIssue ? `/refinar/${firstIssue}` : '/';
  return n === 2 ? '/planos' : '/construcao';
}

/** As etapas do topo: uma por porta. O Dev e o QA dividem a Construção. */
export type Stage = 1 | 2 | 3;
export const STAGES: { id: Stage; label: string; icon: string; role: RoleId }[] = [
  { id: 1, label: 'Refinar', icon: 'list', role: 'po' },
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

/** O sino: o que deu erro e o que espera você. */
function Bell() {
  const { data } = useOverview();
  const { avisos, clear } = useAvisos(data);
  const error = avisos.some(a => a.kind === 'error');
  const lit = avisos.length > 0;
  return (
    <Popover label={error ? 'Avisos: há um erro' : lit ? 'Avisos: algo espera você' : 'Avisos'} className="btn icon-btn" trigger={<><Icon name="bell" size={16} />{lit && <i className="bell-dot" style={{ background: error ? 'var(--r)' : 'var(--a)' }} />}</>}>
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

interface ShellProps {
  /** O caminho até aqui. "Mesa" leva de volta. Com um nome só, não aparece. */
  crumbs: string[];
  /** O título da tela. */
  hero?: ReactNode;
  tabs?: ReactNode;
  tools?: ReactNode;
  /** No lugar de "Nova tarefa", numa tela que cria outra coisa. */
  action?: ReactNode;
  /** Fica junto de "Nova tarefa", como a busca da Mesa. */
  find?: ReactNode;
  /** A tela desenha a própria base, como a Mesa. */
  bare?: boolean;
  children: ReactNode;
}

export function Shell({ crumbs, hero, tabs, tools, find, action, bare, children }: ShellProps) {
  const nav = useNavigate();
  // Sem tarefa não há fluxo: criar uma fica à mão em toda tela.
  const newTask = () => nav('/nova');
  useHotkeys({ n: newTask });
  return (
    <div className="app">
      <Rail />
      <main className="main">
        <header className="top">
          <div className="top-l">
            {crumbs.length > 1 && <div className="crumbs">{crumbs.map((c, i) => <Fragment key={c}>{i > 0 && <span aria-hidden="true">/</span>}{c === 'Mesa' ? <Link to="/">{c}</Link> : <span>{c}</span>}</Fragment>)}</div>}
            {hero}
          </div>
          <div className="tools">
            {tools}
            <UsageMenu />
            <Bell />
            <TourButton />
            {find}
            {action ?? <Button className="new" icon="plus" data-tour="nova-tarefa" title="Atalho: N" onClick={newTask}>Nova tarefa</Button>}
          </div>
        </header>
        {tabs && <div className="tabs">{tabs}</div>}
        {bare ? children : <div className="mat content">{children}</div>}
      </main>
    </div>
  );
}

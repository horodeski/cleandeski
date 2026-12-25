import type { ButtonHTMLAttributes, ReactNode } from 'react';
import type { RoleId } from '@cleandeski/shared';
import { ROLE_INFO } from '@cleandeski/shared';
import { Icon } from './icons';

type Tone = 'g' | 'a' | 'r' | 'b' | 'p' | 'n';
const cx = (...c: Array<string | false | undefined>) => c.filter(Boolean).join(' ');

export function Panel({ title, icon, actions, children, className, tour }: { title: ReactNode; icon?: string; actions?: ReactNode; children: ReactNode; className?: string; tour?: string }) {
  return (
    <section className={cx('panel', className)} data-tour={tour}>
      <header className="panel-h">{icon && <span className="muted"><Icon name={icon} /></span>}<h2>{title}</h2><span className="panel-a">{actions}</span></header>
      <div className="panel-b">{children}</div>
    </section>
  );
}
export const Well = ({ children, className }: { children: ReactNode; className?: string }) => <div className={cx('well', className)}>{children}</div>;
export const KV = ({ k, v }: { k: ReactNode; v: ReactNode }) => <div className="kv"><span className="kv-k">{k}</span><span className="kv-v">{v}</span></div>;
export const KVs = ({ rows }: { rows: Array<[ReactNode, ReactNode]> }) => <Well>{rows.map(([k, v], i) => <KV key={i} k={k} v={v} />)}</Well>;
export const SecLabel = ({ children, right }: { children: ReactNode; right?: ReactNode }) => <div className="seclab"><span>{children}</span>{right}</div>;
export const Pill = ({ tone = 'n', dot = true, children }: { tone?: Tone; dot?: boolean; children: ReactNode }) => <span className={`pill pill-${tone}`}>{dot && <i />}{children}</span>;
export const Chip = ({ children, mono = true }: { children: ReactNode; mono?: boolean }) => <span className={cx('chip', mono && 'mono')}>{children}</span>;
/** Texto dos agentes: o que vem entre crases vira código. */
export const Rich = ({ children }: { children: string }) => <>{children.split(/`([^`]+)`/).map((t, i) => (i % 2 ? <Code key={i}>{t}</Code> : t))}</>;
export const Code = ({ children }: { children: ReactNode }) => <code className="code">{children}</code>;
/** Um arquivo por linha: o nome inteiro e a pasta ao lado, cortada se faltar espaço. O caminho completo fica no title. */
export function FileRow({ path }: { path: string }) {
  const cut = path.replace(/\/$/, '').lastIndexOf('/') + 1; // uma pasta termina em "/"
  return <div className="file" title={path}><span>{path.slice(cut)}</span>{cut > 0 && <span className="file-dir">{path.slice(0, cut - 1)}</span>}</div>;
}
export const Kbd = ({ children }: { children: ReactNode }) => <kbd className="kbd">{children}</kbd>;

export function Button({ primary, icon, children, className, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { primary?: boolean; icon?: string }) {
  return <button type="button" className={cx('btn', primary && 'btn-p', className)} {...rest}>{icon && <Icon name={icon} size={14} />}{children}</button>;
}

const COLORS: Record<RoleId | 'you', string> = { po: '#FBBF24', sm: '#F472B6', tl: '#60A5FA', dv: '#4ADE80', qa: '#C084FC', you: '#EDEDEF' };
const SHORT: Record<RoleId | 'you', string> = { po: 'PO', sm: 'SM', tl: 'TL', dv: 'DV', qa: 'QA', you: 'VC' };
export function Avatar({ role, size = 24 }: { role: RoleId | 'you'; size?: number }) {
  const c = COLORS[role];
  return <span className="av" aria-label={role === 'you' ? 'Você' : ROLE_INFO[role].name} style={{ width: size, height: size, color: c, background: `${c}1A`, borderColor: `${c}55` }}>{SHORT[role]}</span>;
}

export function Empty({ children }: { children: ReactNode }) { return <div className="empty">{children}</div>; }
export function ErrorNote({ error }: { error: unknown }) {
  if (!error) return null;
  return <div role="alert" className="alert">{error instanceof Error ? error.message : String(error)}</div>;
}
export function Hero({ title, sub, right, tour }: { title: ReactNode; sub?: ReactNode; right?: ReactNode; tour?: string }) {
  return <div className="hero" data-tour={tour}><div><h1>{title}</h1>{sub && <p>{sub}</p>}</div>{right}</div>;
}

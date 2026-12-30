import { useEffect, useRef, useState, type ReactNode } from 'react';

/** O canhoto no alto da folha: como as coisas estão, numa olhada. */
export const Canhoto = ({ warn, title, sub, children }: { warn?: boolean; title: string; sub: ReactNode; children?: ReactNode }) => (
  <header className="cfg-canhoto">
    <i className={`cfg-ponto ${warn ? 'warn' : ''}`} />
    <div role="status"><b>{title}</b><span>{sub}</span></div>
    {children}
  </header>
);

export const Secao = ({ title, sub, children }: { title: string; sub?: string; children: ReactNode }) => (
  <section className="cfg-sec"><header><h2>{title}</h2>{sub && <span>{sub}</span>}</header>{children}</section>
);

/** O rótulo, o valor e, às vezes, uma ação. `more` abre embaixo da linha. */
export const Linha = ({ label, sub, action, more, children }: { label: string; sub: ReactNode; action?: ReactNode; more?: ReactNode; children: ReactNode }) => (
  <div className="cfg-linha">
    <Rotulo label={label} sub={sub} />
    <div className="cfg-valor">{children}</div>
    {action}
    {more && <div className="cfg-mais">{more}</div>}
  </div>
);
export const Rotulo = ({ label, sub }: { label: string; sub: ReactNode }) => <span className="cfg-rotulo"><b>{label}</b><span>{sub}</span></span>;

export const Chave = ({ label, on, onChange }: { label: string; on: boolean; onChange: (on: boolean) => void }) => (
  <button type="button" role="switch" className="cfg-chave" aria-checked={on} aria-label={label} onClick={() => onChange(!on)} />
);

interface CampoProps {
  label: string;
  value: string;
  className?: string;
  /** O que salvar, ou null se ainda não dá para entender. `done`: a pessoa terminou de escrever. */
  read: (text: string, done: boolean) => string | null;
  onSave: (value: string) => void;
  disabled?: boolean;
}
/** Um campo que salva sozinho: numa pausa da escrita, no Enter ou ao sair dele. O que não dá para entender volta ao que era. */
export function Campo({ label, value, className, read, onSave, disabled }: CampoProps) {
  const [text, setText] = useState<string>();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const save = (t: string, done: boolean) => { const v = read(t, done); if (v !== null && v !== value) onSave(v); };
  const finish = () => { clearTimeout(timer.current); if (text !== undefined) save(text, true); setText(undefined); };
  return (
    <input type="text" className={className} aria-label={label} disabled={disabled} value={text ?? value}
      onChange={e => { const t = e.target.value; setText(t); clearTimeout(timer.current); timer.current = setTimeout(() => save(t, false), 700); }}
      onBlur={finish} onKeyDown={e => { if (e.key === 'Enter') finish(); }} />
  );
}

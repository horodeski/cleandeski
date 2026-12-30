import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAppState } from '../../api/hooks';
import { useFocus } from '../../lib/focus';
import { sendSystem } from '../../lib/sistema';
import { useNow } from '../../lib/useNow';
import { Icon } from '../../ui/icons';
import { due, readDone, toRecados, writeDone, type Recado } from './entrega';

/** Quanto tempo um aviso fica na tela. Com a aba escondida, o tempo não conta. */
const SECONDS = 10;

/** Entrega os avisos: dentro do app, num cartão no canto, e pelo sistema. Fica montado em toda tela. */
export function Avisos() {
  const { data: s } = useAppState();
  const { focusing } = useFocus();
  const now = useNow();
  const nav = useNavigate();
  const [shown, setShown] = useState<Recado[]>([]);

  useEffect(() => {
    if (!s) return;
    const all = s.notices.map(n => n.id), done = readDone();
    if (!done) return writeDone(all); // primeira visita: o que já passou não vira aviso
    const list = due(s.notices, done, s.settings.prefs, new Date(), focusing);
    if (!list.length) return;
    writeDone([...done.filter(id => all.includes(id)), ...list.map(n => n.id)]);
    const app = toRecados(list.filter(n => n.app), s);
    if (app.length) setShown(old => [...old, ...app]);
    for (const r of toRecados(list.filter(n => n.system), s)) void sendSystem({ ...r, tag: r.id, onClick: () => nav(r.to) });
  }, [s, now, focusing, nav]);

  const drop = (id: string) => setShown(old => old.filter(r => r.id !== id));
  return (
    <div className="recados" role="status">
      {shown.map(r => <Cartao key={r.id} recado={r} onOpen={() => { drop(r.id); nav(r.to); }} onClose={() => drop(r.id)} />)}
    </div>
  );
}

function Cartao({ recado, onOpen, onClose }: { recado: Recado; onOpen: () => void; onClose: () => void }) {
  const [left, setLeft] = useState(SECONDS);
  const [held, setHeld] = useState(false);
  useEffect(() => {
    if (held) return;
    const t = setInterval(() => { if (!document.hidden) setLeft(n => n - 1); }, 1000);
    return () => clearInterval(t);
  }, [held]);
  useEffect(() => { if (left <= 0) onClose(); }, [left]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="recado" onMouseEnter={() => setHeld(true)} onMouseLeave={() => setHeld(false)} onFocus={() => setHeld(true)} onBlur={() => setHeld(false)}>
      <i><Icon name="bell" size={14} stroke={2} /></i>
      <button type="button" className="recado-t" onClick={onOpen}><b>{recado.title}</b><span>{recado.text}</span></button>
      <button type="button" className="recado-x" aria-label="Fechar aviso" onClick={onClose}><Icon name="x" size={14} /></button>
    </div>
  );
}

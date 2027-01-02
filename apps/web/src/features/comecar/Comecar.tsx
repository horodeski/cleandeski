import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import type { State } from '@cleandeski/shared';
import { COMECO, endireitar, zoomIn, zoomOut } from '../../lib/motion';
import { useHotkeys } from '../../lib/useHotkeys';
import { Ficha } from './Ficha';
import { Sugestoes } from './Sugestoes';

/** “Por onde começar”, por cima da Mesa: a ficha do projeto e, com as sugestões prontas, a folha delas. Ao mandar, a folha vira um cartão na coluna Plano. */
export function Comecar({ s, onPronto }: { s: State; onPronto: () => void }) {
  const nav = useNavigate();
  const solta = (useLocation().state as { solta?: boolean } | null)?.solta;
  const sheet = useRef<HTMLElement>(null);
  const [again, setAgain] = useState(false);
  const k = s.kickoff;
  // A última folha que apareceu: é ela que sai da mesa quando o trabalho passa para o Tech Lead ou as tarefas são criadas.
  const shown = useRef<{ what: 'ficha' | 'sugestoes'; k: typeof k }>(undefined);
  const out = k?.status === 'working' || (k?.status === 'done' && (s.issues.length > 0 || shown.current?.what === 'sugestoes'));
  if (!out) shown.current = { what: k?.status === 'pending' && !again ? 'sugestoes' : 'ficha', k };
  const at = shown.current;

  useLayoutEffect(() => { if (sheet.current) { if (solta) endireitar(sheet.current); else zoomIn(sheet.current, COMECO); sheet.current.focus(); } }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const leaving = useRef(false);
  const close = () => { if (leaving.current) return; leaving.current = true; zoomOut(sheet.current, COMECO, () => nav('/')); };
  useEffect(() => { if (out) { if (k?.status === 'done') onPronto(); else close(); } }, [out]); // eslint-disable-line react-hooks/exhaustive-deps
  useHotkeys({ escape: close });

  if (!at) return null;
  return (
    <div className="sobre" onMouseDown={e => { if (e.target === e.currentTarget) close(); }}>
      <article className="ficha" role="dialog" aria-labelledby="ficha-t" tabIndex={-1} ref={sheet} inert={out}>
        {at.what === 'sugestoes' && at.k
          ? <Sugestoes key={at.k.updatedAt} repo={s.settings.repo} k={at.k} onBack={close} onAgain={() => setAgain(true)} />
          : <Ficha repo={s.settings.repo} from={at.k?.answers} error={at.k?.status === 'error' ? at.k.error : undefined} onBack={() => (again ? setAgain(false) : close())} />}
      </article>
    </div>
  );
}

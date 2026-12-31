import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import type { State } from '@cleandeski/shared';
import { useHotkeys } from '../../lib/useHotkeys';
import { useStored } from '../../lib/useStored';
import { Icon } from '../../ui/icons';
import { Button } from '../../ui/kit';
import { useTour } from '../tour/TourProvider';
import { projetoNovo } from './Convite';

/** O pop-up de uma Mesa sem nenhuma tarefa. Pergunta uma vez por projeto, e só depois do tour; a faixa continua na Mesa. */
export function MesaLimpa({ s }: { s: State }) {
  const [seen, setSeen] = useStored(`mesa-limpa.${s.settings.repo}`, false);
  const { busy } = useTour();
  return seen || busy || !projetoNovo(s) ? null : <Pergunta onDone={() => setSeen(true)} />;
}

function Pergunta({ onDone }: { onDone: () => void }) {
  const nav = useNavigate();
  const sheet = useRef<HTMLElement>(null);
  const go = (to: string) => { onDone(); nav(to); };
  useHotkeys({ escape: onDone }, true, true);
  // Enquanto o pop-up está aberto, o resto da página não recebe foco nem clique.
  useEffect(() => {
    const root = document.getElementById('root'), back = document.activeElement as HTMLElement | null;
    sheet.current?.focus();
    root?.setAttribute('inert', '');
    return () => { root?.removeAttribute('inert'); if (back?.isConnected) back.focus(); };
  }, []);
  return createPortal(
    <div className="detalhe limpa" onMouseDown={e => { if (e.target === e.currentTarget) onDone(); }}>
      <article className="detalhe-f" role="dialog" aria-modal="true" aria-labelledby="limpa-t" aria-describedby="limpa-d" tabIndex={-1} ref={sheet}>
        <header><span>Projeto novo</span><button type="button" aria-label="Fechar" title="Atalho: Esc" onClick={onDone}><Icon name="x" size={15} stroke={2} /></button></header>
        <h2 id="limpa-t">Sua mesa está limpa. Quer ajuda para começar?</h2>
        <p id="limpa-d">Responda a algumas perguntas sobre o seu sistema. O Tech Lead propõe a arquitetura, os padrões e as primeiras tarefas, e você decide o que fica.</p>
        <div className="actions"><Button onClick={() => go('/nova')}>Já sei por onde começar</Button><Button primary onClick={() => go('/comecar')}>Quero ajuda</Button></div>
      </article>
    </div>, document.body);
}

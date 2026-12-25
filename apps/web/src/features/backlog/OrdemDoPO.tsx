import type { State } from '@cleandeski/shared';
import { plural, rel } from '../../lib/format';
import { Avatar, Button } from '../../ui/kit';

interface Props {
  backlog: State['backlog'];
  /** Quantas issues a pessoa tirou do lugar sugerido. */
  moved: number;
  busy: boolean;
  /** Há uma mudança sem salvar: primeiro ela salva ou desfaz. */
  dirty: boolean;
  onAsk: () => void;
  onDecide: (accept: boolean) => void;
  onRestore: () => void;
}

/** Diz de quem é a ordem que está na tela: o PO montou, a pessoa mudou, ou ninguém priorizou ainda. */
export function OrdemDoPO({ backlog, moved, busy, dirty, onAsk, onDecide, onRestore }: Props) {
  const sug = backlog.suggestion;
  const working = backlog.ordering === 'working';
  const pending = sug?.status === 'pending';
  const his = sug && sug.status !== 'rejected';
  const ask = <Button disabled={busy || working || dirty} onClick={onAsk}>{sug ? 'Pedir uma nova ordem' : 'Pedir a ordem ao PO'}</Button>;
  const [title, text] = working ? ['O PO está montando a ordem de prioridade…', 'Ele compara todas as issues. A ordem aparece aqui quando terminar.']
    : pending ? ['O PO montou esta ordem de prioridade para você', `Ele comparou o impacto, o tamanho e as suas metas. ${sug.highlight ? `A #${sug.highlight.issue} subiu de ${sug.highlight.from}º para ${sug.highlight.to}º: ${sug.highlight.reason}` : sug.weekNote}`]
    : his && moved ? [`Ordem de prioridade do PO, com ${plural(moved, 'mudança sua', 'mudanças suas')}`, 'Vale a sua escolha. O que você mudou está marcado na lista.']
    : his ? ['Esta ordem de prioridade foi montada pelo PO para você', 'Ele comparou o impacto, o tamanho e as suas metas. Arraste para mudar o que quiser.']
    : sug ? ['Esta é a sua ordem', 'Você preferiu manter a sua à que o PO sugeriu.']
    : ['Ainda não há uma ordem de prioridade', 'As issues estão na ordem em que chegaram. O PO pode comparar todas e montar uma para você.'];
  return (
    <div className={`po-order ${his || working ? 'on' : ''}`} data-tour="backlog-sugestao" data-testid="ordem-do-po">
      <Avatar role="po" size={29} />
      <div className="po-order-b">
        <div role="status"><strong>{title}</strong>{his && !working && sug.at && <span className="faint"> · {rel(sug.at)}</span>}</div>
        <p>{text}</p>
        {backlog.ordering === 'error' && <p role="alert" style={{ color: '#f87171' }}>O PO parou com erro ao montar a ordem. Peça de novo.</p>}
        {!working && <div className="actions">
          {pending ? <>
            <Button primary disabled={busy || dirty} onClick={() => onDecide(true)}>Usar esta ordem</Button>
            <Button disabled={busy || dirty} onClick={() => onDecide(false)}>Manter a minha</Button>
          </> : <>
            {his && moved > 0 && <Button disabled={busy} onClick={onRestore}>Voltar à ordem do PO</Button>}
            {ask}
          </>}
        </div>}
      </div>
    </div>
  );
}

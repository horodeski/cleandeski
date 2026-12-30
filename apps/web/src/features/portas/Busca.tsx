import { useRef } from 'react';
import { Icon } from '../../ui/icons';
import { Kbd } from '../../ui/kit';
import { useHotkeys } from '../../lib/useHotkeys';

export type View = 'mesa' | 'lista';

/** Procura no título e no número. A tecla / foca o campo; o Esc limpa e sai dele. Com o quadro do backlog aberto, a tecla é da busca dele. */
export function Busca({ q, onChange, hotkey = true }: { q: string; onChange: (q: string) => void; hotkey?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  useHotkeys({ '/': () => input.current?.focus() }, hotkey);
  return (
    <div className="busca" role="search" data-tour="busca">
      <Icon name="search" size={14} />
      <input ref={input} type="text" aria-label="Buscar tarefa ou número" placeholder="Buscar tarefa" value={q} onChange={e => onChange(e.target.value)}
        onKeyDown={e => { if (e.key === 'Escape') { onChange(''); e.currentTarget.blur(); } }} />
      {q ? <button type="button" aria-label="Limpar a busca" onClick={() => { onChange(''); input.current?.focus(); }}><Icon name="x" size={14} /></button> : <span aria-hidden="true"><Kbd>/</Kbd></span>}
    </div>
  );
}

/** Mesa ou Lista: as mesmas tarefas, em colunas ou em pastas. */
export function Alternador({ view, onChange }: { view: View; onChange: (v: View) => void }) {
  return (
    <div className="alternador" role="group" aria-label="Vista" data-tour="vista">
      <button type="button" aria-pressed={view === 'mesa'} onClick={() => onChange('mesa')}><Icon name="board" size={14} />Mesa</button>
      <button type="button" aria-pressed={view === 'lista'} onClick={() => onChange('lista')}><Icon name="list" size={14} />Lista</button>
    </div>
  );
}

import { useState } from 'react';
import { api } from '../../api/client';
import { useAction } from '../../api/hooks';
import { isShallow } from '../../lib/format';
import { EscolherImagens, paraEnviar, type Escolhida } from './Imagens';
import { Button, ErrorNote, Panel } from '../../ui/kit';

/** Tarefa nova: o título basta. Quem quiser, já escreve os detalhes. */
export function NovaTarefa({ onClose, onCreated }: { onClose: () => void; onCreated: (n: number) => void }) {
  const create = useAction(api.createTask);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [images, setImages] = useState<Escolhida[]>([]);
  const ready = title.trim().length >= 3 && !create.isPending;
  return (
    <Panel title="Nova tarefa" icon="plus">
      <form className="task-form" onSubmit={e => { e.preventDefault(); if (ready) create.mutate([title.trim(), body.trim(), paraEnviar(images)], { onSuccess: i => onCreated(i.number) }); }}>
        <label className="seclab" htmlFor="nt">O que você quer fazer</label>
        <input id="nt" data-unsaved={Boolean(title.trim())} type="text" autoFocus maxLength={200} placeholder="Ex.: Implementar uma calculadora" value={title} onChange={e => setTitle(e.target.value)} />
        <label className="seclab" htmlFor="nd">Detalhes · se quiser</label>
        <textarea id="nd" data-unsaved={Boolean(body.trim())} value={body} onChange={e => setBody(e.target.value)} />
        <EscolherImagens value={images} onChange={setImages} disabled={create.isPending} />
        <ErrorNote error={create.error} />
        <div className="actions">
          <span className="grow" role="status">{isShallow(body) ? 'Entra no backlog. O PO detalha quando você levar para o Refinar.' : 'Entra no backlog. Como já está bem descrita, dá para ir direto para o Plano.'}</span>
          <Button disabled={create.isPending} onClick={onClose}>Cancelar</Button>
          <Button primary type="submit" disabled={!ready}>{create.isPending ? 'Criando…' : 'Criar no GitHub'}</Button>
        </div>
      </form>
    </Panel>
  );
}

import { useState } from 'react';
import { api } from '../../api/client';
import { useAction } from '../../api/hooks';
import { isShallow } from '../../lib/format';
import { Button, ErrorNote, Panel } from '../../ui/kit';

/** Tarefa nova: o título basta. Quem quiser, já escreve os detalhes. `blocked`: há uma ordem sem salvar, que criar desfaria. */
export function NovaTarefa({ blocked, onClose, onCreated }: { blocked: boolean; onClose: () => void; onCreated: (n: number) => void }) {
  const create = useAction(api.createTask);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const ready = title.trim().length >= 3 && !blocked && !create.isPending;
  return (
    <Panel title="Nova tarefa" icon="plus">
      <form className="task-form" onSubmit={e => { e.preventDefault(); if (ready) create.mutate([title.trim(), body.trim()], { onSuccess: i => onCreated(i.number) }); }}>
        <label className="seclab" htmlFor="nt">O que você quer fazer</label>
        <input id="nt" type="text" autoFocus maxLength={200} placeholder="Ex.: Implementar uma calculadora" value={title} onChange={e => setTitle(e.target.value)} />
        <label className="seclab" htmlFor="nd">Detalhes · se quiser</label>
        <textarea id="nd" value={body} onChange={e => setBody(e.target.value)} />
        <ErrorNote error={create.error} />
        <div className="actions">
          <span className="grow" role="status">{blocked ? 'Salve ou desfaça a ordem antes de criar.' : isShallow(body) ? 'Vai para o fim do backlog. O PO detalha quando ela entrar na fila.' : 'Já está bem descrita: na fila, vai direto para o Tech Lead.'}</span>
          <Button disabled={create.isPending} onClick={onClose}>Cancelar</Button>
          <Button primary type="submit" disabled={!ready}>{create.isPending ? 'Criando…' : 'Criar no GitHub'}</Button>
        </div>
      </form>
    </Panel>
  );
}

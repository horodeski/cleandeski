import { useState } from 'react';
import type { DiffLine, FileChange, ReviewComment } from '@cleandeski/shared';
import { api } from '../../api/client';
import { useAction, useChanges } from '../../api/hooks';
import { Button, Empty, ErrorNote, Pill, SecLabel, Well } from '../../ui/kit';
import { Icon } from '../../ui/icons';

const STATUS = { added: 'novo', deleted: 'apagado', renamed: 'renomeado', modified: null } as const;

type Spot = Pick<ReviewComment, 'path' | 'line' | 'side'>;
const same = (a: Spot, b: Spot) => a.path === b.path && a.line === b.line && a.side === b.side;
const spotOf = (path: string, l: DiffLine): Spot => l.kind === 'del' ? { path, line: l.old!, side: 'old' } : { path, line: l.new!, side: 'new' };

/** O que o Dev mudou, arquivo por arquivo. Antes do PR, dá para comentar qualquer linha. */
export function Arquivos({ n, comments, canComment }: { n: number; comments: ReviewComment[]; canComment: boolean }) {
  const { data, error, isLoading } = useChanges(n);
  const [opened, setOpened] = useState<string[]>([]);
  const files = data?.files ?? [];
  const all = files.length > 0 && files.every(f => opened.includes(f.path));
  const toggle = (path: string) => setOpened(o => o.includes(path) ? o.filter(p => p !== path) : [...o, path]);
  return (
    <div className="files" data-tour="issue-arquivos">
      <SecLabel right={files.length > 0 && <Button className="sm" onClick={() => setOpened(all ? [] : files.map(f => f.path))}>{all ? 'Fechar todos' : 'Abrir todos'}</Button>}>
        O que mudou{files.length > 0 && ` · ${files.length} ${files.length === 1 ? 'arquivo' : 'arquivos'}`}
      </SecLabel>
      <ErrorNote error={error} />
      {data?.uncommitted && <div role="alert" className="alert">O Dev deixou mudanças sem commit. Elas não aparecem aqui e não entram no PR.</div>}
      {canComment && files.length > 0 && <p className="faint" style={{ fontSize: 13 }}>Viu algo estranho? Clique no número da linha e diga o que ajustar.</p>}
      <Well>
        {!files.length && !error && <Empty>{isLoading ? 'Lendo as mudanças…' : 'Nenhum arquivo mudou.'}</Empty>}
        {files.map(f => <File key={f.path} n={n} file={f} open={opened.includes(f.path)} onToggle={() => toggle(f.path)} comments={comments.filter(c => c.path === f.path)} canComment={canComment} />)}
      </Well>
    </div>
  );
}

function File({ n, file: f, open, onToggle, comments, canComment }: { n: number; file: FileChange; open: boolean; onToggle: () => void; comments: ReviewComment[]; canComment: boolean }) {
  const [writing, setWriting] = useState<Spot | null>(null);
  // Um comentário cuja linha não está à vista (arquivo cortado, por exemplo) aparece no topo, para não sumir.
  const shown = (c: ReviewComment) => f.lines.some(l => l.kind !== 'hunk' && same(spotOf(f.path, l), c));
  const label = STATUS[f.status];
  return (
    <div>
      <button type="button" className="fhead" aria-expanded={open} onClick={onToggle} title={f.from ? `${f.from} → ${f.path}` : f.path}>
        <Icon name="fwd" size={13} />
        <span className="fname mono">{f.path}</span>
        {comments.length > 0 && <Pill tone="a" dot={false}>{comments.length} {comments.length === 1 ? 'comentário' : 'comentários'}</Pill>}
        {label && <Pill dot={false}>{label}</Pill>}
        <span className="mono plus">+{f.additions}</span><span className="mono minus">−{f.deletions}</span>
      </button>
      {open && <div className="diff">
        {comments.filter(c => !shown(c)).map(c => <Comment key={c.id} n={n} c={c} canRemove={canComment} />)}
        {f.eol && <p className="dnote">O Dev também trocou as quebras de linha do arquivo inteiro. Aqui você vê só o resto, mas no PR ele aparece quase todo alterado.</p>}
        {f.binary ? <Empty>Arquivo binário: não dá para mostrar as linhas.</Empty> : !f.lines.length && !f.eol && <Empty>O conteúdo não mudou.</Empty>}
        {f.lines.map((l, i) => {
          if (l.kind === 'hunk') return <div key={i} className="dl hunk"><span /><span /><code>{l.text || '…'}</code></div>;
          const spot = spotOf(f.path, l);
          return (
            <div key={i}>
              <div className={`dl ${l.kind}`}>
                {canComment ? <button type="button" className="ln" aria-label={`Comentar a linha ${spot.line}${l.kind === 'del' ? ' removida' : ''}`} onClick={() => setWriting(spot)}>{spot.line}</button> : <span className="ln">{spot.line}</span>}
                <span aria-hidden>{l.kind === 'add' ? '+' : l.kind === 'del' ? '−' : ''}</span>
                <code>{l.text}</code>
              </div>
              {comments.filter(c => same(c, spot)).map(c => <Comment key={c.id} n={n} c={c} canRemove={canComment} />)}
              {canComment && writing && same(writing, spot) && <CommentForm n={n} spot={spot} code={l.text} onClose={() => setWriting(null)} />}
            </div>
          );
        })}
        {f.truncated && <Empty>Este arquivo mudou demais para caber aqui. Veja o resto na pasta da issue.</Empty>}
      </div>}
    </div>
  );
}

function Comment({ n, c, canRemove }: { n: number; c: ReviewComment; canRemove: boolean }) {
  const remove = useAction(api.removeComment);
  return (
    <div className="dcomment">
      <span className="grow"><b>Você, na linha {c.line}</b><span>{c.text}</span><ErrorNote error={remove.error} /></span>
      {canRemove && <Button className="sm" disabled={remove.isPending} onClick={() => remove.mutate([n, c.id])}>Excluir</Button>}
    </div>
  );
}

function CommentForm({ n, spot, code, onClose }: { n: number; spot: Spot; code: string; onClose: () => void }) {
  const add = useAction(api.addComment);
  const [text, setText] = useState('');
  const ready = text.trim().length >= 3 && !add.isPending;
  const save = () => { if (ready) add.mutate([n, { ...spot, code, text: text.trim() }], { onSuccess: onClose }); };
  return (
    <div className="dcomment form">
      <label htmlFor="line-comment">O que ajustar na linha {spot.line}</label>
      <textarea id="line-comment" autoFocus value={text} onChange={e => setText(e.target.value)}
        onKeyDown={e => { if (e.key === 'Escape') onClose(); if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) save(); }} />
      <ErrorNote error={add.error} />
      <div className="actions"><span className="grow">Fica guardado até você mandar tudo para o Dev.</span><Button onClick={onClose}>Cancelar</Button><Button primary disabled={!ready} onClick={save}>Comentar</Button></div>
    </div>
  );
}

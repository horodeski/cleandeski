import { Fragment, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { Page, State } from '@cleandeski/shared';
import { inBacklog } from '@cleandeski/shared';

/** Onde a tarefa abre. A que já fechou não abre em lugar nenhum. */
export function hrefOf(s: State | undefined, n: number) {
  if (!s?.issues.some(i => i.number === n)) return undefined;
  if (inBacklog(s, n)) return `/?tarefa=${n}`;
  return s.plans[n] ? `/issue/${n}?aba=${s.plans[n]!.status === 'approved' ? 'andamento' : 'plano'}` : `/refinar/${n}`;
}
export function Tarefa({ s, n }: { s?: State; n: number }) {
  const to = hrefOf(s, n);
  return to ? <Link to={to}>#{n}</Link> : <>#{n}</>;
}

const INLINE = /`([^`]+)`|\*\*([^*]+)\*\*|(?<![\w*])\*([^*\s][^*]*)\*(?!\w)|\[([^\]]+)\]\(([^)\s]+)\)|(?<![\w/#&])#(\d+)\b/g;
/** O que o Markdown marca no meio do texto: código, negrito, links e tarefas. */
function inline(text: string, s?: State): ReactNode[] {
  const out: ReactNode[] = [];
  let from = 0;
  for (const m of text.matchAll(INLINE)) {
    out.push(text.slice(from, m.index));
    from = m.index + m[0].length;
    const [, code, bold, it, label, url, n] = m;
    out.push(<Fragment key={m.index}>{code ? <code>{code}</code> : bold ? <b>{bold}</b> : it ? <em>{it}</em> : n ? <Tarefa s={s} n={Number(n)} />
      : /^https?:\/\//.test(url!) ? <a href={url} target="_blank" rel="noreferrer">{label}</a> : label}</Fragment>);
  }
  return [...out, text.slice(from)];
}

const TAG = { h: 'h3', p: 'p', li: 'div', rule: 'blockquote', code: 'pre', raw: 'pre' } as const;
/** A página para ler. `before` é como ela estava: o que um agente mudou fica marcado. */
export function Leitura({ page, before, s }: { page: Page; before?: Page; s?: State }) {
  const old = before && new Set(before.blocks.map(b => `${b.kind}:${b.text}`));
  return <div className="escrito">{page.blocks.map((b, i) => {
    const Tag = TAG[b.kind], fresh = old && !old.has(`${b.kind}:${b.text}`);
    const num = b.kind === 'li' ? /\d+/.exec(b.mark)?.[0] : undefined, done = /\[(.)\]/.exec(b.mark)?.[1];
    return (
      <Tag key={i} className={`bk ${b.kind} ${num ? 'num' : ''} ${fresh ? 'novo' : ''}`} data-num={num && `${num}.`} role={b.kind === 'li' ? 'listitem' : undefined} style={b.kind === 'li' && /^\s{2,}/.test(b.mark) ? { marginLeft: 20 } : undefined}>
        {fresh && <span className="so-leitor">Mudou: </span>}{done !== undefined && (done === ' ' ? '☐ ' : '☑ ')}{b.kind === 'code' || b.kind === 'raw' ? b.text : inline(b.text, s)}
      </Tag>
    );
  })}</div>;
}

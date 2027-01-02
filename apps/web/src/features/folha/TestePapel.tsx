import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { E2eCheck, Issue, Review } from '@cleandeski/shared';
import { plural } from '../../lib/format';
import { useHotkeys } from '../../lib/useHotkeys';
import { Icon } from '../../ui/icons';
import { Button, Pill, Rich } from '../../ui/kit';
import { Arquivos } from '../issue/Arquivos';

const SEVERITY = { baixa: ['n', 'baixa'], media: ['a', 'média'], alta: ['r', 'alta'] } as const;
/** Os critérios que não passaram no navegador. */
export const falhas = (r: Pick<Review, 'e2e'>) => r.e2e?.checks.filter(c => c.status === 'falhou') ?? [];

interface Props {
  issue: Issue;
  review: Review;
  /** Espera a pessoa: sem PR, e sem ninguém mexendo no código. */
  mine: boolean;
  busy: boolean;
  opening: boolean;
  foot: ReactNode;
  onDecide: (i: number, d: 'accepted' | 'rejected') => void;
  onSend: (text?: string) => void;
  onPR: () => void;
  /** Onde a tarefa está e o andamento. */
  children: ReactNode;
}

/** A folha do Teste: o que o QA viu no navegador, critério por critério, e as duas decisões no canhoto à direita. */
export function TestePapel({ issue, review, mine, busy, opening, foot, onDecide, onSend, onPR, children }: Props) {
  const e2e = review.e2e, checks = e2e?.checks ?? [];
  const passed = checks.filter(c => c.status === 'passou').length, failed = falhas(review).length, skipped = checks.length - passed - failed;
  return (
    <div className="teste-c">
      <article className="papel teste">
        <div className="teste-l">
          <div className="papel-b">
            <header className="parte teste-h">
              <h2><span className="rotulo">Teste · #{issue.number}</span>{issue.title}</h2>
              {checks.length > 0 && <p className="placar"><span><b>{passed}</b> {passed === 1 ? 'passou' : 'passaram'}</span>{failed > 0 && <span className="no"><b>{failed}</b> {failed === 1 ? 'falhou' : 'falharam'}</span>}{skipped > 0 && <span><b>{skipped}</b> sem teste</span>}
                {e2e?.url && <small>O QA testou no navegador, em {e2e.url.replace(/^https?:\/\//, '')}, como uma pessoa usaria.</small>}</p>}
              <p className="lead"><Rich>{review.summary}</Rich></p>
            </header>
            {checks.length > 0 ? <Criterios checks={checks} /> : <section className="parte" aria-label="Critério por critério"><h3>Critério por critério</h3><p className="faint">{e2e?.note ?? 'O QA não deixou nenhum teste no navegador.'}</p></section>}
            <Sugestoes review={review} open={mine} busy={busy} onDecide={onDecide} />
            <Arquivos n={issue.number} comments={review.comments ?? []} canComment={mine} nota={checks.some(c => c.file) ? 'Os testes que o QA escreveu vão no PR, junto com o código.' : undefined} />
            {children}
          </div>
          <footer className="papel-f">{foot}</footer>
        </div>
        <Decisao review={review} mine={mine} busy={busy} opening={opening} onSend={onSend} onPR={onPR} />
      </article>
    </div>
  );
}

/** Um critério por linha. O que falhou já abre, com o esperado, o que aconteceu e a captura. */
function Criterios({ checks }: { checks: E2eCheck[] }) {
  const [abertos, setAbertos] = useState(() => checks.flatMap((c, i) => (c.status === 'falhou' ? [i] : [])));
  const toggle = (i: number) => setAbertos(l => (l.includes(i) ? l.filter(x => x !== i) : [...l, i]));
  return (
    <section className="parte" aria-label="Critério por critério" data-tour="issue-criterios">
      <h3>Critério por critério{checks.some(c => c.status === 'falhou') && <span>clique no que falhou para abrir ou fechar</span>}</h3>
      <ul className="criterios">
        {checks.map((c, i) => {
          const falhou = c.status === 'falhou', open = falhou && abertos.includes(i);
          const line = <>
            <span className="mk" role="img" aria-label={c.status}>{c.status === 'passou' ? '✓' : falhou ? '✕' : '–'}</span>
            <span className="crit-t">{c.text}<small>{c.status === 'sem teste' ? 'sem teste · ' : ''}{c.how}</small></span>
            {c.file && <code>{c.file}</code>}
          </>;
          return (
            <li key={i} className={c.status === 'passou' ? 'ok' : falhou ? 'no' : 'sem'}>
              {falhou ? <button type="button" className="crit" aria-expanded={open} onClick={() => toggle(i)}>{line}</button> : <div className="crit">{line}</div>}
              {open && <div className="falha">
                <dl>{c.expected && <><dt>Esperado</dt><dd>{c.expected}</dd></>}{c.actual && <><dt>Aconteceu</dt><dd>{c.actual}</dd></>}<dt>Como repetir</dt><dd>{c.how}</dd></dl>
                {c.shot && <Captura src={`/api/images/${c.shot}`} alt={`Captura do QA: ${c.text}`} />}
              </div>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** A captura da falha. Um clique abre maior, por cima da folha. */
function Captura({ src, alt }: { src: string; alt: string }) {
  const [big, setBig] = useState(false);
  return <>
    <button type="button" className="captura" title="Abrir maior" onClick={() => setBig(true)}><img src={src} alt={alt} /><small>Captura do QA</small></button>
    {big && <Maior src={src} alt={alt} onClose={() => setBig(false)} />}
  </>;
}
function Maior({ src, alt, onClose }: { src: string; alt: string; onClose: () => void }) {
  const x = useRef<HTMLButtonElement>(null);
  useHotkeys({ escape: onClose }, true, true);
  // Enquanto a captura está aberta, o resto da página não recebe foco nem clique.
  useEffect(() => {
    const root = document.getElementById('root'), back = document.activeElement as HTMLElement | null;
    x.current?.focus();
    root?.setAttribute('inert', '');
    return () => { root?.removeAttribute('inert'); if (back?.isConnected) back.focus(); };
  }, []);
  return createPortal(
    <div className="detalhe captura-g" role="dialog" aria-modal="true" aria-label={alt} onClick={onClose}>
      <button type="button" ref={x} aria-label="Fechar a captura" title="Atalho: Esc" onClick={onClose}><Icon name="x" size={16} stroke={2} /></button>
      <img src={src} alt={alt} />
    </div>, document.body);
}

function Sugestoes({ review, open, busy, onDecide }: { review: Review; open: boolean; busy: boolean; onDecide: (i: number, d: 'accepted' | 'rejected') => void }) {
  const list = review.suggestions, left = list.filter(x => !x.decision).length;
  return (
    <section className="parte" data-tour="issue-qa">
      <h3>O que o QA sugere<span>{!list.length ? 'nenhuma sugestão' : `${left ? plural(left, 'sugestão aberta', 'sugestões abertas') : 'tudo respondido'} · não impede de seguir`}</span></h3>
      {list.map((x, i) => {
        const [tone, label] = SEVERITY[x.severity];
        return (
          <div className="q" key={i}>
            <span className="q-n">{i + 1}</span>
            <div className="q-t"><p><Rich>{x.text}</Rich> <Pill tone={tone} dot={false}>{label}</Pill></p>{x.why && <small><Rich>{x.why}</Rich></small>}</div>
            <div className="q-a">{x.decision ? <Pill tone={x.decision === 'accepted' ? 'g' : 'n'} dot={false}>{x.decision === 'accepted' ? 'aceita' : 'recusada'}</Pill>
              : open && <div className="picks" role="group" aria-label={`Sugestão ${i + 1}`}><button type="button" disabled={busy} onClick={() => onDecide(i, 'accepted')}>Aceitar</button><button type="button" disabled={busy} onClick={() => onDecide(i, 'rejected')}>Recusar</button></div>}</div>
          </div>
        );
      })}
    </section>
  );
}

/** O canhoto: voltar para o Dev ou seguir para o PR. Nada sai do computador sem um destes cliques. */
function Decisao({ review, mine, busy, opening, onSend, onPR }: Pick<Props, 'review' | 'mine' | 'busy' | 'opening' | 'onSend' | 'onPR'>) {
  const [text, setText] = useState('');
  const failed = falhas(review), checks = review.e2e?.checks.length ?? 0, comments = review.comments?.length ?? 0;
  const accepted = review.suggestions.filter(x => x.decision === 'accepted').length;
  const bad = failed.length > 0, note = text.trim(), ready = bad || accepted + comments > 0 || note.length >= 3;
  const goes = [accepted > 0 && (accepted === 1 ? 'a sugestão aceita' : `as ${accepted} sugestões aceitas`), comments > 0 && (comments === 1 ? 'o seu comentário no código' : `os seus ${comments} comentários no código`)].filter(Boolean).join(' e ');
  if (!mine) return (
    <aside className="canhoto" data-tour="issue-pr" aria-label="O PR">
      <h3 className="rotulo">PR em rascunho</h3>
      <p>{review.prUrl ? 'O PR está aberto. Agora ele segue no GitHub.' : 'Esta revisão já foi decidida.'}</p>
      {review.prUrl && <a className="btn soft" href={review.prUrl} target="_blank" rel="noreferrer"><Icon name="pr" size={14} />Ver o PR no GitHub</a>}
    </aside>
  );
  return (
    <aside className="canhoto" data-tour="issue-pr" aria-labelledby="canhoto-t">
      <h3 id="canhoto-t" className="rotulo amarelo">É com você</h3>
      <p className="canhoto-l">{failed.length === 1 ? `Um critério falhou: “${failed[0]!.text}”. Você decide se volta para o Dev ou se segue assim.`
        : bad ? `${failed.length} critérios falharam. Você decide se volta para o Dev ou se segue assim.`
        : checks ? 'Nenhum critério falhou. Você decide se ainda falta algo ou se abre o PR.'
        : 'Desta vez não houve teste no navegador. Leia a revisão e o código antes de seguir.'}</p>
      <form onSubmit={e => { e.preventDefault(); if (ready && !busy) onSend(note || undefined); }}>
        <h4><label htmlFor="adj">{bad ? 'Mandar para o Dev arrumar' : 'Pedir um ajuste ao Dev'}</label></h4>
        <p>{bad ? `Ele recebe a falha${failed.some(c => c.shot) ? ', a captura' : ''} e o que você escrever.` : 'Ele recebe o que você escrever.'}{goes && ` Vai junto ${goes}.`} Depois, o QA testa tudo de novo.</p>
        <textarea id="adj" className="pauta" rows={3} data-unsaved={Boolean(note)} placeholder={bad ? 'Se quiser, diga algo ao Dev…' : 'O que o Dev deve mudar…'} value={text} onChange={e => setText(e.target.value)} />
        <Button type="submit" primary={bad} disabled={!ready || busy || (note.length > 0 && note.length < 3)}>Mandar para o Dev</Button>
      </form>
      <section>
        <h4>{bad ? 'Seguir para o PR assim' : 'Seguir para o PR'}</h4>
        <p>{bad ? 'O PR abre em rascunho, com a falha anotada nele.' : 'O PR abre em rascunho, com o resumo do QA.'}</p>
        <Button primary={!bad} disabled={busy || note.length > 0} title={note ? 'Mande o que você escreveu para o Dev, ou apague o texto.' : undefined} onClick={onPR}>{opening ? 'Abrindo o PR…' : 'Seguir para o PR'}</Button>
      </section>
      <footer>Nada vai para o GitHub sem você. O PR sempre abre em rascunho.</footer>
    </aside>
  );
}

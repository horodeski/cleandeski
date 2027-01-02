import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { DOC_SECTIONS, ROLE_INFO, STARTERS, nextAdr, parsePage, sectionOf, shortTitle, slugOf, statusOf, titleOf, writePage, type DocPage, type DocSection, type Docs, type State } from '@cleandeski/shared';
import { api } from '../../api/client';
import { useAction, useAppState, useDocs } from '../../api/hooks';
import { Shell } from '../../app/Shell';
import { ago, plural } from '../../lib/format';
import { Icon } from '../../ui/icons';
import { Avatar, ErrorNote, Hero } from '../../ui/kit';
import { afterEnter, current, fill, onKey, paste, read } from './editor';
import { Leitura, Tarefa } from './Leitura';

/** O que está em edição e ainda não foi salvo. Trocar de página ou de tela não apaga. */
interface Rascunho { text: string; rev?: string; nova?: boolean }
export const rascunhos = new Map<string, Rascunho>();

const isReadme = (p: string) => /(^|\/)readme\.md$/i.test(p);
const statusOfPage = (p: DocPage) => (p.draft?.status === 'rejected' ? 'recusada' : statusOf(p.path, parsePage(p.text).meta));
/** A página espera uma decisão da pessoa. */
const waits = (p: DocPage) => (p.draft ? p.draft.status === 'pending' : statusOfPage(p) === 'proposta');

/** A pasta docs/ do repositório: um caderno, com o sumário em anotações coladas ao lado. */
export function DocsPage() {
  const { data: docs, error } = useDocs();
  const { data: s } = useAppState();
  const [params, setParams] = useSearchParams();
  const asked = params.get('p'), writing = params.get('novo') === '1';
  const pages = useMemo(() => [...docs?.pages ?? []].sort((a, b) => Number(isReadme(b.path)) - Number(isReadme(a.path))), [docs]);
  const nova = asked && rascunhos.get(asked)?.nova ? { path: asked, text: rascunhos.get(asked)!.text, at: '', author: '', usedBy: [] } as DocPage : undefined;
  const page = pages.find(p => p.path === asked) ?? nova;
  // Sem escolha, abre a que espera a pessoa. O endereço guarda qual é: ao decidir, a página não troca sozinha.
  const first = page || writing ? undefined : pages.find(waits) ?? pages[0];
  useEffect(() => { if (first) setParams({ p: first.path }, { replace: true }); }, [first?.path]); // eslint-disable-line react-hooks/exhaustive-deps

  const waiting = pages.filter(waits), only = waiting.every(p => sectionOf(p.path) === 'Decisões');
  return (
    <Shell crumbs={['Documentação']} bare
      hero={<Hero title="Documentação" sub={<><b>{!docs ? error ? 'Não deu para ler.' : 'Carregando…' : !pages.length ? 'Sem pasta docs/ ainda.' : !waiting.length ? 'Nada esperando você.' : `${only ? plural(waiting.length, 'decisão', 'decisões') : plural(waiting.length, 'página', 'páginas')} esperando você.`}</b> Quem escreve são os agentes, conforme as tarefas andam. Você lê e aceita.</>} />}>
      <ErrorNote error={error} />
      {docs && <div className="docs">
        <Sumario pages={pages} open={writing ? undefined : page?.path} />
        <div className="caderno">
          <div className="pagina">
            {writing ? <Folha key="novo"><Novo docs={docs} onStart={(path, text) => { rascunhos.set(path, { text, nova: true }); setParams({ p: path }); }} onClose={() => setParams({})} /></Folha>
              : page ? <Folha key={page.path}><Documento page={page} s={s} branch={docs.branch} onGone={() => setParams({})} /></Folha>
              : !pages.length && <Folha key="vazio"><Primeiras branch={docs.branch} /></Folha>}
          </div>
          <div className="espiral" aria-hidden="true" />
        </div>
      </div>}
    </Shell>
  );
}

const Folha = ({ children }: { children: ReactNode }) => <div className="pagina-r" data-tour="docs-pagina">{children}</div>;

const TILT = ['-.7deg', '.5deg', '-.4deg', '.6deg', '-.5deg'];
function Sumario({ pages, open }: { pages: DocPage[]; open?: string }) {
  return (
    <nav className="sumario" aria-label="Sumário" data-tour="docs-sumario">
      <p><b>Sumário</b>docs/{pages.length > 0 && ` · ${plural(pages.length, 'página', 'páginas')}`}</p>
      <div className="anotacoes">
        {!pages.length && <section className="anotacao" style={{ rotate: TILT[0] }}><h2>docs/<span>vazio</span></h2><p>Caderno em branco. Os agentes escrevem as páginas conforme as tarefas andam.</p></section>}
        {DOC_SECTIONS.map((name, i) => {
          const list = pages.filter(p => sectionOf(p.path) === name);
          return list.length > 0 && (
            <section key={name} className={`anotacao ${list.some(p => p.path === open) ? 'aberta' : ''}`} style={{ rotate: TILT[i] }}>
              <h2>{name}<span>{list.length}</span></h2>
              {list.map(p => {
                const st = statusOfPage(p);
                const tag = p.draft?.status === 'writing' ? 'escrevendo' : p.draft?.status === 'error' ? 'erro' : p.stale ? 'desatualizada?' : st === 'aceita' ? '' : st ?? (waits(p) ? 'revista' : '');
                return <Link key={p.path} to={`?p=${encodeURIComponent(p.path)}`} aria-current={p.path === open ? 'page' : undefined}><span>{shortTitle(titleOf(p.path, parsePage(p.text)))}</span>{tag && <i className={`selo selo-${tag === 'desatualizada?' ? 'velha' : tag}`}>{tag}</i>}</Link>;
              })}
            </section>
          );
        })}
      </div>
      <Link className="escrever" to="?novo=1">Escrever uma página por conta própria</Link>
    </nav>
  );
}

/** Quem escreveu e em qual tarefa: o cabeçalho da página diz, ou então o último commit. */
function autoria(p: DocPage, meta: Record<string, string>) {
  const by = meta.autor || (p.draft ? ROLE_INFO[p.draft.role].name : p.author), n = Number(meta.tarefa?.replace('#', ''));
  return { by, n: Number.isInteger(n) && n > 0 ? n : undefined };
}

function Documento({ page, s, branch, onGone }: { page: DocPage; s?: State; branch: string; onGone: () => void }) {
  const { path, draft } = page;
  const [editing, setEditing] = useState(() => rascunhos.has(path));
  const [saved, setSaved] = useState('');
  const editButton = useRef<HTMLButtonElement>(null);
  const doc = useMemo(() => parsePage(page.text), [page.text]);
  const before = useMemo(() => (page.before === undefined ? undefined : parsePage(page.before)), [page.before]);
  const status = statusOfPage(page), section = sectionOf(path);
  const label = status ?? (isReadme(path) ? '' : section === 'Regras de negócio' ? 'regra de negócio' : section === 'Guias' ? 'guia' : '');
  const { by, n } = autoria(page, doc.meta);
  const leave = (msg = '') => {
    const nova = rascunhos.get(path)?.nova;
    rascunhos.delete(path); setEditing(false); setSaved(msg);
    if (nova && !msg) onGone(); else setTimeout(() => editButton.current?.focus());
  };
  const meta = (
    <div className="doc-m">
      {label && <span className={`selo selo-${status ?? (section === 'Regras de negócio' ? 'regra' : 'guia')}`}>{label}</span>}
      {by && <span>{by}{n && <> · na <Tarefa s={s} n={n} /></>}</span>}
      {page.at && <><i aria-hidden="true">·</i><span>{ago(draft?.updatedAt ?? page.at)}</span></>}
      {page.usedBy.length > 0 && <span className="usada">usada por {page.usedBy.map((x, i) => <span key={x}>{i > 0 && ', '}<Tarefa s={s} n={x} /></span>)}</span>}
    </div>
  );
  const porta = <Porta key="porta" page={page} s={s} locked={editing} />;
  if (editing) return <>{porta}<Edicao key="edicao" page={page} branch={branch} meta={meta} onLeave={leave} /></>;
  return <>
    {porta}
    <div className="doc-t"><span className="mono">docs/{path}</span>
      {draft?.status !== 'writing' && draft?.status !== 'rejected' && <button type="button" className="btn-doc leve" ref={editButton} data-tour="docs-editar" onClick={() => { rascunhos.set(path, { text: page.text, rev: page.rev }); setSaved(''); setEditing(true); }}>Editar página</button>}
    </div>
    {saved && <p className="aviso-doc" role="status">{saved}</p>}
    <h2 className="doc-h">{titleOf(path, doc)}</h2>
    {meta}
    <Leitura page={doc} before={before} s={s} />
  </>;
}

/** A página inteira como uma área de escrita só. */
function Edicao({ page, branch, meta, onLeave }: { page: DocPage; branch: string; meta: ReactNode; onLeave: (saved?: string) => void }) {
  const { path } = page;
  // O texto de quando a edição começou: a tela pode se atualizar no meio, e o que está sendo escrito não muda.
  const [start] = useState(() => rascunhos.get(path)!);
  const doc = useMemo(() => parsePage(start.text), [start]);
  const title = useRef<HTMLHeadingElement>(null), body = useRef<HTMLDivElement>(null);
  const save = useAction(api.saveDoc);
  const [empty, setEmpty] = useState(false);
  useLayoutEffect(() => {
    title.current!.textContent = titleOf(path, doc);
    fill(body.current!, doc);
    title.current!.focus();
    const seen = () => { const at = current(body.current!); for (const el of body.current!.children) el.classList.toggle('atual', el === at); };
    document.addEventListener('selectionchange', seen);
    return () => document.removeEventListener('selectionchange', seen);
  }, [doc, path]);
  const text = () => {
    const name = title.current!.textContent!.trim();
    // Um arquivo que não tinha título só ganha um se a pessoa escrever.
    return writePage(doc, !doc.title && name === titleOf(path, doc) ? '' : name, read(body.current!, doc));
  };
  const keep = () => { rascunhos.set(path, { ...start, text: text() }); setEmpty(false); };
  const send = () => {
    if (save.isPending) return;
    const now = text();
    if (!parsePage(now).blocks.length && !parsePage(now).title) return setEmpty(true);
    if (now === page.text && !start.nova) return onLeave();
    save.mutate([path, now, start.rev], { onSuccess: r => onLeave(r.committed ? `Salvo. Commit “docs: ${start.nova ? 'adiciona' : 'atualiza'} ${path}” na ${branch}. O push fica com você.` : 'Salvo. O commit sai quando você aceitar.') });
  };
  const area = { contentEditable: !save.isPending, suppressContentEditableWarning: true, role: 'textbox', spellCheck: true, onInput: keep, onDrop: (e: React.DragEvent) => e.preventDefault() } as const;
  return (
    <div onKeyDown={e => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); send(); } }}>
      <div className="doc-t"><span className="mono">docs/{path}</span><span className="faint">Editando · {page.draft ? 'o commit sai quando você aceitar' : 'salvar vira um commit'}</span>
        <button type="button" className="btn-doc leve" disabled={save.isPending} onClick={() => onLeave()}>Cancelar</button>
        <button type="button" className="btn-doc cheio" disabled={save.isPending} onClick={send}>{save.isPending ? 'Salvando…' : 'Salvar'}</button>
      </div>
      <ErrorNote error={save.error ?? (empty ? 'A página está vazia.' : undefined)} />
      <div className="escrita">
        <h2 className="doc-h" ref={title} {...area} aria-label="Título da página" onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); body.current?.focus(); } }}
          onPaste={e => { e.preventDefault(); document.execCommand('insertText', false, e.clipboardData.getData('text/plain').replace(/\s+/g, ' ')); }} />
        {meta}
        <div className="escrito" ref={body} {...area} aria-multiline="true" aria-label="Texto da página"
          onKeyDown={e => { if (!e.nativeEvent.isComposing && onKey(body.current!, e.key)) { e.preventDefault(); keep(); } }}
          onInput={e => { if ((e.nativeEvent as InputEvent).inputType === 'insertParagraph') afterEnter(body.current!); keep(); }}
          onPaste={e => { e.preventDefault(); paste(body.current!, e.clipboardData.getData('text/plain')); }} />
      </div>
    </div>
  );
}

/** O que um agente escreveu e espera a pessoa: aceitar, pedir ajuste ou recusar. Depois da escolha, a confirmação fica no lugar. */
function Porta({ page, s, locked }: { page: DocPage; s?: State; /** Em edição: primeiro salvar ou cancelar, depois decidir. */ locked: boolean }) {
  const { path, draft, stale } = page;
  const decide = useAction(api.decideDoc), adjust = useAction(api.adjustDoc), review = useAction(api.reviewDoc);
  const [ask, setAsk] = useState<string | null>(null);
  const [done, setDone] = useState<{ text: string; at?: string }>();
  const said = useRef<HTMLParagraphElement>(null);
  useEffect(() => { if (done) said.current?.focus(); }, [done]);
  const { meta } = parsePage(page.text), own = Number(meta.tarefa?.replace('#', '')) || undefined;
  const role = draft?.role ?? 'tl', who = ROLE_INFO[role].name, n = draft?.issue ?? own;
  const decision = sectionOf(path) === 'Decisões', what = decision ? 'decisão' : sectionOf(path) === 'Regras de negócio' ? 'regra' : 'página';
  const busy = decide.isPending || adjust.isPending || review.isPending || locked;
  const say = (text: string) => { setAsk(null); setDone({ text, at: draft?.updatedAt }); };
  const accept = () => decide.mutate([path, 'accept'], { onSuccess: () => say(decision ? 'Aceita por você agora. Os próximos planos já seguem esta decisão.' : `Aceita por você agora. A ${what} nova já está no repositório.`) });
  const reject = () => decide.mutate([path, 'reject'], { onSuccess: r => say(r.replan ? `Recusada. O Tech Lead vai refazer essa parte do plano da #${n}.` : !decision && draft?.kind === 'new' ? `Recusada. A ${what} não entra no repositório.` : draft?.kind === 'review' ? `Recusada. A ${what} continua como estava.` : 'Recusada. Os planos não seguem esta decisão.') });
  const send = () => { const t = ask?.trim() ?? ''; if (t.length >= 3 && !busy) adjust.mutate([path, t], { onSuccess: () => say(`Pedido enviado ao ${who}: ${t.replace(/[.!]+$/, '')}. Ele reescreve e te chama de novo.`) }); };

  // A mensagem vale até a página mudar de novo: a reescrita pronta volta a perguntar.
  const mine = waits(page) && !(done && done.at === draft?.updatedAt), writing = draft?.status === 'writing', failed = draft?.status === 'error';
  // Uma revisão que parou antes de escrever não deixou nada para ler nem para ajustar.
  const written = Boolean(draft) && (draft?.kind === 'new' || page.before !== undefined);
  const task = n && <Tarefa s={s} n={n} />;
  return <>
    <ErrorNote error={decide.error ?? adjust.error ?? review.error} />
    {(mine || (failed && written)) ? (
      <section className="proposta" aria-label="Espera você" data-tour="docs-proposta">
        <p><Avatar role={role} size={20} /><span>{failed ? <>O {who} parou com erro: {draft.error}</>
          : draft?.kind === 'review' ? <>O {who} {role === 'po' ? <>revisou esta {what} por causa da {task}</> : role === 'dv' ? <>atualizou esta {what} ao fazer a {task}</> : <>reescreveu esta {what}</>}. Ela só muda no repositório quando você aceitar.</>
          : <>O {who} escreveu esta {what}{n && (role === 'dv' ? <> ao fazer a {task}</> : <> no plano da {task}</>)}. {decision ? 'Ela vale para os próximos planos quando você aceitar.' : 'Ela só entra no repositório quando você aceitar.'}</>}</span></p>
        <div className="escolhas">
          {!failed && <button type="button" className="btn-doc" disabled={busy} onClick={accept}>Aceitar</button>}
          {n && <button type="button" className="btn-doc" disabled={busy} aria-expanded={ask !== null} onClick={() => setAsk(ask === null ? '' : null)}>Pedir ajuste</button>}
          {!failed && <button type="button" className="btn-doc" disabled={busy} onClick={reject}>Recusar</button>}
        </div>
        {ask !== null && !locked && <form className="ajuste-doc" onSubmit={e => { e.preventDefault(); send(); }}>
          <input type="text" autoFocus aria-label={`O que precisa mudar nesta ${what}?`} placeholder={`O que precisa mudar nesta ${what}?`} maxLength={4000} value={ask} onChange={e => setAsk(e.target.value)} onKeyDown={e => { if (e.key === 'Escape') setAsk(null); }} />
          <button type="submit" disabled={ask.trim().length < 3 || busy}>Enviar</button>
          <button type="button" aria-label="Cancelar" onClick={() => setAsk(null)}><Icon name="x" size={13} stroke={2} /></button>
        </form>}
      </section>
    ) : done ? <p className="aviso-doc" role="status" tabIndex={-1} ref={said}>{done.text}</p>
      : writing && role !== 'po' && <p className="aviso-doc" role="status">O {who} está reescrevendo esta {what}. Ela volta aqui quando ele terminar.</p>}
    {(stale || (draft?.role === 'po' && (writing || (failed && !written)))) && <div className="velha-doc" role={writing ? 'status' : undefined}>
      <span>{writing ? <>O PO está revisando esta {what} junto com a {task}. Você vê a mudança aqui quando ele terminar.</>
        : failed ? <>O PO parou com erro: {draft.error}</>
        : <>Pode estar desatualizada: a <Tarefa s={s} n={stale!.issue} /> mudou {stale!.change} depois que esta {what} foi escrita.</>}</span>
      {!writing && <button type="button" disabled={busy} onClick={() => review.mutate([path])}>{failed ? 'Tentar de novo' : 'Pedir para o PO revisar'}</button>}
    </div>}
  </>;
}

const TIPOS: Array<{ section: DocSection; name: string; dir: string; text: (title: string) => string }> = [
  { section: 'Decisões', name: 'Decisão', dir: 'adr/', text: t => `---\nstatus: aceita\n---\n\n# ${t}\n\n## Contexto\n\nPor que foi preciso decidir.\n\n## Decisão\n\nO que foi decidido.\n\n## Consequências\n\n- O que muda daqui para a frente.\n` },
  { section: 'Regras de negócio', name: 'Regra de negócio', dir: 'regras/', text: t => `# ${t}\n\n> O que vale sempre.\n` },
  { section: 'Guias', name: 'Guia', dir: 'guias/', text: t => `# ${t}\n\n- O primeiro passo.\n` },
  { section: 'Visão geral', name: 'Visão geral', dir: '', text: t => `# ${t}\n\nEscreva aqui.\n` },
];
function Novo({ docs, onStart, onClose }: { docs: Docs; onStart: (path: string, text: string) => void; onClose: () => void }) {
  const [title, setTitle] = useState(''), [at, setAt] = useState(0);
  const tipo = TIPOS[at]!, paths = docs.pages.map(p => p.path);
  const number = at === 0 ? nextAdr(paths) : '', slug = slugOf(title);
  const path = `${tipo.dir}${number && `${number}-`}${slug || '…'}.md`;
  const taken = paths.includes(path) || rascunhos.has(path);
  const ready = title.trim().length >= 3 && slug && !taken;
  return (
    <form className="novo-doc" onSubmit={e => { e.preventDefault(); if (ready) onStart(path, tipo.text(number ? `${number} · ${title.trim()}` : title.trim())); }}>
      <span className="mono faint">docs/{path}</span>
      <h2 className="doc-h">Novo documento</h2>
      <div className="escolhas" role="group" aria-label="O que é">{TIPOS.map((t, i) => <button type="button" key={t.name} className="btn-doc" aria-pressed={at === i} onClick={() => setAt(i)}>{t.name}</button>)}</div>
      <label htmlFor="doc-nome">Título</label>
      <input id="doc-nome" type="text" autoFocus maxLength={120} placeholder="Ex.: Limite de anexos" value={title} onChange={e => setTitle(e.target.value)} />
      {taken && <p className="faint" role="status">Já existe uma página com este nome.</p>}
      <div className="escolhas"><button type="submit" className="btn-doc cheio" disabled={!ready}>Começar a escrever</button><button type="button" className="btn-doc leve" onClick={onClose}>Cancelar</button></div>
    </form>
  );
}

/** O repositório ainda não tem docs/: os agentes escrevem com as tarefas, e a pessoa pode já deixar a pasta montada. */
function Primeiras({ branch }: { branch: string }) {
  const create = useAction(api.createDocs);
  const [picked, setPicked] = useState(() => STARTERS.filter(x => x.id !== 'changelog').map(x => x.id));
  return (
    <form className="novo-doc" onSubmit={e => { e.preventDefault(); if (picked.length) create.mutate([picked]); }}>
      <span className="mono faint">docs/</span>
      <h2 className="doc-h">Os agentes escrevem aqui</h2>
      <p>Você não precisa escrever nada. O Tech Lead anota as decisões no plano, e o Dev escreve as regras e os guias ao implementar. Cada página espera o seu aceite, e depois todos os agentes a leem.</p>
      <p>Se quiser, já deixe a pasta montada. Os agentes completam as páginas depois.</p>
      <div className="primeiras">{STARTERS.map(x => (
        <label key={x.id} className="caixa"><input type="checkbox" checked={picked.includes(x.id)} onChange={() => setPicked(l => (l.includes(x.id) ? l.filter(y => y !== x.id) : [...l, x.id]))} /><b>{x.name}</b><span>{x.does}</span></label>
      ))}</div>
      <ErrorNote error={create.error} />
      <div className="escolhas"><button type="submit" className="btn-doc cheio" disabled={!picked.length || create.isPending}>{create.isPending ? 'Criando…' : 'Criar docs/ no repositório'}</button><span className="faint" role="status">{picked.length ? `${plural(picked.length, 'item', 'itens')} · vira um commit na ${branch}` : 'Escolha pelo menos um item.'}</span></div>
    </form>
  );
}

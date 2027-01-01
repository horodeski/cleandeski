import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { api, ApiError, type SetupRepo } from '../../api/client';
import { Marca } from '../../ui/Marca';
import { ago, plural } from '../../lib/format';
import { lessMotion } from '../../lib/motion';

type Passo = 0 | 1 | 2 | 3 | 4;
type Conferir = { st: 'parado' | 'esperando' | 'ok' | 'erro'; erro?: string };
const PARADO: Conferir = { st: 'parado' };
const MARKS = Array.from({ length: 40 }, (_, i) => (i + 1) * 4);
/** Quantas tarefas caem no quadro, uma a uma. O resto entra no contador. */
const CAEM = 14;

const msg = (e: unknown) => (e instanceof ApiError || e instanceof Error ? e.message : 'Algo deu errado. Tente de novo.');

/**
 * A primeira vez: aparece quando ainda não há repositório configurado. É a tela mais viva do app,
 * porque a pessoa só a vê uma vez: os objetos chegam na mesa, cada passo é uma folha que ganha um carimbo,
 * e no fim as tarefas caem no quadro do backlog.
 */
export function PrimeiraVez({ home }: { home: string }) {
  const nav = useNavigate();
  const qc = useQueryClient();
  const [passo, setPasso] = useState<Passo>(0);
  const [saindo, setSaindo] = useState(false);
  const [claude, setClaude] = useState<Conferir>(PARADO);
  const [token, setToken] = useState('');
  const [gh, setGh] = useState<Conferir & { repos?: SetupRepo[] }>(PARADO);
  const [repo, setRepo] = useState<SetupRepo | null>(null);
  const [path, setPath] = useState('');
  const mexeu = useRef(false);
  const [pasta, setPasta] = useState<Conferir & { branch?: string }>(PARADO);
  const [leitura, setLeitura] = useState<{ erro?: string; tasks: Array<{ number: number; title: string }>; total: number; docs: number; caiu: number; pronta: boolean }>({ tasks: [], total: 0, docs: 0, caiu: 0, pronta: false });

  // Ao escolher o repositório, a pasta vem com um palpite: a pasta de casa e o nome dele.
  useEffect(() => { if (repo && !mexeu.current && home) setPath(`${home.replace(/\/+$/, '')}/${repo.name.split('/')[1]}`); }, [repo, home]);

  const comecar = () => { setSaindo(true); setTimeout(() => setPasso(1), lessMotion() ? 0 : 450); };

  const conferirClaude = async () => {
    setClaude({ st: 'esperando' });
    try {
      const { ok } = await api.setupClaude();
      setClaude(ok ? { st: 'ok' } : { st: 'erro', erro: 'Não encontrei o login. Rode claude e depois /login no terminal, e confira de novo.' });
    } catch (e) { setClaude({ st: 'erro', erro: msg(e) }); }
  };

  const conectar = async () => {
    setGh({ st: 'esperando' }); setRepo(null);
    try { setGh({ st: 'ok', repos: (await api.setupGitHub(token)).repos }); } catch (e) { setGh({ st: 'erro', erro: msg(e) }); }
  };

  const conferirPasta = async (onde = path) => {
    if (!repo) return;
    setPasta({ st: 'esperando' });
    try { setPasta({ st: 'ok', branch: (await api.setupFolder(onde, repo.name)).branch }); } catch (e) { setPasta({ st: 'erro', erro: msg(e) }); }
  };

  /** O Escolher abre o explorador de arquivos da máquina. Escolhida a pasta, já confere. */
  const [abrindo, setAbrindo] = useState(false);
  const escolher = async () => {
    setAbrindo(true);
    try {
      const r = await api.setupPick(path);
      if (r.path) { mexeu.current = true; setPath(r.path); void conferirPasta(r.path); }
    } catch (e) { setPasta({ st: 'erro', erro: msg(e) }); } finally { setAbrindo(false); }
  };

  const ler = async () => {
    if (!repo) return;
    setPasso(4);
    setLeitura({ tasks: [], total: 0, docs: 0, caiu: 0, pronta: false });
    try {
      const r = await api.setupFinish({ token, repo: repo.name, branch: pasta.branch ?? repo.branch, path });
      setLeitura({ tasks: r.tasks.slice(0, CAEM), total: r.issues, docs: r.docs, caiu: 0, pronta: !r.tasks.length }); // sem tarefas, não há queda para esperar
    } catch (e) { setLeitura(l => ({ ...l, erro: msg(e) })); }
  };

  // As tarefas caem no quadro uma a uma. Sem movimento, aparecem todas de uma vez.
  useEffect(() => {
    if (passo !== 4 || !leitura.tasks.length || leitura.pronta) return;
    if (lessMotion()) { setLeitura(l => ({ ...l, caiu: l.tasks.length, pronta: true })); return; }
    const t = setTimeout(() => setLeitura(l => (l.caiu >= l.tasks.length ? { ...l, pronta: true } : { ...l, caiu: l.caiu + 1 })), leitura.caiu === 0 ? 900 : leitura.caiu >= leitura.tasks.length ? 500 : 230);
    return () => clearTimeout(t);
  }, [passo, leitura]);

  const irParaMesa = async () => {
    await qc.invalidateQueries();
    nav('/', { replace: true });
  };

  const pos = (i: Passo) => (passo === 4 ? `foi${i}` : passo === i ? 'cima' : passo > i ? (passo - i === 1 ? 'baixo1' : 'baixo2') : 'antes');
  const st = (i: number) => (passo === i ? 'on' : passo > i ? 'ok' : '');
  const contador = Math.max(leitura.caiu, 0) + (leitura.pronta ? leitura.total - leitura.tasks.length : 0);

  return (
    <div className={`pv ${saindo ? 'indo' : ''} ${passo === 4 ? 'lendo' : ''}`}>
      <header className="pv-top">
        <span className="pv-brand"><Marca size={18} /><span>Cleandeski</span></span>
        <ol className="pv-passos" aria-label="Passos">
          {['Claude', 'GitHub', 'Pasta'].map((n, i) => <li key={n} className={st(i + 1)} aria-current={passo === i + 1 ? 'step' : undefined}><i />{n}</li>)}
          <li className={passo === 4 ? (leitura.pronta ? 'ok' : 'on') : ''}><i />Mesa</li>
        </ol>
      </header>

      <section className="mat pv-mat" aria-label="Primeira vez">
        <span className="rule-t">{MARKS.map(n => <i key={n} style={{ left: n * 24 }}>{n}</i>)}</span>
        <span className="rule-l">{MARKS.slice(0, 24).map(n => <i key={n} style={{ top: n * 24 }}>{n}</i>)}</span>
        <span className="rule-c" />
        <div className="pv-in">
          <span className="pv-obj pv-branca" /><span className="pv-obj pv-regua" /><span className="pv-obj pv-lapis" /><span className="pv-obj pv-clipe" />

          <div className="pv-ola" inert={saindo}>
            <span className="pv-carimbo"><Marca size={104} cor /></span>
            <h1>Vamos arrumar a sua mesa.</h1>
            <p>São três coisas: o Claude, o GitHub e a pasta onde você clonou o projeto. Depois disso, o time lê as suas tarefas e a Mesa fica pronta.</p>
            <button className="pv-go" onClick={comecar}>Começar</button>
          </div>

          <div className="pv-pilha">
            <Folha n={1} nome="Claude" pos={pos(1)} ok={claude.st === 'ok'}>
              <h2>Conectar o Claude</h2>
              <p>O Cleandeski usa o mesmo login do Claude Code que está no seu computador. Não precisa de chave nova.</p>
              <div className="pv-code">No terminal, rode <code>claude</code> e depois <code>/login</code>.</div>
              <Estado c={claude} esperando="Procurando o login do Claude Code…" ok="✓ Login encontrado. O time vai trabalhar com o seu Claude." />
              <div className="pv-pe">
                {claude.st !== 'ok' && <button className="pv-ghost" disabled={claude.st === 'esperando'} onClick={conferirClaude}>Conferir o login</button>}
                <span className="pv-vao" />
                <button className="pv-go" disabled={claude.st !== 'ok'} onClick={() => setPasso(2)}>Seguir</button>
              </div>
            </Folha>

            <Folha n={2} nome="GitHub" pos={pos(2)} ok={Boolean(repo)}>
              <h2>Conectar o GitHub</h2>
              <p>Um token de acesso, para o time ler as tarefas e abrir PRs em rascunho. Nada é publicado sem você.</p>
              <form className="pv-linha" onSubmit={e => { e.preventDefault(); void conectar(); }}>
                <input className="pv-campo mono" type="password" placeholder="ghp_…" aria-label="Token do GitHub" autoComplete="off" value={token}
                  onChange={e => { setToken(e.target.value); if (gh.st !== 'parado') { setGh(PARADO); setRepo(null); } }} />
                {gh.st !== 'ok' && <button className="pv-ghost" disabled={gh.st === 'esperando'}>Conectar</button>}
              </form>
              {gh.st !== 'ok' && <a className="pv-link" href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noreferrer">Como criar o token</a>}
              <Estado c={gh} esperando="Buscando os seus repositórios…" />
              {gh.st === 'ok' && gh.repos && (
                <div className="pv-repos" role="radiogroup" aria-label="Repositório">
                  {gh.repos.map(r => (
                    <button key={r.name} role="radio" aria-checked={repo?.name === r.name} className={`pv-rp ${repo?.name === r.name ? 'on' : ''}`} onClick={() => { setRepo(r); setPasta(PARADO); }}>
                      <i /><span className="mono">{r.name}</span><small>{r.pushedAt ? (ago(r.pushedAt) === 'agora' ? 'atualizado agora' : `atualizado ${ago(r.pushedAt)}`) : ''}</small>
                    </button>
                  ))}
                  {repo && <div className="pv-br">Branch <code>{repo.branch}</code></div>}
                </div>
              )}
              <div className="pv-pe">
                <button className="pv-ghost" onClick={() => setPasso(1)}>Voltar</button>
                <span className="pv-vao" />
                <button className="pv-go" disabled={!repo} onClick={() => setPasso(3)}>Seguir</button>
              </div>
            </Folha>

            <Folha n={3} nome="Pasta" pos={pos(3)} ok={pasta.st === 'ok'}>
              <h2>Onde está o clone</h2>
              <p>A pasta do seu computador onde você rodou o <span className="mono">git clone</span>. É ali que o Dev trabalha.</p>
              <form className="pv-linha" onSubmit={e => { e.preventDefault(); void conferirPasta(); }}>
                <input className="pv-campo mono" aria-label="Pasta do clone" spellCheck={false} value={path}
                  onChange={e => { mexeu.current = true; setPath(e.target.value); setPasta(PARADO); }} />
                <button type="button" className="pv-ghost" disabled={abrindo || pasta.st === 'esperando'} onClick={escolher}>{abrindo ? 'Abrindo…' : 'Escolher'}</button>
              </form>
              <Estado c={pasta} esperando="Olhando a pasta…" ok={`✓ Encontrei o clone de ${repo?.name ?? ''} na branch ${pasta.branch ?? 'main'}.`} />
              <div className="pv-pe">
                <button className="pv-ghost" onClick={() => setPasso(2)}>Voltar</button>
                <span className="pv-vao" />
                {pasta.st !== 'ok' && <button className="pv-ghost" disabled={pasta.st === 'esperando' || !path.trim()} onClick={() => void conferirPasta()}>Conferir a pasta</button>}
                <button className="pv-go" disabled={pasta.st !== 'ok'} onClick={ler}>Ler o repositório</button>
              </div>
            </Folha>
          </div>

          <div className="pv-leitura" inert={passo !== 4} aria-hidden={passo !== 4}>
            <div className="lousa pv-quadro"><div className="pv-quadro-in">
              <div className="pv-quadro-h"><b>Backlog</b>{!leitura.pronta && !leitura.erro && <span>· lendo {repo?.name ?? 'o repositório'}…</span>}<em className="mono">{plural(contador, 'tarefa do GitHub', 'tarefas do GitHub')}</em></div>
              <div className="pv-cartoes">
                {leitura.tasks.slice(0, leitura.caiu).map((t, i) => <div key={t.number} className="pv-cartao" style={{ ['--r' as string]: `${((i * 37) % 9) - 4}deg` }}><b className="mono">#{t.number}</b>{t.title}</div>)}
              </div>
            </div></div>
            <div className="pv-colunas">
              <div><span className="pv-chip po">PO</span><b>Refinar</b><small>Tire uma tarefa do backlog para começar.</small></div>
              <div><span className="pv-chip tl">Tech Lead</span><b>Plano</b><small>Vazio por enquanto.</small></div>
              <div><span className="pv-chip dv">Dev</span><b>Construção</b><small>Vazio por enquanto.</small></div>
              <div><span className="pv-chip qa">QA</span><b>Teste</b><small>Vazio por enquanto.</small></div>
            </div>
            <div className={`pv-pronta ${leitura.pronta || leitura.erro ? 'on' : ''}`} role="status">
              {leitura.erro
                ? <><div><h3>Não consegui ler o repositório.</h3><p className="pv-erro">{leitura.erro}</p></div><button className="pv-go" onClick={ler}>Tentar de novo</button></>
                : <><div><h3>Sua mesa está pronta.</h3><p>{leitura.pronta && !leitura.total ? 'Nenhuma tarefa ainda: o Tech Lead ajuda a começar' : `${plural(leitura.total, 'tarefa', 'tarefas')} no backlog`} · {plural(leitura.docs, 'página', 'páginas')} na Documentação</p></div>
                  <button className="pv-go" onClick={irParaMesa} disabled={!leitura.pronta}>Ir para a Mesa</button></>}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

/** Uma folha de passo: a de cima é a do passo atual; as feitas ficam embaixo, desfocadas e sem clique. */
function Folha({ n, nome, pos, ok, children }: { n: number; nome: string; pos: string; ok: boolean; children: ReactNode }) {
  const viva = pos === 'cima';
  return (
    <article className={`pv-folha ${pos}`} inert={!viva} aria-hidden={!viva} aria-label={`${n} de 3 · ${nome}`}>
      <div className="pv-canhoto"><span className="mono">{n} de 3</span><span>·</span><b>{nome}</b></div>
      <div className="pv-corpo">{children}</div>
      {ok && <span className="pv-selo" aria-label="Feito">ok</span>}
    </article>
  );
}

function Estado({ c, esperando, ok }: { c: Conferir; esperando: string; ok?: string }) {
  if (c.st === 'esperando') return <div className="pv-espera" role="status"><span className="pv-pontos"><i /><i /><i /></span>{esperando}</div>;
  if (c.st === 'erro') return <div className="pv-erro" role="alert">{c.erro}</div>;
  if (c.st === 'ok' && ok) return <div className="pv-ok" role="status">{ok}</div>;
  return null;
}

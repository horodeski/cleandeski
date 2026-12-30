import { useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import type { Connection } from '@cleandeski/shared';
import { api } from '../../api/client';
import { useAction, useAppState, useConnection } from '../../api/hooks';
import { rel } from '../../lib/format';
import { useNow } from '../../lib/useNow';
import { Icon } from '../../ui/icons';
import { Code, ErrorNote } from '../../ui/kit';
import { Canhoto, Linha, Secao } from './partes';

/** O repositório, o token e a pasta ficam no .env, fora do alcance do navegador. Aqui, a folha diz o que trocar lá. */
const COMO: Record<string, ReactNode> = {
  repo: <>No arquivo <Code>.env</Code>, troque o <Code>GITHUB_REPO</Code> e o <Code>REPO_PATH</Code>. As tarefas deste repositório ficam guardadas: ponha em <Code>DATA_FILE</Code> o caminho de um arquivo novo, para não misturar. Depois, reinicie com <Code>npm run dev</Code>.</>,
  token: <>Crie um token novo no <a href="https://github.com/settings/personal-access-tokens" target="_blank" rel="noreferrer">GitHub</a>, troque o <Code>GITHUB_TOKEN</Code> no arquivo <Code>.env</Code> e reinicie com <Code>npm run dev</Code>.</>,
  pasta: <>No arquivo <Code>.env</Code>, troque o <Code>REPO_PATH</Code> pelo caminho completo do seu clone e reinicie com <Code>npm run dev</Code>.</>,
};

function status(c: Connection | undefined): { title: string; ready: string; warn: boolean } {
  if (!c) return { title: 'Conferindo as ligações…', ready: 'Um instante', warn: true };
  if (c.claude.status === 'mock') return { title: 'Modo de exemplo', ready: 'Sem Claude nem GitHub', warn: true };
  const gh = c.github.status === 'ok', cl = c.claude.status === 'ok';
  if (gh && cl) return { title: 'Tudo conectado', ready: 'Claude e GitHub prontos', warn: false };
  return { title: gh ? 'O Claude desconectou' : cl ? 'O GitHub desconectou' : 'O Claude e o GitHub desconectaram', ready: 'Veja como resolver no fim da folha', warn: true };
}

function Selo({ link, ok }: { link?: Connection['github']; ok: string }) {
  if (!link) return <span>conferindo…</span>;
  if (link.status === 'ok') return <><span className="cfg-selo">conectado</span><span>{ok}</span></>;
  return <><span className="cfg-selo warn">{link.status === 'mock' ? 'de exemplo' : 'desconectado'}</span><span>{link.note ?? 'nada sai do seu computador'}</span></>;
}

export function Projeto() {
  const { data: s } = useAppState();
  const { data: c, isError } = useConnection();
  const sync = useAction(api.sync);
  const nav = useNavigate();
  const [how, setHow] = useState<string>();
  const [help, setHelp] = useState(false);
  useNow(); // "há 6 min" anda com a folha aberta
  const last = rel(s?.syncedAt);
  const st = isError ? { title: 'O servidor não respondeu', ready: 'Confira se o npm run dev está rodando', warn: true } : status(c);
  const action = (id: string, label: string, name: string) => <button type="button" className="cfg-link" aria-label={name} aria-expanded={how === id} onClick={() => setHow(how === id ? undefined : id)}>{label}</button>;
  const more = (id: string) => how === id && <p>{COMO[id]}</p>;

  const buttons = (
    <div className="cfg-botoes">
      <button type="button" className="cfg-btn" disabled={sync.isPending} onClick={() => sync.mutate([])}><Icon name="refresh" size={14} />{sync.isPending ? 'Lendo…' : s && !s.syncedAt ? 'Ler as tarefas' : 'Ler de novo'}</button>
      <button type="button" className="cfg-btn pri" onClick={() => nav('/')}>Ver na Mesa</button>
    </div>
  );

  return (
    <>
      {sync.isPending
        ? <Canhoto warn title="Lendo o repositório…" sub="O PO e o Tech Lead vão usar a leitura nova.">{buttons}</Canhoto>
        : <Canhoto warn={st.warn} title={st.title} sub={`${st.ready} · ${s?.settings.repo ?? '—'} · ${s?.syncedAt ? `lido ${last}` : 'ainda não lido'}`}>{buttons}</Canhoto>}
      <div className="cfg-corpo">
        <ErrorNote error={sync.error} />
        <Secao title="Conexão" sub="De onde o time lê e onde ele trabalha.">
          <div className="cfg-linhas">
            <Linha label="Repositório" sub="no GitHub" action={action('repo', 'Trocar', 'Trocar o repositório')} more={more('repo')}><Valor>{s?.settings.repo ?? '—'}</Valor>{c?.branch && <Valor>{c.branch}</Valor>}</Linha>
            <Linha label="GitHub" sub="token de acesso" action={action('token', 'Renovar', 'Renovar o token do GitHub')} more={more('token')}><Selo link={c?.github} ok="lê tarefas e abre PRs em rascunho" /></Linha>
            <Linha label="Claude" sub="o login do Claude Code"><Selo link={c?.claude} ok="o mesmo login do seu computador" /></Linha>
            <Linha label="Pasta local" sub="onde o Dev trabalha" action={action('pasta', 'Escolher', 'Escolher a pasta local')} more={more('pasta')}><Valor>{s?.settings.repoPath ?? '—'}</Valor></Linha>
            <Linha label="Última leitura" sub="do repositório">{last}</Linha>
          </div>
        </Secao>
        <Secao title="Combinados" sub="Valem para todos os agentes. Não dá para desligar.">
          <p className="cfg-regra"><Icon name="lock" />Nada muda no repositório sem o seu ok.</p>
          <p className="cfg-regra"><Icon name="lock" />Todo PR abre em rascunho. Quem publica é você.</p>
        </Secao>
        <section className="cfg-ajuda">
          <button type="button" className="cfg-link" aria-expanded={help} onClick={() => setHelp(!help)}><Icon name={help ? 'cima' : 'down'} size={14} />Se o Claude ou o GitHub desconectar</button>
          {help && <ol>
            <li>Faça login no Claude Code no seu computador: <Code>claude</Code> e depois <Code>/login</Code>. O Cleandeski usa esse mesmo login.</li>
            <li>No arquivo <Code>.env</Code> do clone, confira <Code>AGENTS=claude</Code>, o <Code>GITHUB_TOKEN</Code> e o <Code>REPO_PATH</Code>.</li>
            <li>Reinicie com <Code>npm run dev</Code>.</li>
          </ol>}
        </section>
      </div>
    </>
  );
}
const Valor = ({ children }: { children: ReactNode }) => <span className="cfg-mono">{children}</span>;

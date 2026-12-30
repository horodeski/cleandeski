import { useNavigate } from 'react-router-dom';
import { api } from '../../api/client';
import { useAction, useAppState, useOverview } from '../../api/hooks';
import { Shell } from '../../app/Shell';
import { Button, Chip, Code, ErrorNote, Hero, KVs, Panel, Pill, Well } from '../../ui/kit';
import { isShallow, rel } from '../../lib/format';

/** Conectar o projeto: ler as issues e saber o que o time vai fazer. */
export function ConectarPage() {
  const { data: o } = useOverview();
  const { data: s } = useAppState();
  const sync = useAction(api.sync);
  const nav = useNavigate();
  const issues = s?.issues ?? [];
  const shallow = issues.filter(i => isShallow(i.body)).length;
  return (
    <Shell crumbs={['Configurações', 'Projeto']} hero={<Hero title="Projeto" sub="O repositório que o time lê e o Claude que ele usa." />}>
      <div className="col">
        <Panel title="Conectar um projeto" icon="branch">
          <ErrorNote error={sync.error} />
          <KVs rows={[
            ['Repositório', <Chip key="r">{o?.repo ?? '—'}</Chip>],
            ['Agentes', o?.agents === 'claude' ? <Pill key="a" tone="g">o seu Claude</Pill> : <Pill key="a" tone="a">modo de exemplo</Pill>],
            ['Clone local', <Code key="p">{s?.settings.repoPath ?? '—'}</Code>],
            ['Última leitura', rel(o?.syncedAt)],
          ]} />
          <KVs rows={[
            ['Tarefas abertas', <Chip key="i">{issues.length}</Chip>],
            ['Rasas', <span key="s" style={{ display: 'inline-flex', gap: 6 }}><Chip>{shallow}</Chip><Pill tone="a" dot={false}>pouca descrição</Pill></span>],
            ['Com critério de aceite', <Chip key="c">{issues.length - shallow}</Chip>],
          ]} />
          <div className="actions">
            <span className="grow">Nada muda no repositório sem o seu ok. PRs sempre em rascunho.</span>
            <Button icon="refresh" onClick={() => sync.mutate([])} disabled={sync.isPending}>{o?.syncedAt ? 'Ler de novo' : 'Ler as tarefas'}</Button>
            <Button primary icon="list" disabled={!issues.length} onClick={() => nav('/')}>Ver na Mesa</Button>
          </div>
        </Panel>
        <Panel title="Como ligar o seu Claude" icon="gear">
          <Well className="pad">
            <ol style={{ margin: 0, paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 6, color: 'var(--t2)' }}>
              <li>Faça login no Claude Code no seu computador (<Code>claude</Code> e depois <Code>/login</Code>). O cleandeski usa esse mesmo login.</li>
              <li>No arquivo <Code>.env</Code>, ponha <Code>AGENTS=claude</Code>, o <Code>GITHUB_TOKEN</Code> e o <Code>REPO_PATH</Code> do clone.</li>
              <li>Reinicie com <Code>npm run dev</Code>.</li>
            </ol>
          </Well>
        </Panel>
      </div>
    </Shell>
  );
}

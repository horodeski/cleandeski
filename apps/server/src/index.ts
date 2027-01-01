import { loadConfig } from './config';
import { EventBus } from './events';
import { StateStore } from './store/stateStore';
import { ImageStore } from './store/imageStore';
import { initialState } from './store/initialState';
import { MemoryGitHub, RestGitHub, type GitHub } from './github/github';
import { sampleState, sampleTasks } from './mock/sampleState';
import { sampleDocs } from './mock/sampleDocs';
import { LocalGit, MemoryGit, type Git } from './git/git';
import { ClaudeRunner } from './agents/claudeRunner';
import { MockRunner } from './agents/mockRunner';
import { Company } from './services/company';
import { LocalSite, SampleSite } from './services/site';
import { buildApp } from './http/app';
import { Setup, inspectFolder, listRepos, pickFolder, sampleSetup, writeEnv } from './services/setup';
import { homedir } from 'node:os';

const cfg = loadConfig();
const mock = cfg.agents === 'mock';
const bus = new EventBus();
const store = new StateStore(mock ? null : cfg.dataFile, (mock ? sampleState : initialState)(cfg.github.repo, cfg.repoPath));
const github: GitHub = mock ? new MemoryGitHub(sampleTasks()) : new RestGitHub(cfg.github.repo, cfg.github.token);
const git: Git = mock ? new MemoryGit(sampleDocs()) : new LocalGit(cfg.repoPath, cfg.worktreesPath);
const runner = mock ? new MockRunner(2500) : new ClaudeRunner(cfg.repoPath, cfg.models);
const company = new Company(store, github, git, runner, bus, new ImageStore(cfg.imagesDir), mock ? SampleSite : new LocalSite());

// O .env é quem manda: o repositório e a pasta da tela são os que o servidor usa.
store.update(s => { s.settings.repo = cfg.github.repo; s.settings.repoPath = cfg.repoPath; });
company.recover();
company.tick();
setInterval(() => company.tick(), 60_000);

// Sem token, repositório ou pasta, a web abre na primeira vez. Ao terminar, tudo vai para o .env e o app se liga sem reiniciar.
let configured = cfg.configured;
const envFile = new URL('../../../.env', import.meta.url).pathname;
const setup = new Setup(company, mock
  ? { configured: () => configured, ...sampleSetup(() => { configured = true; }) }
  : {
      configured: () => configured,
      home: homedir(),
      claudeOk: () => runner.loggedIn(),
      listRepos: token => listRepos(token),
      inspect: inspectFolder,
      pickFolder: start => pickFolder(start),
      connect: async c => {
        writeEnv(envFile, { GITHUB_TOKEN: c.token, GITHUB_REPO: c.repo, REPO_PATH: c.path }, new URL('../../../.env.example', import.meta.url).pathname);
        Object.assign(process.env, { GITHUB_TOKEN: c.token, GITHUB_REPO: c.repo, REPO_PATH: c.path });
        company.reconnect(new RestGitHub(c.repo, c.token), new LocalGit(c.path, cfg.worktreesPath), new ClaudeRunner(c.path, cfg.models));
        store.update(s => { s.settings.repo = c.repo; s.settings.repoPath = c.path; });
        configured = true;
      },
    });

const app = buildApp(company, bus, setup, { models: cfg.models, worktrees: cfg.worktreesPath });
await app.listen({ port: cfg.port, host: '127.0.0.1' });
console.log(`cleandeski · http://127.0.0.1:${cfg.port} · agentes: ${cfg.agents} · repo: ${cfg.github.repo}${mock ? '' : ` em ${cfg.repoPath}`}`);
// Lê as issues ao iniciar. Se o GitHub falhar, o app abre com a última leitura, e "Ler as issues" tenta de novo.
if (!configured) console.log('cleandeski · falta configurar: abra a web e siga a primeira vez');
else try {
  const { issues } = await company.sync();
  console.log(`cleandeski · ${issues} tarefas lidas`);
} catch (e) {
  console.error(`cleandeski · não li as tarefas: ${e instanceof Error ? e.message : String(e)}`);
}

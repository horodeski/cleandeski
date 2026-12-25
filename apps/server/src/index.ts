import { loadConfig } from './config';
import { EventBus } from './events';
import { StateStore } from './store/stateStore';
import { initialState } from './store/initialState';
import { MemoryGitHub, RestGitHub, type GitHub } from './github/github';
import { SAMPLE_ISSUES } from './github/sampleIssues';
import { LocalGit, MemoryGit, type Git } from './git/git';
import { ClaudeRunner } from './agents/claudeRunner';
import { MockRunner } from './agents/mockRunner';
import { Company } from './services/company';
import { buildApp } from './http/app';

const cfg = loadConfig();
const mock = cfg.agents === 'mock';
const bus = new EventBus();
const store = new StateStore(mock ? null : cfg.dataFile, initialState(cfg.github.repo, cfg.repoPath));
const github: GitHub = mock ? new MemoryGitHub(SAMPLE_ISSUES) : new RestGitHub(cfg.github.repo, cfg.github.token);
const git: Git = mock ? new MemoryGit() : new LocalGit(cfg.repoPath, cfg.worktreesPath);
const runner = mock ? new MockRunner() : new ClaudeRunner(cfg.repoPath, cfg.models);
const company = new Company(store, github, git, runner, bus);

company.recover();

const app = buildApp(company, bus);
await app.listen({ port: cfg.port, host: '127.0.0.1' });
console.log(`cleandeski · http://127.0.0.1:${cfg.port} · agentes: ${cfg.agents} · repo: ${cfg.github.repo}${mock ? '' : ` em ${cfg.repoPath}`}`);
// Lê as issues ao iniciar. Se o GitHub falhar, o app abre com a última leitura, e "Ler as issues" tenta de novo.
try {
  const { issues } = await company.sync();
  console.log(`cleandeski · ${issues} issues lidas`);
} catch (e) {
  console.error(`cleandeski · não li as issues: ${e instanceof Error ? e.message : String(e)}`);
}

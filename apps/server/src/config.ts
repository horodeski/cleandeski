export type AgentsMode = 'claude' | 'mock';

export interface Config {
  port: number;
  agents: AgentsMode;
  models: { big: string; fast: string };
  github: { token: string; repo: string };
  repoPath: string;
  /** Onde ficam as pastas das issues. Sem valor, ao lado do clone: <clone>-worktrees. */
  worktreesPath?: string;
  dataFile: string;
  /** Falta configurar? Sem token, repositório ou pasta, o app abre na primeira vez. */
  configured: boolean;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const agents = env.AGENTS === 'mock' ? 'mock' : 'claude';
  return {
    port: Number(env.PORT ?? 4317),
    agents,
    models: { big: env.MODEL_BIG ?? 'claude-opus-5-5', fast: env.MODEL_FAST ?? 'claude-sonnet-5-5' },
    github: { token: env.GITHUB_TOKEN ?? '', repo: env.GITHUB_REPO ?? 'horodeski/workspace' },
    repoPath: env.REPO_PATH ?? process.cwd(),
    worktreesPath: env.WORKTREES_PATH || undefined,
    dataFile: env.DATA_FILE ?? new URL('../data/state.json', import.meta.url).pathname,
    configured: env.SETUP === '1' ? false : agents === 'mock' || Boolean(env.GITHUB_TOKEN && env.GITHUB_REPO && env.REPO_PATH),
  };
}

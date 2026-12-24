export type AgentsMode = 'claude' | 'mock';

export interface Config {
  port: number;
  agents: AgentsMode;
  models: { big: string; fast: string };
  github: { token: string; repo: string };
  repoPath: string;
  dataFile: string;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const agents = env.AGENTS === 'mock' ? 'mock' : 'claude';
  return {
    port: Number(env.PORT ?? 4317),
    agents,
    models: { big: env.MODEL_BIG ?? 'claude-opus-5-5', fast: env.MODEL_FAST ?? 'claude-sonnet-5-5' },
    github: { token: env.GITHUB_TOKEN ?? '', repo: env.GITHUB_REPO ?? 'horodeski/workspace' },
    repoPath: env.REPO_PATH ?? process.cwd(),
    dataFile: env.DATA_FILE ?? new URL('../data/state.json', import.meta.url).pathname,
  };
}

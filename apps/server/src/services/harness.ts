import { SKIPPABLE, STANDARD_LABEL, parsePage, sectionOf, spentOn, statusOf, type HarnessView, type RoleId, type State } from '@cleandeski/shared';
import { BLOCKED_LABELS, TOOLS } from '../agents/claudeRunner';
import type { AgentMode } from '../agents/runner';
import { SYSTEM } from '../agents/prompts';
import type { DocFolder } from '../git/git';

/** Como cada papel trabalha. Tem que bater com as chamadas de `ask()` em company.ts: o teste confere. */
export const ROLE_MODE: Record<RoleId, { mode: AgentMode; desk: boolean }> = {
  po: { mode: 'read', desk: false },
  tl: { mode: 'read', desk: true },
  dv: { mode: 'write', desk: true },
  qa: { mode: 'test', desk: true },
};

export interface HarnessInfo { models: { big: string; fast: string }; worktrees?: string }

/**
 * O harness deste projeto, para a tela Harness: o que cada agente recebe, o que pode fazer e os limites que valem para todos.
 * Lê os mesmos lugares que o `ask()` usa para montar o pacote. É uma função pura.
 */
export function buildHarness(s: State, folder: DocFolder | null, info: HarnessInfo): HarnessView {
  const filled = (Object.keys(STANDARD_LABEL) as Array<keyof typeof STANDARD_LABEL>).filter(k => s.settings.standards?.[k]?.trim());
  let decisions = 0, rules = 0, others = 0;
  for (const f of folder?.files ?? []) {
    const status = statusOf(f.path, parsePage(f.text).meta);
    if (status) { if (status === 'aceita') decisions++; }
    else if (sectionOf(f.path) === 'Regras de negócio') rules++;
    else others++;
  }
  return {
    repo: s.settings.repo,
    models: info.models,
    roles: (['po', 'tl', 'dv', 'qa'] as const).map(role => {
      const set = s.settings.roles[role], model = set?.model ?? 'big', { mode, desk } = ROLE_MODE[role];
      return { role, enabled: set?.enabled !== false, skip: (set?.skip ?? []).filter(k => SKIPPABLE[role].includes(k)), skippable: SKIPPABLE[role], model, modelName: info.models[model], mode, tools: TOOLS[mode], desk, manual: SYSTEM[role] };
    }),
    standards: filled.map(k => STANDARD_LABEL[k]),
    docs: { branch: folder?.branch ?? null, decisions, rules, others },
    limitUsd: s.settings.prefs.limitUsd,
    spentUsd: spentOn(s.usage),
    blocked: BLOCKED_LABELS,
    worktrees: info.worktrees ?? `${s.settings.repoPath.replace(/\/+$/, '')}-worktrees`,
  };
}

import { describe, expect, it } from 'vitest';
import { SKIPPABLE, Skip, type RoleId } from '@cleandeski/shared';
import { toolPolicy } from '../src/agents/claudeRunner';
import { ROLE_MODE } from '../src/services/harness';
import { answerAll, setup, toPlan } from './helpers';

const subsets = <T,>(xs: T[]): T[][] => xs.reduce<T[][]>((acc, x) => acc.concat(acc.map(a => [...a, x])), [[]]);
const SAMPLES: Array<[string, Record<string, unknown>]> = [
  ['Read', { file_path: 'a.ts' }], ['Grep', { pattern: 'x' }], ['Glob', { pattern: '*.ts' }], ['Edit', { file_path: 'a.ts' }], ['Write', { file_path: '../fora.ts' }],
  ['Bash', { command: 'npm test' }], ['Bash', { command: 'npx playwright test' }], ['Bash', { command: 'npx playwright install' }], ['Write', { file_path: '/desk/e2e/a.spec.ts' }], ['Edit', { file_path: '/desk/src/a.ts' }], ['Bash', { command: 'git diff' }], ['Bash', { command: 'git commit -m x' }], ['Bash', { command: 'npm install' }],
  ['Bash', { command: 'git push' }], ['Bash', { command: 'curl https://x.dev' }], ['Bash', { command: 'rm -rf ~' }], ['WebFetch', { url: 'https://x.dev' }],
];

describe('Time: o que a pessoa tira de um papel', () => {
  it('nenhuma escolha libera o que o papel não fazia', () => {
    for (const role of Object.keys(ROLE_MODE) as RoleId[]) {
      const { mode } = ROLE_MODE[role];
      for (const skip of subsets(Skip.options)) {
        for (const [tool, input] of SAMPLES) {
          const before = toolPolicy(mode, tool, input, '/desk').ok, after = toolPolicy(mode, tool, input, '/desk', skip).ok;
          if (after) expect(before, `${role} ${tool} ${JSON.stringify(input)} ${skip}`).toBe(true);
        }
      }
    }
  });

  it('push, rede e apagar continuam recusados com qualquer escolha', () => {
    for (const skip of subsets(Skip.options)) for (const command of ['git push', 'curl x', 'wget x', 'rm -rf /', 'gh pr list', 'npm publish', 'npx playwright install'])
      expect(toolPolicy('write', 'Bash', { command }, '/desk', skip).ok).toBe(false);
  });

  it('cada opção tira de verdade o que diz', () => {
    expect(toolPolicy('read', 'Grep', { pattern: 'x' }, '/d', ['search'])).toEqual({ ok: false, why: 'Você tirou o procurar deste papel em Time.' });
    expect(toolPolicy('read', 'Read', { file_path: 'a' }, '/d', ['search']).ok).toBe(true);
    expect(toolPolicy('write', 'Bash', { command: 'npm test' }, '/d', ['commands']).ok).toBe(false);
    expect(toolPolicy('write', 'Bash', { command: 'git commit -m "x"' }, '/d', ['commands']).ok).toBe(true);
    expect(toolPolicy('test', 'Bash', { command: 'npm test' }, '/d', ['tests']).ok).toBe(false);
    expect(toolPolicy('test', 'Bash', { command: 'git diff' }, '/d', ['tests']).ok).toBe(true);
    expect(toolPolicy('test', 'Bash', { command: 'git diff' }, '/d', ['git']).ok).toBe(false);
  });

  it('o que o papel não deixa tirar não é guardado, e o Dev não desliga', async () => {
    const { company } = await setup();
    const s = company.updateSettings({ roles: { ...company.state.settings.roles, po: { enabled: true, model: 'fast', skip: ['search', 'commands', 'docs'] }, dv: { enabled: false, model: 'fast', skip: ['commands', 'search'] } } });
    expect(s.roles.po).toMatchObject({ model: 'fast', skip: ['search', 'docs'] });
    expect(s.roles.dv).toMatchObject({ enabled: true, skip: ['commands'] });
    expect(SKIPPABLE.dv).not.toContain('search');
  });

  it('sem os padrões e as decisões, o pacote do papel sai sem eles', async () => {
    const { company, runner, git } = await setup();
    git.files.push({ path: 'adr/0001-x.md', text: '---\nstatus: aceita\n---\n\n# 0001 · Folhas\n\nUsar folhas.\n', rev: 'r', at: '2026-12-31T10:00:00Z', author: 'G' });
    company.updateSettings({ standards: { architecture: 'uma pasta por tela', design: '', code: '', tests: '', avoid: '' } });
    company.updateSettings({ roles: { ...company.state.settings.roles, tl: { enabled: true, model: 'big', skip: ['standards', 'docs'] } } });
    const seen: Record<string, { std: boolean; docs: boolean; skip: Skip[] }> = {};
    const run = runner.run.bind(runner);
    runner.run = async req => { seen[req.role] = { std: req.system.includes('uma pasta por tela'), docs: req.system.includes('Usar folhas.'), skip: req.skip ?? [] }; return run(req); };
    await toPlan(company, 33);
    answerAll(company, 'plan', 33); company.approvePlan(33); await company.idle();
    expect(seen.po).toMatchObject({ std: true, docs: true });
    expect(seen.tl).toEqual({ std: false, docs: false, skip: ['standards', 'docs'] });
    expect(seen.dv).toMatchObject({ std: true, docs: true });
  });

  it('o harness mostra o que foi tirado', async () => {
    const { company } = await setup();
    company.updateSettings({ roles: { ...company.state.settings.roles, qa: { enabled: true, model: 'big', skip: ['git'] } } });
    const h = await company.harness({ models: { big: 'claude-opus-5-5', fast: 'claude-sonnet-5-5' } });
    expect(h.roles.find(r => r.role === 'qa')).toMatchObject({ skip: ['git'], skippable: SKIPPABLE.qa });
  });
});

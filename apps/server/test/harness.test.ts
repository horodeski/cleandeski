import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BLOCKED_LABELS, bashPolicy } from '../src/agents/claudeRunner';
import { ROLE_MODE, buildHarness } from '../src/services/harness';
import { buildApp } from '../src/http/app';
import { setup } from './helpers';

const info = { models: { big: 'claude-opus-5-5', fast: 'claude-sonnet-5-5' } };

describe('harness', () => {
  it('cada comando bloqueado que a tela mostra é bloqueado de verdade', () => {
    const sample: Record<string, string> = { 'git push': 'git push origin main', 'git reset --hard': 'git reset --hard HEAD~1', 'rm -rf / ou ~': 'rm -rf ~', curl: 'curl https://x.dev', wget: 'wget x', 'npm publish': 'npm publish', gh: 'gh pr list', 'playwright install': 'npx playwright install chromium' };
    for (const label of BLOCKED_LABELS) {
      expect(sample[label], label).toBeDefined();
      expect(bashPolicy('write', sample[label]!).ok, label).toBe(false);
    }
  });

  it('o modo de cada papel bate com o que o company pede', () => {
    const src = readFileSync(new URL('../src/services/company.ts', import.meta.url), 'utf8');
    for (const [role, { mode, desk }] of Object.entries(ROLE_MODE)) {
      const call = src.match(new RegExp(`this\\.ask\\(n, \\{ role: '${role}', mode: '(\\w+)'(, cwd: desk\\.dir)?`));
      expect(call, role).not.toBeNull();
      expect(call![1], role).toBe(mode);
      expect(Boolean(call![2]), role).toBe(desk);
    }
  });

  it('mostra o pacote do projeto: padrões preenchidos, docs que entram e o gasto de hoje', async () => {
    const { company, git } = await setup();
    company.state.settings.standards = { architecture: 'Uma pasta por tela.', design: '', code: '', tests: 'Teste em toda tela.', avoid: '' };
    const f = (path: string, text: string) => ({ path, text, rev: 'r', at: '2026-12-31T10:00:00Z', author: 'Geovana' });
    git.files.push(f('adr/0001-uma-folha.md', '---\nstatus: aceita\n---\n\n# 0001 · Uma folha\n'), f('adr/0002-outra.md', '---\nstatus: proposta\n---\n\n# 0002 · Outra\n'), f('regras/excluir.md', '# Excluir pede confirmação\n'));
    const h = await company.harness(info);
    expect(h.standards).toEqual(['Arquitetura', 'Testes']);
    expect(h.docs).toMatchObject({ branch: 'main', decisions: 1 });
    expect(h.roles.map(r => [r.role, r.mode, r.desk])).toEqual([['po', 'read', false], ['tl', 'read', true], ['dv', 'write', true], ['qa', 'test', true]]);
    expect(h.roles.find(r => r.role === 'dv')!.tools).toContain('Edit');
    expect(h.roles.find(r => r.role === 'po')!.tools).not.toContain('Edit');
    expect(h.roles[0]!.manual).toMatch(/Você é o PO/);
    expect(h.worktrees).toBe('/tmp/ws-worktrees');
    expect(h.spentUsd).toBe(0);
  });

  it('sem docs/, mostra o resto', () => {
    const { roles } = buildHarness({ settings: { repo: 'a/b', repoPath: '/x', roles: {}, prefs: { limitUsd: 5 } }, usage: [] } as never, null, info);
    expect(roles).toHaveLength(4);
  });

  it('a rota devolve o harness', async () => {
    const { company, bus } = await setup();
    const r = await buildApp(company, bus, undefined, info).inject({ method: 'GET', url: '/api/harness' });
    expect(r.statusCode).toBe(200);
    expect(r.json().roles[2]).toMatchObject({ role: 'dv', modelName: expect.stringMatching(/claude/) });
  });
});

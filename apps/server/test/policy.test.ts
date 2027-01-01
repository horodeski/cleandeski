import { describe, expect, it } from 'vitest';
import { bashPolicy, describeTool } from '../src/agents/claudeRunner';
import { explainFailure, outputSchema, spentOf, startsAnswer, toolPolicy } from '../src/agents/claudeRunner';
import { BuildDraft, PlanDraft, ProposalDraft, ReviewDraft } from '@cleandeski/shared';

describe('o que cada papel pode rodar', () => {
  it('ninguém faz push nem acessa a rede', () => {
    expect(bashPolicy('write', 'git push origin main').ok).toBe(false);
    expect(bashPolicy('write', 'curl https://x').ok).toBe(false);
    expect(bashPolicy('test', 'rm -rf /').ok).toBe(false);
  });
  it('o Dev pode rodar testes e fazer commit', () => {
    expect(bashPolicy('write', 'npm test').ok).toBe(true);
    expect(bashPolicy('write', 'git add -A && git commit -m "x"').ok).toBe(true);
  });
  it('o QA só roda testes e lê o git', () => {
    expect(bashPolicy('test', 'npx vitest run').ok).toBe(true);
    expect(bashPolicy('test', 'git diff main...HEAD').ok).toBe(true);
    expect(bashPolicy('test', 'node scripts/migrate.js').ok).toBe(false);
  });
  it('PO e Tech Lead não rodam nada', () => {
    expect(bashPolicy('read', 'npm test').ok).toBe(false);
  });
  it('descreve as ferramentas em português curto', () => {
    expect(describeTool('Read', { file_path: '/a/b/src/x.ts' })).toBe('Leu src/x.ts');
  });
  it('percebe quando a resposta começa a ser escrita, e não confunde com uma leitura', () => {
    const start = (name: string) => ({ type: 'content_block_start', index: 0, content_block: { type: 'tool_use', id: 't', name, input: {} } }) as unknown as Parameters<typeof startsAnswer>[0];
    expect(startsAnswer(start('StructuredOutput'))).toBe(true);
    expect(startsAnswer(start('Read'))).toBe(false);
  });
});

describe('formato enviado ao Claude', () => {
  it('usa o draft-07: o Claude Code recusa o 2020-12', () => {
    for (const schema of [ProposalDraft, PlanDraft, BuildDraft, ReviewDraft]) {
      expect(outputSchema(schema)).toMatchObject({ $schema: 'http://json-schema.org/draft-07/schema#', type: 'object' });
    }
  });
});

it('login expirado vira uma mensagem que diz o que fazer', () => {
  expect(explainFailure('Failed to authenticate: OAuth session expired and could not be refreshed.')).toMatch(/claude auth login/);
  expect(explainFailure('Usage limit reached')).toContain('Usage limit reached');
});

it('cada papel só usa as suas ferramentas, e sempre pode responder', () => {
  expect(toolPolicy('read', 'Read', {}).ok).toBe(true);
  expect(toolPolicy('read', 'Bash', { command: 'ls' }).ok).toBe(false);
  expect(toolPolicy('test', 'Edit', {}).ok).toBe(false);
  expect(toolPolicy('write', 'Bash', { command: 'git push' }).ok).toBe(false);
  expect(toolPolicy('write', 'mcp__github__create_issue', {}).ok).toBe(false);
  expect(toolPolicy('read', 'StructuredOutput', {}).ok).toBe(true);
});

describe('consumo', () => {
  it('soma todos os modelos, com o que veio do cache', () => {
    const m = { inputTokens: 10, outputTokens: 5, cacheReadInputTokens: 100, cacheCreationInputTokens: 20, webSearchRequests: 0, costUSD: 0.1, contextWindow: 0, maxOutputTokens: 0 };
    expect(spentOf({ total_cost_usd: 0.2, modelUsage: { a: m, b: m } })).toEqual({ costUsd: 0.2, inputTokens: 260, outputTokens: 10 });
  });
});

describe('a pasta da issue', () => {
  it('o Dev só edita dentro dela', () => {
    const edit = (file_path: string) => toolPolicy('write', 'Edit', { file_path }, '/ws-worktrees/37').ok;
    expect(edit('/ws-worktrees/37/src/a.ts')).toBe(true);
    expect(edit('src/a.ts')).toBe(true);
    expect(edit('/ws/src/a.ts')).toBe(false);
    expect(edit('/ws-worktrees/370/src/a.ts')).toBe(false);
    expect(edit('../38/src/a.ts')).toBe(false);
  });
});

describe('o que a pessoa tira em Time', () => {
  it('só acrescenta recusas: o bloqueio de push e rede vem antes de tudo', () => {
    expect(bashPolicy('write', 'git push', ['commands']).ok).toBe(false);
    expect(bashPolicy('write', 'git commit -m "x"', ['commands']).ok).toBe(true);
    expect(bashPolicy('write', 'npm test', ['commands'])).toEqual({ ok: false, why: 'Você tirou o rodar comandos do Dev em Time. Ele só faz commit.' });
    expect(bashPolicy('test', 'npm test', ['tests'])).toEqual({ ok: false, why: 'Você tirou o rodar testes do QA em Time.' });
    expect(bashPolicy('read', 'ls', ['search']).ok).toBe(false);
  });
});

describe('o QA no navegador', () => {
  it('roda o Playwright e só escreve em e2e/', () => {
    expect(bashPolicy('test', 'npx playwright test').ok).toBe(true);
    expect(bashPolicy('test', 'npx playwright install chromium').ok).toBe(false);
    expect(bashPolicy('write', 'npx playwright install').ok).toBe(false);
    expect(toolPolicy('test', 'Write', { file_path: '/desk/e2e/link.spec.ts' }, '/desk').ok).toBe(true);
    expect(toolPolicy('test', 'Edit', { file_path: '/desk/src/app.ts' }, '/desk')).toEqual({ ok: false, why: 'O QA só escreve testes, na pasta e2e/.' });
    expect(toolPolicy('test', 'Write', { file_path: '/desk/e2e/../src/app.ts' }, '/desk').ok).toBe(false);
    expect(toolPolicy('test', 'Write', { file_path: '/outra/e2e/x.spec.ts' }, '/desk').ok).toBe(false);
  });
  it('sem o navegador em Time, não roda nem escreve', () => {
    expect(bashPolicy('test', 'npx playwright test', ['e2e']).ok).toBe(false);
    expect(bashPolicy('test', 'npm test', ['e2e']).ok).toBe(true);
    expect(toolPolicy('test', 'Write', { file_path: '/desk/e2e/a.spec.ts' }, '/desk', ['e2e']).ok).toBe(false);
  });
  it('o Dev e o PO não ganham o Playwright por tabela', () => {
    expect(toolPolicy('read', 'Write', { file_path: '/desk/e2e/a.spec.ts' }, '/desk').ok).toBe(false);
    expect(bashPolicy('read', 'npx playwright test').ok).toBe(false);
  });
});

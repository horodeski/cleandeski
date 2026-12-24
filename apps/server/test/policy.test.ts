import { describe, expect, it } from 'vitest';
import { bashPolicy, describeTool } from '../src/agents/claudeRunner';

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
  it('PO, Scrum e Tech Lead não rodam nada', () => {
    expect(bashPolicy('read', 'npm test').ok).toBe(false);
  });
  it('descreve as ferramentas em português curto', () => {
    expect(describeTool('Read', { file_path: '/a/b/src/x.ts' })).toBe('Leu src/x.ts');
  });
});

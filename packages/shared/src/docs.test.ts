import { describe, expect, it } from 'vitest';
import { isDocPath, nextAdr, parsePage, sectionOf, setMeta, shortTitle, statusOf, writePage } from './docs';

const SOURCE = `---
status: proposta
autor: Tech Lead
---

# 0005 · Guias no cliente

Um texto com **negrito**
em duas linhas.

## Decisão

> Encaixa a até 6 px.

- um
  - dentro
1. dois

\`\`\`ts
const a = 1;

const b = 2;
\`\`\`

| a | b |
|---|---|
| 1 | 2 |
`;
const same = (p = parsePage(SOURCE)) => p.blocks.map(b => ({ kind: b.kind, text: b.text, mark: b.mark, from: b }));

describe('docs', () => {
  it('separa o cabeçalho, o título e os trechos', () => {
    const p = parsePage(SOURCE);
    expect(p.meta).toEqual({ status: 'proposta', autor: 'Tech Lead' });
    expect(p.title).toBe('0005 · Guias no cliente');
    expect(p.blocks.map(b => [b.kind, b.text])).toEqual([
      ['p', 'Um texto com **negrito** em duas linhas.'], ['h', 'Decisão'], ['rule', 'Encaixa a até 6 px.'], ['li', 'um'], ['li', 'dentro'], ['li', 'dois'],
      ['code', 'const a = 1;\n\nconst b = 2;'], ['raw', '| a | b |\n|---|---|\n| 1 | 2 |'],
    ]);
  });

  it('salvar sem mexer devolve o arquivo igual, e uma mudança só mexe no trecho dela', () => {
    const p = parsePage(SOURCE);
    expect(writePage(p, p.title, same(p))).toBe(SOURCE);
    const e = same(p);
    e[2]!.text = 'Encaixa a até 8 px.';
    expect(writePage(p, p.title, e)).toBe(SOURCE.replace('6 px', '8 px'));
  });

  it('um item novo entra na lista, e um trecho vazio sai', () => {
    const p = parsePage('# T\n\n- a\n- b\n\nfim\n');
    const [a, b, c] = same(p) as [ReturnType<typeof same>[0], ReturnType<typeof same>[0], ReturnType<typeof same>[0]];
    expect(writePage(p, 'T', [a, { kind: 'li', mark: '- ', text: 'novo' }, b, { ...c, text: '' }])).toBe('# T\n\n- a\n- novo\n- b\n');
  });

  it('lê o status, a seção e o título curto', () => {
    expect(statusOf('adr/0001-x.md', {})).toBe('aceita');
    expect(statusOf('adr/0001-x.md', { status: 'Proposta' })).toBe('proposta');
    expect(statusOf('regras/x.md', {})).toBeUndefined();
    expect(['README.md', 'adr/1.md', 'regras/a.md', 'guias/a.md', 'CHANGELOG.md'].map(sectionOf)).toEqual(['Visão geral', 'Decisões', 'Regras de negócio', 'Guias', 'Histórico']);
    expect(shortTitle('0005 · Guias')).toBe('Guias');
    expect(nextAdr(['adr/0004-a.md', 'README.md'])).toBe('0005');
  });

  it('troca o status sem perder o resto', () => {
    expect(setMeta(SOURCE, { status: 'aceita' })).toBe(SOURCE.replace('status: proposta', 'status: aceita'));
    expect(setMeta('# T\n', { status: 'aceita' })).toBe('---\nstatus: aceita\n---\n\n# T\n');
  });

  it('não deixa sair de docs/', () => {
    expect(['regras/anexos.md', 'README.md', 'guias/configuração.md'].every(isDocPath)).toBe(true);
    expect(['../x.md', '/etc/x.md', 'a/../b.md', '.git/x.md', 'x.sh', 'a//b.md'].some(isDocPath)).toBe(false);
  });
});

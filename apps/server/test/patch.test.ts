import { describe, expect, it } from 'vitest';
import { parsePatch } from '../src/git/patch';

describe('ler o diff', () => {
  it('numera as linhas de antes e de depois, mesmo quando o código parece cabeçalho', () => {
    const [f] = parsePatch(['diff --git a/q.sql b/q.sql', '--- a/q.sql', '+++ b/q.sql', '@@ -4,3 +4,3 @@ select', ' a', '--- velho', '+++ novo', ' b', '\\ No newline at end of file', ''].join('\n'));
    expect(f).toMatchObject({ path: 'q.sql', status: 'modified', additions: 1, deletions: 1 });
    expect(f!.lines).toEqual([
      { kind: 'hunk', text: 'select' },
      { kind: 'ctx', text: 'a', old: 4, new: 4 },
      { kind: 'del', text: '-- velho', old: 5 },
      { kind: 'add', text: '++ novo', new: 5 },
      { kind: 'ctx', text: 'b', old: 6, new: 6 },
    ]);
  });
  it('corta um arquivo enorme, mas conta tudo', () => {
    const [f] = parsePatch(`diff --git a/x b/x\n@@ -0,0 +1,2000 @@\n${'+x\n'.repeat(2000)}`);
    expect(f).toMatchObject({ additions: 2000, truncated: true });
    expect(f!.lines).toHaveLength(1500);
  });
});

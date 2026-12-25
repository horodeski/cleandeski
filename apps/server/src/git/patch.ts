import type { FileChange } from '@cleandeski/shared';

/** Acima disto, a tela mostra só o começo do arquivo. */
const MAX_LINES = 1500;

/** Lê a saída do `git diff` e separa por arquivo, com o número de cada linha. */
export function parsePatch(patch: string): FileChange[] {
  const files: FileChange[] = [];
  let f: FileChange | undefined;
  let old = 0, now = 0, oldLeft = 0, newLeft = 0;
  const add = (line: FileChange['lines'][number]) => { if (f!.lines.length < MAX_LINES) f!.lines.push(line); else f!.truncated = true; };
  const name = (s: string) => s.replace(/\t$/, '').replace(/^[ab]\//, '');

  for (const raw of patch.split('\n')) {
    // Dentro de um trecho, as contagens dizem o que é código: uma linha tirada pode começar com "-- ".
    if (f && (oldLeft > 0 || newLeft > 0)) {
      const text = raw.slice(1).replace(/\r$/, '');
      if (raw[0] === '+') { f.additions++; newLeft--; add({ kind: 'add', text, new: now++ }); }
      else if (raw[0] === '-') { f.deletions++; oldLeft--; add({ kind: 'del', text, old: old++ }); }
      else if (raw[0] !== '\\') { oldLeft--; newLeft--; add({ kind: 'ctx', text, old: old++, new: now++ }); }
      continue;
    }
    if (raw.startsWith('diff --git ')) {
      // Os dois nomes são iguais, a não ser num arquivo renomeado, que traz as linhas "rename".
      const names = raw.slice('diff --git '.length);
      f = { path: name(names.slice(0, (names.length - 1) / 2)), status: 'modified', additions: 0, deletions: 0, binary: false, eol: false, truncated: false, lines: [] };
      files.push(f);
      continue;
    }
    if (!f) continue;
    const hunk = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@ ?(.*)$/.exec(raw);
    if (hunk) {
      old = Number(hunk[1]); oldLeft = Number(hunk[2] ?? 1); now = Number(hunk[3]); newLeft = Number(hunk[4] ?? 1);
      add({ kind: 'hunk', text: hunk[5] ?? '' });
    } else if (raw.startsWith('new file')) f.status = 'added';
    else if (raw.startsWith('deleted file')) f.status = 'deleted';
    else if (raw.startsWith('rename from ')) { f.status = 'renamed'; f.from = raw.slice('rename from '.length); }
    else if (raw.startsWith('rename to ')) f.path = raw.slice('rename to '.length);
    else if (raw.startsWith('Binary files ')) f.binary = true;
  }
  return files;
}

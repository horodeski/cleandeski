import { beforeEach, describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { LocalGit } from '../src/git/git';

let clone: string;
let git: LocalGit;
const sh = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();

beforeEach(() => {
  clone = join(realpathSync(mkdtempSync(join(tmpdir(), 'cleandeski-git-'))), 'repo');
  mkdirSync(join(clone, 'api'), { recursive: true });
  sh(clone, 'init', '-q', '-b', 'main'); sh(clone, 'config', 'user.email', 't@t'); sh(clone, 'config', 'user.name', 't');
  writeFileSync(join(clone, 'a.txt'), 'um\n');
  writeFileSync(join(clone, '.gitignore'), '.env\n.env.production\n');
  sh(clone, 'add', '.'); sh(clone, 'commit', '-qm', 'inicio');
  git = new LocalGit(clone);
});

describe('LocalGit, com git de verdade', () => {
  it('abre duas pastas sem tocar no clone, mesmo com mudanças sem commit', async () => {
    writeFileSync(join(clone, 'a.txt'), 'meu trabalho\n');
    const [x, y] = await Promise.all([git.openWorktree('cleandeski/1-x'), git.openWorktree('cleandeski/2-y')]);
    expect(x.dir).toBe(`${clone}-worktrees/1-x`);
    expect(y.dir).not.toBe(x.dir);
    expect(x.cloneDirty).toBe(true);
    expect(readFileSync(join(x.dir, 'a.txt'), 'utf8')).toBe('um\n');
    expect(readFileSync(join(clone, 'a.txt'), 'utf8')).toBe('meu trabalho\n');
    expect(sh(clone, 'branch', '--show-current')).toBe('main');
  });

  it('reabre a mesma pasta, e recria se ela foi apagada à mão', async () => {
    const a = await git.openWorktree('cleandeski/1-x');
    writeFileSync(join(a.dir, 'b.txt'), 'dois'); sh(a.dir, 'add', '.'); sh(a.dir, 'commit', '-qm', 'dev');
    expect((await git.openWorktree('cleandeski/1-x')).dir).toBe(a.dir);
    rmSync(a.dir, { recursive: true });
    const again = await git.openWorktree('cleandeski/1-x');
    expect(existsSync(join(again.dir, 'b.txt'))).toBe(true);
    expect(await git.diff(again.dir, again.base)).toContain('b.txt');
  });

  it('uma pasta sem nada seu acompanha o clone; com commit ou mudança, fica como está', async () => {
    const [vazia, feita, mexida] = [await git.openWorktree('cleandeski/1-x'), await git.openWorktree('cleandeski/2-y'), await git.openWorktree('cleandeski/3-z')];
    writeFileSync(join(feita.dir, 'b.txt'), 'dois'); sh(feita.dir, 'add', '.'); sh(feita.dir, 'commit', '-qm', 'dev');
    writeFileSync(join(mexida.dir, 'a.txt'), 'no meio\n');
    writeFileSync(join(clone, 'outra.txt'), 'a tarefa que terminou'); sh(clone, 'add', '.'); sh(clone, 'commit', '-qm', 'junta a outra');
    for (const b of ['1-x', '2-y', '3-z']) await git.openWorktree(`cleandeski/${b}`);
    expect([vazia, feita, mexida].map(w => existsSync(join(w.dir, 'outra.txt')))).toEqual([true, false, false]);
    expect(readFileSync(join(mexida.dir, 'a.txt'), 'utf8')).toBe('no meio\n');
  });

  it('mostra o que mudou por arquivo, também depois que a pasta saiu, e avisa do que ficou sem commit', async () => {
    writeFileSync(join(clone, 'velho nome.txt'), 'linha\n'.repeat(5)); writeFileSync(join(clone, 'sai.txt'), 'x\n');
    sh(clone, 'add', '.'); sh(clone, 'commit', '-qm', 'mais'); sh(clone, 'config', 'diff.noprefix', 'true');
    const { dir } = await git.openWorktree('cleandeski/1-x');
    writeFileSync(join(dir, 'a.txt'), 'dois\n'); writeFileSync(join(dir, 'ação.bin'), Buffer.from([0, 1, 2]));
    sh(dir, 'mv', 'velho nome.txt', 'novo nome.txt'); sh(dir, 'rm', '-q', 'sai.txt');
    sh(dir, 'add', '.'); sh(dir, 'commit', '-qm', 'dev');
    writeFileSync(join(dir, 'esqueci.txt'), 'x');
    const { files, uncommitted } = await git.changes('cleandeski/1-x');
    expect(uncommitted).toBe(true);
    expect(files.map(f => [f.path, f.status, f.binary]).sort()).toEqual([['a.txt', 'modified', false], ['ação.bin', 'added', true], ['novo nome.txt', 'renamed', false], ['sai.txt', 'deleted', false]]);
    expect(files.find(f => f.path === 'a.txt')!.lines.slice(1)).toEqual([{ kind: 'del', text: 'um', old: 1 }, { kind: 'add', text: 'dois', new: 1 }]);
    rmSync(join(dir, 'esqueci.txt'));
    expect(await git.closeWorktree('cleandeski/1-x')).toBe(true);
    expect(await git.changes('cleandeski/1-x')).toEqual({ files, uncommitted: false });
    expect(await git.changes('nao-existe')).toEqual({ files: [], uncommitted: false });
  });

  it('quando a quebra de linha do arquivo muda, mostra só o que mudou de fato', async () => {
    writeFileSync(join(clone, 'w.txt'), 'a\r\nb\r\nc\r\n'); writeFileSync(join(clone, 'z.txt'), 'a\r\n');
    sh(clone, 'add', '.'); sh(clone, 'commit', '-qm', 'crlf');
    const { dir } = await git.openWorktree('cleandeski/1-x');
    writeFileSync(join(dir, 'w.txt'), 'a\nB\nc\n'); writeFileSync(join(dir, 'z.txt'), 'a\n');
    sh(dir, 'add', '.'); sh(dir, 'commit', '-qm', 'dev');
    const { files } = await git.changes('cleandeski/1-x');
    expect(files).toMatchObject([{ path: 'w.txt', eol: true, additions: 1, deletions: 1 }, { path: 'z.txt', eol: true, additions: 0, deletions: 0, lines: [] }]);
    expect(files[0]!.lines.find(l => l.kind === 'add')).toEqual({ kind: 'add', text: 'B', new: 2 });
  });

  it('copia o .env local, mas não o de produção nem o que poderia entrar num commit', async () => {
    writeFileSync(join(clone, 'api/.env'), 'A=1'); writeFileSync(join(clone, '.env.production'), 'B=2');
    const { dir } = await git.openWorktree('cleandeski/1-x');
    await git.prepare(dir);
    expect(readFileSync(join(dir, 'api/.env'), 'utf8')).toBe('A=1');
    expect(existsSync(join(dir, '.env.production'))).toBe(false);
    expect(sh(dir, 'status', '--porcelain')).toBe('');
  });

  it('ao fechar, apaga a pasta e mantém a branch; com algo sem commit, não apaga', async () => {
    const { dir } = await git.openWorktree('cleandeski/1-x');
    writeFileSync(join(dir, 'novo.txt'), 'x');
    expect(await git.closeWorktree('cleandeski/1-x')).toBe(false);
    expect(existsSync(dir)).toBe(true);
    rmSync(join(dir, 'novo.txt'));
    expect(await git.closeWorktree('cleandeski/1-x')).toBe(true);
    expect(existsSync(dir)).toBe(false);
    expect(sh(clone, 'branch', '--list', 'cleandeski/1-x')).toContain('1-x');
  });

  it('se a branch está aberta no clone, explica o que fazer', async () => {
    sh(clone, 'checkout', '-qb', 'cleandeski/1-x');
    await expect(git.openWorktree('cleandeski/1-x')).rejects.toThrow(/aberta no seu clone/);
  });
});

describe('docs/, com git de verdade', () => {
  const page = (dir: string, path: string, text: string) => { mkdirSync(join(dir, 'docs/adr'), { recursive: true }); writeFileSync(join(dir, 'docs', path), text); };
  const add = (text = '# Oi\n') => { page(clone, 'README.md', text); sh(clone, 'add', '.'); sh(clone, 'commit', '-qm', 'docs'); };

  it('sem docs/, não há páginas; a primeira gravação cria a pasta', async () => {
    expect(await git.readDocs()).toMatchObject({ branch: 'main', files: [] });
    await git.commitDocs([{ path: 'adr/0001-ação.md', text: '# Um\n' }], 'docs: cria');
    expect((await git.readDocs()).files).toMatchObject([{ path: 'adr/0001-ação.md', text: '# Um\n', author: 'Você' }]);
    expect(readFileSync(join(clone, 'docs/adr/0001-ação.md'), 'utf8')).toBe('# Um\n');
    expect(sh(clone, 'status', '--porcelain')).toBe('');
    expect(sh(clone, 'log', '-1', '--format=%s')).toBe('docs: cria');
  });

  it('com a main aberta, não toca no que a pessoa tem preparado nem no que está mexendo', async () => {
    add();
    writeFileSync(join(clone, 'a.txt'), 'preparado\n'); sh(clone, 'add', 'a.txt');
    await git.commitDocs([{ path: 'README.md', text: '# Novo\n' }], 'docs: atualiza README.md');
    expect(sh(clone, 'show', '--name-only', '--format=', 'HEAD')).toBe('docs/README.md');
    expect(sh(clone, 'status', '--porcelain')).toBe('M  a.txt');
    page(clone, 'README.md', '# Meu rascunho\n');
    await expect(git.commitDocs([{ path: 'README.md', text: '# Outro\n' }], 'x')).rejects.toThrow(/sem commit/);
    expect(readFileSync(join(clone, 'docs/README.md'), 'utf8')).toBe('# Meu rascunho\n');
  });

  it('com outra branch aberta, grava na main sem trocar de branch', async () => {
    add(); sh(clone, 'checkout', '-qb', 'refactor/x');
    const before = sh(clone, 'rev-parse', 'HEAD');
    await git.commitDocs([{ path: 'README.md', text: '# Novo\n' }], 'docs');
    expect(sh(clone, 'branch', '--show-current')).toBe('refactor/x');
    expect(sh(clone, 'rev-parse', 'HEAD')).toBe(before);
    expect(sh(clone, 'show', 'main:docs/README.md')).toBe('# Novo');
    expect(sh(clone, 'status', '--porcelain')).toBe('');
    expect((await git.readDocs()).files[0]!.text).toBe('# Novo\n');
  });

  it('lê e continua do que já veio do GitHub, e nunca faz push', async () => {
    add();
    const remote = `${clone}-remoto.git`; sh(clone, 'clone', '-q', '--bare', clone, remote); sh(clone, 'remote', 'add', 'origin', remote);
    const other = `${clone}-outra`; sh(clone, 'clone', '-q', remote, other); sh(other, 'config', 'user.email', 'o@o'); sh(other, 'config', 'user.name', 'Outra');
    page(other, 'README.md', '# Do GitHub\n'); sh(other, 'commit', '-qam', 'fora'); sh(other, 'push', '-q', 'origin', 'main');
    sh(clone, 'checkout', '-qb', 'x'); sh(clone, 'fetch', '-q', 'origin');
    expect((await git.readDocs()).files[0]).toMatchObject({ text: '# Do GitHub\n', author: 'Outra' });
    const tip = sh(remote, 'rev-parse', 'main');
    await git.commitDocs([{ path: 'README.md', text: '# Meu\n' }], 'docs');
    expect(sh(clone, 'rev-parse', 'main~1')).toBe(tip);
    expect(sh(remote, 'rev-parse', 'main')).toBe(tip);
  });
});

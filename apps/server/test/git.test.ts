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

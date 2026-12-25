import { execFile } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { promisify } from 'node:util';
const run = promisify(execFile);

/** A pasta de uma issue: uma cópia do código numa branch só dela. */
export interface Worktree {
  dir: string;
  /** O commit de onde a branch saiu, para o diff. */
  base: string;
  /** O clone tem mudanças sem commit. Elas não entram na pasta da issue. */
  cloneDirty: boolean;
}

export interface Git {
  /** Abre a pasta da branch, ou cria a partir do último commit do clone. Não mexe no que está aberto no clone. */
  openWorktree(branch: string): Promise<Worktree>;
  /** Deixa a pasta pronta para rodar os testes: dependências e .env. Não faz nada se já estiver pronta. */
  prepare(dir: string): Promise<void>;
  /** Resumo e diff do que mudou desde a base, já cortado para caber no prompt. */
  diff(dir: string, base: string): Promise<string>;
  push(branch: string): Promise<void>;
  /** Apaga a pasta e mantém a branch. Se houver algo sem commit, a pasta fica. Devolve se apagou. */
  closeWorktree(branch: string): Promise<boolean>;
}

/** O .env de produção fica de fora: nenhum teste local precisa dele. */
const LOCAL_ENV = /(^|\/)\.env(\.(local|development|test)(\.local)?)?$/;

/** Git de verdade. Cada issue tem a sua pasta (git worktree), ao lado do clone. O push só acontece quando você pede o PR. */
export class LocalGit implements Git {
  /** Criar pastas e instalar dependências é uma de cada vez: as duas coisas mexem no que é comum a todas. */
  private lock: Promise<unknown> = Promise.resolve();
  constructor(private clone: string, private root = `${clone.replace(/\/+$/, '')}-worktrees`) {}

  private async git(cwd: string, ...args: string[]) {
    return (await run('git', args, { cwd, maxBuffer: 20_000_000 })).stdout.trim();
  }
  private oneAtATime<T>(fn: () => Promise<T>): Promise<T> {
    const turn = this.lock.then(fn, fn);
    this.lock = turn.catch(() => undefined);
    return turn;
  }
  private async find(branch: string) {
    const blocks = (await this.git(this.clone, 'worktree', 'list', '--porcelain')).split('\n\n');
    return blocks.find(b => b.split('\n').includes(`branch refs/heads/${branch}`))?.match(/^worktree (.+)$/m)?.[1];
  }

  openWorktree(branch: string) {
    return this.oneAtATime(async () => {
      await this.git(this.clone, 'worktree', 'prune'); // esquece as pastas apagadas à mão
      const [base, status, top] = await Promise.all([this.git(this.clone, 'rev-parse', 'HEAD'), this.git(this.clone, 'status', '--porcelain'), this.git(this.clone, 'rev-parse', '--show-toplevel')]);
      let dir = await this.find(branch);
      if (dir === top) throw new Error(`A branch ${branch} está aberta no seu clone. Troque de branch lá e tente de novo.`);
      if (!dir) {
        dir = join(this.root, basename(branch));
        const exists = await this.git(this.clone, 'branch', '--list', branch);
        await this.git(this.clone, 'worktree', 'add', ...(exists ? [dir, branch] : ['-b', branch, dir, base]));
      }
      return { dir, base, cloneDirty: Boolean(status) };
    });
  }

  prepare(dir: string) {
    return this.oneAtATime(async () => {
      const ignored = (await this.git(this.clone, 'ls-files', '--others', '--ignored', '--exclude-standard', '-z', '--', '.env*', '*/.env*')).split('\0');
      for (const f of ignored.filter(x => LOCAL_ENV.test(x) && !x.includes('node_modules/'))) {
        const to = join(dir, f);
        // Só copia o que o git também ignora na pasta: assim um segredo nunca entra num commit.
        const safe = await this.git(dir, 'check-ignore', '-q', f).then(() => true, () => false);
        if (safe && !existsSync(to)) { mkdirSync(dirname(to), { recursive: true }); copyFileSync(join(this.clone, f), to); }
      }
      // Quem inicia o cleandeski é o npm, e ele passa a própria configuração adiante. Aqui ela atrapalharia.
      const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^npm_/i.test(k) && k !== 'NODE_ENV'));
      for (const lock of (await this.git(dir, 'ls-files', '--', 'package-lock.json', '*/package-lock.json')).split('\n').filter(Boolean)) {
        const cwd = join(dir, dirname(lock));
        if (existsSync(join(cwd, 'node_modules/.package-lock.json'))) continue;
        const npm = (...args: string[]) => run('npm', [...args, '--prefer-offline', '--no-audit', '--no-fund'], { cwd, env, maxBuffer: 20_000_000, timeout: 600_000 });
        try { await npm('ci'); } catch {
          // Um lock desatualizado faz o "npm ci" falhar. Instala mesmo assim, sem mudar o lock.
          try { await npm('install', '--no-package-lock'); } catch (e) {
            const why = String((e as { stderr?: string }).stderr ?? e).split('\n').filter(l => /error/i.test(l)).slice(0, 3).join(' ').slice(0, 300);
            throw new Error(`Não consegui instalar as dependências em ${dirname(lock)}: ${why}`);
          }
        }
      }
    });
  }

  async diff(dir: string, base: string) {
    const stat = await this.git(dir, 'diff', '--stat', `${base}...HEAD`);
    const patch = await this.git(dir, 'diff', `${base}...HEAD`);
    const pending = await this.git(dir, 'status', '--short');
    return [stat, pending && `Ainda sem commit:\n${pending}`, patch.slice(0, 50_000)].filter(Boolean).join('\n\n');
  }
  async push(branch: string) { await this.git(this.clone, 'push', '-u', 'origin', branch); }
  closeWorktree(branch: string) {
    return this.oneAtATime(async () => {
      const dir = await this.find(branch);
      if (!dir?.startsWith(`${this.root}/`)) return false;
      // Sem --force: o git recusa se houver algo sem commit.
      return this.git(this.clone, 'worktree', 'remove', dir).then(() => true, () => false);
    });
  }
}

export class MemoryGit implements Git {
  branches: string[] = [];
  prepared: string[] = [];
  pushed: string[] = [];
  closed: string[] = [];
  cloneDirty = false;
  async openWorktree(branch: string) {
    if (!this.branches.includes(branch)) this.branches.push(branch);
    return { dir: `/exemplo/${basename(branch)}`, base: 'abc123', cloneDirty: this.cloneDirty };
  }
  async prepare(dir: string) { this.prepared.push(dir); }
  async diff() { return ' src/features/focus/FocusTimer.tsx | 120 +++\n 1 file changed, 120 insertions(+)'; }
  async push(branch: string) { this.pushed.push(branch); }
  async closeWorktree(branch: string) { this.closed.push(branch); return true; }
}

import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { promisify } from 'node:util';
import type { Changes } from '@cleandeski/shared';
import { parsePatch } from './patch';
const run = promisify(execFile);

/** A pasta de uma issue: uma cópia do código numa branch só dela. */
export interface Worktree {
  dir: string;
  /** O commit de onde a branch saiu, para o diff. */
  base: string;
  /** O clone tem mudanças sem commit. Elas não entram na pasta da issue. */
  cloneDirty: boolean;
}

/** Uma página da pasta docs/, como está no último commit da branch principal. */
export interface DocFile { path: string; text: string; /** Muda quando o texto muda. */ rev: string; at: string; author: string }
export interface DocFolder { branch: string; files: DocFile[] }
export const revOf = (text: string) => createHash('sha1').update(text).digest('hex').slice(0, 12);

export interface Git {
  /** As páginas de docs/ na branch principal. */
  readDocs(): Promise<DocFolder>;
  /** Grava páginas em docs/ com um commit na branch principal, só no computador. Não faz push nem troca de branch. */
  commitDocs(files: Array<{ path: string; text: string }>, message: string): Promise<void>;
  /** Abre a pasta da branch, ou cria a partir do último commit do clone. A que ainda não tem nada seu é trazida até ele. Não mexe no que está aberto no clone. */
  openWorktree(branch: string): Promise<Worktree>;
  /** Deixa a pasta pronta para rodar os testes: dependências e .env. Não faz nada se já estiver pronta. */
  prepare(dir: string): Promise<void>;
  /** Resumo e diff do que mudou desde a base, já cortado para caber no prompt. */
  diff(dir: string, base: string): Promise<string>;
  /** O mesmo diff, inteiro e por arquivo, para a pessoa ler. Funciona também depois que a pasta saiu. */
  changes(branch: string): Promise<Changes>;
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
      // O plano pode ter esperado outra tarefa terminar: sem nada seu, a pasta acompanha o clone. Com commits ou mudanças, fica como está.
      if (!await this.git(dir, 'status', '--porcelain')) await this.git(dir, 'merge', '--ff-only', base).catch(() => '');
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
  async changes(branch: string) {
    if (!await this.git(this.clone, 'branch', '--list', branch)) return { files: [], uncommitted: false };
    // Opções fixas: a configuração de git da pessoa não pode mudar o formato. Sem trim, para não perder uma linha vazia no fim.
    const read = async (...extra: string[]) => parsePatch((await run('git', ['-c', 'core.quotePath=false', 'diff', '--no-color', '--no-ext-diff', '--no-textconv', '--src-prefix=a/', '--dst-prefix=b/', '-U3', '-M', ...extra, `HEAD...${branch}`, '--'], { cwd: this.clone, maxBuffer: 100_000_000 })).stdout);
    const [all, real] = await Promise.all([read(), read('--ignore-cr-at-eol')]);
    // Trocar a quebra de linha marca o arquivo inteiro como mudado, e esconde o que importa.
    const files = all.map(f => {
      const r = real.find(x => x.path === f.path);
      if (!r) return f.lines.length ? { ...f, additions: 0, deletions: 0, truncated: false, lines: [], eol: true } : f;
      return { ...r, eol: f.additions + f.deletions > r.additions + r.deletions };
    });
    const dir = await this.find(branch);
    const pending = dir && existsSync(dir) ? await this.git(dir, 'status', '--porcelain') : '';
    return { files, uncommitted: Boolean(pending) };
  }
  async push(branch: string) { await this.git(this.clone, 'push', '-u', 'origin', branch); }

  private ref = (name: string) => this.git(this.clone, 'rev-parse', '--verify', '--quiet', `${name}^{commit}`).catch(() => '');

  /** A branch principal e o commit de onde docs/ é lida. O clone pode estar em outra branch. */
  private async mainBranch() {
    const remote = await this.git(this.clone, 'symbolic-ref', '--short', 'refs/remotes/origin/HEAD').catch(() => '');
    let branch = remote.replace(/^origin\//, '');
    for (const b of ['main', 'master']) if (!branch && (await this.ref(`refs/heads/${b}`) || await this.ref(`refs/remotes/origin/${b}`))) branch = b;
    branch ||= await this.git(this.clone, 'symbolic-ref', '--short', 'HEAD');
    const [local, origin, open] = await Promise.all([this.ref(`refs/heads/${branch}`), this.ref(`refs/remotes/origin/${branch}`), this.find(branch)]);
    // A cópia local ficou para trás e não está aberta em nenhuma pasta: vale o que já veio do GitHub.
    const behind = origin && !open && (!local || await this.git(this.clone, 'merge-base', '--is-ancestor', local, origin).then(() => true, () => false));
    return { branch, local, tip: behind ? origin : local || origin, open };
  }

  private docs?: DocFolder & { tip: string };
  async readDocs(): Promise<DocFolder> {
    const { branch, tip } = await this.mainBranch();
    if (this.docs?.tip === tip) return this.docs;
    const raw = async (...args: string[]) => (await run('git', ['-c', 'core.quotePath=false', ...args], { cwd: this.clone, maxBuffer: 50_000_000 })).stdout;
    const paths = (await raw('ls-tree', '-r', '--name-only', '-z', '--full-tree', tip, '--', 'docs/')).split('\0').filter(p => /\.md$/i.test(p));
    const [log, me] = await Promise.all([
      paths.length ? raw('log', '--format=%x00%aI%x09%ae%x09%an', '--name-only', tip, '--', ':/docs') : '',
      this.git(this.clone, 'config', 'user.email').catch(() => ''),
    ]);
    const last = new Map<string, { at: string; author: string }>();
    for (const entry of log.split('\0').slice(1)) {
      const [info = '', ...files] = entry.split('\n').filter(Boolean);
      const [at = '', email, name = ''] = info.split('\t');
      for (const f of files) if (!last.has(f)) last.set(f, { at, author: me && email === me ? 'Você' : name });
    }
    const files = await Promise.all(paths.map(async p => {
      const text = await raw('show', `${tip}:${p}`);
      return { path: p.slice('docs/'.length), text, rev: revOf(text), ...(last.get(p) ?? { at: '', author: '' }) };
    }));
    this.docs = { tip, branch, files };
    return this.docs;
  }

  commitDocs(files: Array<{ path: string; text: string }>, message: string) {
    return this.oneAtATime(async () => {
      const { branch, local, tip, open } = await this.mainBranch();
      const paths = files.map(f => `docs/${f.path}`);
      // A branch está aberta numa pasta: o arquivo lá também muda, e o que ela tem sem commit não pode se perder.
      if (open && await this.git(open, 'status', '--porcelain', '--', ...paths.map(p => `:(top,literal)${p}`))) throw new Error('Esta página tem mudanças sem commit no seu clone. Faça o commit delas e tente de novo.');
      const tmp = mkdtempSync(join(tmpdir(), 'cleandeski-'));
      // Um índice à parte: o que está preparado para commit no clone continua como está.
      const git = async (args: string[], input?: string) => {
        const job = run('git', args, { cwd: this.clone, env: { ...process.env, GIT_INDEX_FILE: join(tmp, 'index') }, maxBuffer: 20_000_000 });
        if (input !== undefined) job.child.stdin?.end(input);
        return (await job).stdout.trim();
      };
      try {
        await git(['read-tree', tip]);
        for (const [i, f] of files.entries()) await git(['update-index', '--add', '--cacheinfo', `100644,${await git(['hash-object', '-w', '--stdin'], f.text)},${paths[i]}`]);
        const commit = await git(['commit-tree', await git(['write-tree']), '-p', tip, '-m', message]);
        // Só anda se ninguém mexeu na branch nesse meio tempo.
        await git(['update-ref', '-m', message, `refs/heads/${branch}`, commit, local || '0'.repeat(40)]);
        if (open) await this.git(open, 'checkout', 'HEAD', '--', ...paths.map(p => `:(top,literal)${p}`));
      } finally { rmSync(tmp, { recursive: true, force: true }); }
    });
  }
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
  commits: string[] = [];
  constructor(public files: DocFile[] = []) {}
  async readDocs() { return { branch: 'main', files: structuredClone(this.files) }; }
  async commitDocs(files: Array<{ path: string; text: string }>, message: string) {
    for (const f of files) {
      const file = { ...f, rev: revOf(f.text), at: new Date().toISOString(), author: 'Você' };
      this.files = [...this.files.filter(x => x.path !== f.path), file];
    }
    this.commits.push(message);
  }
  async openWorktree(branch: string) {
    if (!this.branches.includes(branch)) this.branches.push(branch);
    return { dir: `/exemplo/${basename(branch)}`, base: 'abc123', cloneDirty: this.cloneDirty };
  }
  async prepare(dir: string) { this.prepared.push(dir); }
  async diff() { return ' src/features/focus/FocusTimer.tsx | 120 +++\n 1 file changed, 120 insertions(+)'; }
  async changes(): Promise<Changes> { return { files: parsePatch(SAMPLE_PATCH), uncommitted: false }; }
  async push(branch: string) { this.pushed.push(branch); }
  async closeWorktree(branch: string) { this.closed.push(branch); return true; }
}

const SAMPLE_PATCH = `diff --git a/src/features/focus/FocusTimer.tsx b/src/features/focus/FocusTimer.tsx
new file mode 100644
--- /dev/null
+++ b/src/features/focus/FocusTimer.tsx
@@ -0,0 +1,9 @@
+import { useTimer } from './useTimer';
+
+const MINUTES = 25;
+
+/** O tempo que falta no ciclo de foco. */
+export function FocusTimer() {
+  const left = useTimer(MINUTES * 60);
+  return <output>{Math.floor(left / 60)}:{left % 60}</output>;
+}
diff --git a/src/features/focus/useTimer.ts b/src/features/focus/useTimer.ts
--- a/src/features/focus/useTimer.ts
+++ b/src/features/focus/useTimer.ts
@@ -3,7 +3,8 @@ import { useEffect, useState } from 'react';
 export function useTimer(seconds: number) {
   const [left, setLeft] = useState(seconds);
   useEffect(() => {
-    const t = setInterval(() => setLeft(left - 1), 1000);
+    const end = Date.now() + seconds * 1000;
+    const t = setInterval(() => setLeft(Math.max(0, Math.round((end - Date.now()) / 1000))), 1000);
     return () => clearInterval(t);
   }, [seconds]);
   return left;
`;

import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
const run = promisify(execFile);

export interface Git {
  /** Cria (ou volta para) a branch da issue e devolve a branch de onde saiu. */
  startBranch(name: string): Promise<string>;
  /** Resumo e diff do que mudou desde a branch base, já cortado para caber no prompt. */
  diff(base: string): Promise<string>;
  push(branch: string): Promise<void>;
}

/** Git de verdade, no clone local. Só cria branch, lê o diff e faz push quando você pede o PR. */
export class LocalGit implements Git {
  constructor(private cwd: string) {}
  private async git(...args: string[]) {
    return (await run('git', args, { cwd: this.cwd, maxBuffer: 20_000_000 })).stdout.trim();
  }
  async startBranch(name: string) {
    const status = await this.git('status', '--porcelain');
    if (status) throw new Error('O repositório local tem mudanças não salvas. Faça commit ou stash antes de o Dev começar.');
    const base = await this.git('rev-parse', '--abbrev-ref', 'HEAD');
    if (base === name) return 'main';
    const exists = await this.git('branch', '--list', name);
    await (exists ? this.git('checkout', name) : this.git('checkout', '-b', name));
    return base;
  }
  async diff(base: string) {
    const stat = await this.git('diff', '--stat', `${base}...HEAD`);
    const patch = await this.git('diff', `${base}...HEAD`);
    const pending = await this.git('diff', '--stat');
    return [stat, pending && `Ainda sem commit:\n${pending}`, patch.slice(0, 50_000)].filter(Boolean).join('\n\n');
  }
  async push(branch: string) { await this.git('push', '-u', 'origin', branch); }
}

export class MemoryGit implements Git {
  branches: string[] = [];
  pushed: string[] = [];
  async startBranch(name: string) { this.branches.push(name); return 'main'; }
  async diff() { return ' src/features/focus/FocusTimer.tsx | 120 +++\n 1 file changed, 120 insertions(+)'; }
  async push(branch: string) { this.pushed.push(branch); }
}

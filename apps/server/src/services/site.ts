import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { join } from 'node:path';

/** O site de uma tarefa, ligado num endereço do próprio computador para o QA testar no navegador. */
export interface Site { url: string; stop(): void }
export interface SiteRunner {
  /** Liga o site da pasta da tarefa. Quando não dá, diz por quê, numa frase para a tela. */
  start(dir: string): Promise<Site | { error: string }>;
}

/** Sem site: nos testes e quando ninguém configurou nada. */
export const NoSite: SiteRunner = { async start() { return { error: 'O teste no navegador não está ligado.' }; } };

/** O modo de exemplo finge um site, para a tela mostrar o resultado. */
export const SampleSite: SiteRunner = { async start() { return { url: 'http://127.0.0.1:5401', stop() {} }; } };

/** O projeto tem o Playwright e um comando para ligar o site? */
export function siteReady(dir: string): { ok: true } | { ok: false; why: string } {
  const file = join(dir, 'package.json');
  if (!existsSync(file)) return { ok: false, why: 'O projeto não tem package.json: o QA não tem como ligar o site.' };
  let pkg: { scripts?: Record<string, string>; dependencies?: Record<string, string>; devDependencies?: Record<string, string> };
  try { pkg = JSON.parse(readFileSync(file, 'utf8')); } catch { return { ok: false, why: 'O package.json do projeto não abriu.' }; }
  if (!pkg.devDependencies?.['@playwright/test'] && !pkg.dependencies?.['@playwright/test']) return { ok: false, why: 'O projeto ainda não tem testes no navegador (falta o @playwright/test).' };
  if (!pkg.scripts?.dev) return { ok: false, why: 'O projeto não tem o comando npm run dev para ligar o site.' };
  return { ok: true };
}

const freePort = () => new Promise<number>((ok, fail) => {
  const s = createServer();
  s.once('error', fail);
  s.listen(0, '127.0.0.1', () => { const a = s.address(); s.close(() => (a && typeof a === 'object' ? ok(a.port) : fail(new Error('sem porta')))); });
});

/**
 * Liga `npm run dev` na pasta da tarefa, numa porta livre, só em 127.0.0.1, e espera responder.
 * Quem liga e desliga é o cleandeski, e não o agente: o QA só recebe o endereço.
 */
export class LocalSite implements SiteRunner {
  constructor(private waitMs = 90_000) {}

  async start(dir: string): Promise<Site | { error: string }> {
    const ready = siteReady(dir);
    if (!ready.ok) return { error: ready.why };
    const port = await freePort();
    const url = `http://127.0.0.1:${port}`;
    let child: ChildProcess;
    try {
      child = spawn('npm', ['run', 'dev', '--', '--port', String(port), '--host', '127.0.0.1'], {
        cwd: dir, detached: true, stdio: 'ignore',
        env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', BROWSER: 'none' },
      });
    } catch { return { error: 'Não consegui rodar npm run dev na pasta da tarefa.' }; }
    let exited = false;
    child.once('exit', () => { exited = true; });
    const stop = () => { try { if (child.pid) process.kill(-child.pid, 'SIGTERM'); } catch { /* já parou */ } };

    const until = Date.now() + this.waitMs;
    while (Date.now() < until) {
      if (exited) return { error: 'O site da tarefa parou logo ao ligar (npm run dev).' };
      try { await fetch(url, { signal: AbortSignal.timeout(2000) }); return { url, stop }; } catch { /* ainda não respondeu */ }
      await new Promise(r => setTimeout(r, 500));
    }
    stop();
    return { error: `O site da tarefa não respondeu em ${Math.round(this.waitMs / 1000)} segundos.` };
  }
}

import { execFile } from 'node:child_process';
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import type { Company } from './company';

const run = promisify(execFile);

/** Um repositório da pessoa no GitHub, para escolher na primeira vez. */
export interface Repo { name: string; branch: string; pushedAt: string }
export interface Folder { remote: string; branch: string }
/** O que entra na primeira vez e fica no .env. */
export interface Choice { token: string; repo: string; branch: string; path: string }
export interface FirstRead { issues: number; docs: number; tasks: Array<{ number: number; title: string }> }

/** O que a primeira vez precisa do mundo de fora. Nos testes e no modo de exemplo, tudo é de mentira. */
export interface SetupDeps {
  /** A configuração já está completa? */
  configured(): boolean;
  claudeOk(): Promise<boolean>;
  listRepos(token: string): Promise<Repo[]>;
  /** O remote e a branch de uma pasta, ou o motivo de não servir. */
  inspect(path: string): Promise<Folder | string>;
  /** Abre o explorador de arquivos do sistema e devolve a pasta escolhida, ou null se a pessoa cancelou. */
  pickFolder(start: string): Promise<string | null>;
  /** Guarda a escolha e liga o app a ela. */
  connect(c: Choice): Promise<void>;
  home: string;
}

/** `https://github.com/dono/nome(.git)` ou `git@github.com:dono/nome(.git)` vira `dono/nome`. */
export function repoFromRemote(url: string) {
  return url.trim().match(/github\.com[:/]+([^/\s]+\/[^/\s]+?)(?:\.git)?\/?$/i)?.[1] ?? null;
}

/**
 * A tela de primeira vez: aparece quando falta o token do GitHub, o repositório ou a pasta do clone.
 * Cada passo confere de verdade e devolve o motivo numa frase quando falha.
 */
export class Setup {
  constructor(private company: Company, private deps: SetupDeps) {}

  status() {
    return { needed: !this.deps.configured(), home: this.deps.home };
  }

  async claude() {
    return { ok: await this.deps.claudeOk() };
  }

  async github(token: string) {
    const repos = await this.deps.listRepos(token.trim());
    return { repos };
  }

  async folder(path: string, repo: string) {
    const dir = path.trim();
    const found = await this.deps.inspect(dir);
    if (typeof found === 'string') throw new SetupError(found);
    if (repoFromRemote(found.remote)?.toLowerCase() !== repo.toLowerCase()) throw new SetupError(`Essa pasta não é um clone de ${repo}.`);
    return { ok: true, branch: found.branch };
  }

  /** O botão Escolher: o servidor roda na máquina da pessoa, então é ele que abre o explorador de arquivos. */
  async pick(start: string) {
    const path = await this.deps.pickFolder(start.trim() || this.deps.home);
    return path ? { path: path.replace(/\/+$/, '') || '/' } : { canceled: true as const };
  }

  /** Confere tudo de novo, guarda, liga e faz a primeira leitura. */
  async finish(c: Choice): Promise<FirstRead> {
    await this.folder(c.path, c.repo);
    await this.deps.connect(c);
    const { issues } = await this.company.sync();
    const docs = (await this.company.docs()).pages.length;
    const tasks = this.company.state.issues.map(i => ({ number: i.number, title: i.title }));
    return { issues, docs, tasks };
  }
}

/** Um erro que a pessoa resolve: vira 400, com a frase pronta para a tela. */
export class SetupError extends Error {}

/* ---------------- de verdade ---------------- */

export async function listRepos(token: string, fetchImpl: typeof fetch = fetch): Promise<Repo[]> {
  if (!token) throw new SetupError('Cole o token do GitHub.');
  const res = await fetchImpl('https://api.github.com/user/repos?sort=pushed&per_page=30&affiliation=owner,collaborator', {
    headers: { accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28', authorization: `Bearer ${token}` },
  }).catch(() => null);
  if (!res) throw new SetupError('Não consegui falar com o GitHub. Confira a internet e tente de novo.');
  if (res.status === 401) throw new SetupError('O GitHub recusou esse token. Confira se ele tem acesso ao repositório.');
  if (!res.ok) throw new SetupError(`O GitHub respondeu ${res.status}. Tente de novo em instantes.`);
  const raw = (await res.json()) as Array<{ full_name: string; default_branch: string; pushed_at: string | null }>;
  if (!raw.length) throw new SetupError('Esse token não enxerga nenhum repositório. Dê acesso ao repositório do projeto.');
  return raw.map(r => ({ name: r.full_name, branch: r.default_branch, pushedAt: r.pushed_at ?? '' }));
}

export async function inspectFolder(path: string): Promise<Folder | string> {
  if (!path) return 'Escreva o caminho da pasta.';
  if (!existsSync(path) || !statSync(path).isDirectory()) return 'Não achei essa pasta.';
  const git = async (...args: string[]) => (await run('git', ['-C', path, ...args])).stdout.trim();
  try {
    const top = await git('rev-parse', '--show-toplevel');
    if (top.replace(/\/+$/, '') !== path.replace(/\/+$/, '')) return 'Essa pasta fica dentro de um clone. Escolha a pasta de cima, a do projeto.';
  } catch { return 'Essa pasta não é um clone do git.'; }
  const remote = await git('remote', 'get-url', 'origin').catch(() => '');
  if (!remote) return 'Esse clone não tem um remote do GitHub.';
  const branch = await git('rev-parse', '--abbrev-ref', 'HEAD').catch(() => 'main');
  return { remote, branch };
}

/**
 * Abre o seletor de pastas do sistema: AppleScript no macOS, PowerShell no Windows, zenity ou kdialog no Linux.
 * Cancelar devolve null. Sem nenhum deles, a pessoa escreve o caminho.
 */
export async function pickFolder(start: string, platform: NodeJS.Platform = process.platform): Promise<string | null> {
  const title = 'Onde está o clone?';
  const tries: Array<[string, string[]]> =
    platform === 'darwin' ? [['osascript', ['-e', `POSIX path of (choose folder with prompt "${title}" default location (POSIX file ${JSON.stringify(existsSync(start) ? start : homedir())}))`]]]
    : platform === 'win32' ? [['powershell.exe', ['-NoProfile', '-STA', '-Command',
      `Add-Type -AssemblyName System.Windows.Forms; $d = New-Object System.Windows.Forms.FolderBrowserDialog; $d.Description = '${title}'; $d.SelectedPath = '${start.replace(/'/g, "''")}'; if ($d.ShowDialog() -eq 'OK') { $d.SelectedPath }`]]]
    : [['zenity', ['--file-selection', '--directory', `--title=${title}`, `--filename=${start.replace(/\/*$/, '/')}`]], ['kdialog', ['--getexistingdirectory', start, '--title', title]]];
  for (const [cmd, args] of tries) {
    try {
      const out = (await run(cmd, args, { timeout: 10 * 60_000 })).stdout.trim();
      return out || null;
    } catch (e) {
      const err = e as NodeJS.ErrnoException & { code?: string | number };
      if (err.code === 'ENOENT') continue; // esse programa não existe aqui: tenta o próximo
      return null; // a pessoa cancelou (o programa sai com erro)
    }
  }
  throw new SetupError('Não consegui abrir o explorador de arquivos aqui. Escreva o caminho da pasta.');
}

/** Escreve as chaves no .env, sem mexer nas outras linhas. Sem .env, começa do .env.example. */
export function writeEnv(file: string, values: Record<string, string>, example?: string) {
  const base = existsSync(file) ? readFileSync(file, 'utf8') : example && existsSync(example) ? readFileSync(example, 'utf8') : '';
  const lines = base.split('\n');
  for (const [k, v] of Object.entries(values)) {
    const i = lines.findIndex(l => l.startsWith(`${k}=`));
    if (i >= 0) lines[i] = `${k}=${v}`; else lines.splice(lines.length && lines[lines.length - 1] === '' ? lines.length - 1 : lines.length, 0, `${k}=${v}`);
  }
  writeFileSync(file, lines.join('\n').replace(/\n*$/, '\n'), { mode: 0o600 });
}

/* ---------------- de exemplo ---------------- */

/** Para ver a primeira vez sem Claude nem GitHub: `npm run dev:primeira-vez`. */
export function sampleSetup(onConnect: () => void): Omit<SetupDeps, 'configured'> {
  return {
    home: join(homedir()),
    claudeOk: async () => { await pause(1200); return true; },
    listRepos: async token => {
      await pause(1200);
      if (!token.trim()) throw new SetupError('Cole o token do GitHub.');
      return [
        { name: 'horodeski/workspace', branch: 'main', pushedAt: new Date().toISOString() },
        { name: 'horodeski/site-pessoal', branch: 'main', pushedAt: new Date(Date.now() - 3 * 864e5).toISOString() },
        { name: 'horodeski/estudos', branch: 'main', pushedAt: new Date(Date.now() - 14 * 864e5).toISOString() },
      ];
    },
    pickFolder: async () => { await pause(600); return join(homedir(), 'workspace'); },
    inspect: async path => { await pause(900); return path.trim() ? { remote: `https://github.com/horodeski/${path.trim().split('/').pop()}.git`, branch: 'main' } : 'Escreva o caminho da pasta.'; },
    connect: async () => { onConnect(); },
  };
}

const pause = (ms: number) => new Promise(r => setTimeout(r, ms));

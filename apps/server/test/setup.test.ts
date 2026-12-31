import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { Setup, SetupError, listRepos, pickFolder, repoFromRemote, writeEnv, type SetupDeps } from '../src/services/setup';
import { buildApp } from '../src/http/app';
import { setup as base } from './helpers';

function deps(over: Partial<SetupDeps> = {}) {
  const seen: { connected?: unknown } = {};
  let configured = false;
  const d: SetupDeps = {
    configured: () => configured,
    home: '/home/voce',
    claudeOk: async () => true,
    listRepos: async () => [{ name: 'horodeski/workspace', branch: 'main', pushedAt: '2026-12-30T10:00:00Z' }],
    inspect: async () => ({ remote: 'git@github.com:horodeski/workspace.git', branch: 'main' }),
    pickFolder: async () => '/home/voce/workspace/',
    connect: async c => { seen.connected = c; configured = true; },
    ...over,
  };
  return { d, seen };
}

describe('primeira vez', () => {
  it('lê o dono e o nome do remote, em https ou ssh', () => {
    expect(repoFromRemote('https://github.com/horodeski/workspace.git')).toBe('horodeski/workspace');
    expect(repoFromRemote('git@github.com:Horodeski/Workspace')).toBe('Horodeski/Workspace');
    expect(repoFromRemote('https://gitlab.com/a/b')).toBeNull();
  });

  it('só aparece enquanto falta configurar, e some depois de terminar', async () => {
    const { company } = await base();
    const { d, seen } = deps();
    const s = new Setup(company, d);
    expect(s.status()).toEqual({ needed: true, home: '/home/voce' });
    const read = await s.finish({ token: 'ghp_x', repo: 'horodeski/workspace', branch: 'main', path: '/home/voce/workspace' });
    expect(seen.connected).toMatchObject({ repo: 'horodeski/workspace', path: '/home/voce/workspace' });
    expect(read.issues).toBeGreaterThan(0);
    expect(read.tasks.length).toBe(read.issues);
    expect(s.status().needed).toBe(false);
  });

  it('recusa a pasta que é clone de outro repositório', async () => {
    const { company } = await base();
    const s = new Setup(company, deps({ inspect: async () => ({ remote: 'https://github.com/horodeski/outro.git', branch: 'main' }) }).d);
    await expect(s.folder('/x', 'horodeski/workspace')).rejects.toThrow('Essa pasta não é um clone de horodeski/workspace.');
  });

  it('devolve o motivo da pasta numa frase', async () => {
    const { company } = await base();
    const s = new Setup(company, deps({ inspect: async () => 'Não achei essa pasta.' }).d);
    await expect(s.folder('/nada', 'horodeski/workspace')).rejects.toBeInstanceOf(SetupError);
  });

  it('o Escolher devolve a pasta, ou avisa que a pessoa cancelou', async () => {
    const { company, bus } = await base();
    const app = buildApp(company, bus, new Setup(company, deps().d));
    expect((await app.inject({ method: 'POST', url: '/api/setup/pick', payload: { start: '' } })).json()).toEqual({ path: '/home/voce/workspace' });
    const off = buildApp(company, bus, new Setup(company, deps({ pickFolder: async () => null }).d));
    expect((await off.inject({ method: 'POST', url: '/api/setup/pick', payload: {} })).json()).toEqual({ canceled: true });
  });

  it('sem explorador no sistema, pede para escrever o caminho', async () => {
    await expect(pickFolder('/tmp', 'aix')).rejects.toThrow('Escreva o caminho da pasta.');
  });

  it('o token recusado vira uma frase para a tela', async () => {
    const no = (async () => new Response('', { status: 401 })) as unknown as typeof fetch;
    await expect(listRepos('ghp_errado', no)).rejects.toThrow('O GitHub recusou esse token.');
    const yes = (async () => Response.json([{ full_name: 'horodeski/workspace', default_branch: 'main', pushed_at: '2026-12-30T10:00:00Z' }])) as unknown as typeof fetch;
    expect(await listRepos('ghp_certo', yes)).toEqual([{ name: 'horodeski/workspace', branch: 'main', pushedAt: '2026-12-30T10:00:00Z' }]);
  });

  it('escreve só as chaves no .env e mantém o resto', () => {
    const dir = mkdtempSync(join(tmpdir(), 'env-'));
    const file = join(dir, '.env');
    writeFileSync(file, '# comentário\nAGENTS=claude\nGITHUB_TOKEN=\nPORT=4317\n');
    writeEnv(file, { GITHUB_TOKEN: 'ghp_x', REPO_PATH: '/home/voce/workspace' });
    expect(readFileSync(file, 'utf8')).toBe('# comentário\nAGENTS=claude\nGITHUB_TOKEN=ghp_x\nPORT=4317\nREPO_PATH=/home/voce/workspace\n');
  });

  it('as rotas respondem 400 com a frase do erro', async () => {
    const { company, bus } = await base();
    const s = new Setup(company, deps({ listRepos: async () => { throw new SetupError('O GitHub recusou esse token. Confira se ele tem acesso ao repositório.'); } }).d);
    const app = buildApp(company, bus, s);
    expect((await app.inject({ method: 'GET', url: '/api/setup' })).json()).toEqual({ needed: true, home: '/home/voce' });
    const r = await app.inject({ method: 'POST', url: '/api/setup/github', payload: { token: 'ghp_x' } });
    expect(r.statusCode).toBe(400);
    expect(r.json().error).toMatch(/recusou esse token/);
    const empty = await app.inject({ method: 'POST', url: '/api/setup/github', payload: { token: '' } });
    expect(empty.json().error).toBe('Cole o token do GitHub.');
  });
});

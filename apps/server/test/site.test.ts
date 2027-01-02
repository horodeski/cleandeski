import { describe, expect, it, vi } from 'vitest';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { siteReady, type SiteRunner } from '../src/services/site';
import { answerAll, setup, toPlan } from './helpers';

async function toReview(site?: SiteRunner) {
  const t = await setup(site);
  await toPlan(t.company, 33);
  answerAll(t.company, 'plan', 33); t.company.approvePlan(33); await t.company.idle();
  return t;
}

describe('o QA testa no navegador', () => {
  it('o cleandeski liga o site, passa o endereço ao QA e desliga depois', async () => {
    const stop = vi.fn();
    const site: SiteRunner = { start: vi.fn(async () => ({ url: 'http://127.0.0.1:5401', stop })) };
    const seen: Array<Record<string, string> | undefined> = [];
    const t = await setup(site);
    const run = t.runner.run.bind(t.runner);
    t.runner.run = async req => { if (req.role === 'qa') seen.push(req.env); return run(req); };
    await toPlan(t.company, 33);
    answerAll(t.company, 'plan', 33); t.company.approvePlan(33); await t.company.idle();
    expect(site.start).toHaveBeenCalledOnce();
    expect(seen).toEqual([{ BASE_URL: 'http://127.0.0.1:5401' }]);
    expect(stop).toHaveBeenCalledOnce();
    const e2e = t.company.state.reviews[33]!.e2e!;
    expect(e2e.url).toBe('http://127.0.0.1:5401');
    expect(e2e.checks.length).toBeGreaterThan(0);
    expect(e2e.checks.map(c => c.status)).toContain('passou');
  });

  it('a falha vai para o Dev com a captura, e para o corpo do PR se ela seguir assim', async () => {
    const t = await setup({ start: async () => ({ url: 'http://127.0.0.1:5401', stop() {} }) });
    const dir = mkdtempSync(join(tmpdir(), 'mesa-')), run = t.runner.run.bind(t.runner), open = t.git.openWorktree.bind(t.git);
    mkdirSync(join(dir, 'e2e'));
    writeFileSync(join(dir, 'e2e/vence.png'), Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'));
    t.git.openWorktree = async b => ({ ...(await open(b)), dir });
    let dev = '';
    t.runner.run = (async (req: Parameters<typeof run>[0]) => {
      if (req.role === 'dv') dev = req.prompt;
      const out = await run(req) as { e2e?: unknown };
      return req.role === 'qa' ? { ...out, e2e: [{ text: 'O link vence', status: 'falhou', how: 'Avançou 16 dias.', expected: 'Avisar que venceu.', actual: 'Abriu normal.', file: 'e2e/vence.spec.ts', shot: 'e2e/vence.png' }] } : out;
    }) as typeof t.runner.run;
    await toPlan(t.company, 33);
    answerAll(t.company, 'plan', 33); t.company.approvePlan(33); await t.company.idle();
    const shot = t.company.state.reviews[33]!.e2e!.checks[0]!.shot!;
    t.company.sendAdjustments(33); // sem escrever nada: a falha basta
    await t.company.idle();
    for (const x of ['Falhou no navegador: O link vence', 'Esperado: Avisar que venceu.', 'Aconteceu: Abriu normal.', 'Como repetir: Avançou 16 dias.', join(t.imagesDir, shot)]) expect(dev).toContain(x);
    expect(t.company.state.decisions.find(d => d.title === 'Teste do QA')).toMatchObject({ issue: 33, door: 3, choice: 'mandou para o Dev arrumar: 1 critério falhou', outcome: 'adjusted' });

    await t.company.openPR(33);
    const { body } = t.github.prs[0]!;
    expect(body).toContain('❌ O link vence\n  - Esperado: Avisar que venceu.\n  - Aconteceu: Abriu normal.');
    expect(body).not.toContain('.png'); // as imagens não vão para o GitHub
    expect(t.company.state.decisions.some(d => d.choice === 'abriu o PR em rascunho, com 1 critério falhando')).toBe(true);
    for (const d of [dir, t.imagesDir]) rmSync(d, { recursive: true, force: true });
  });

  it('sem site, a revisão segue e diz por quê', async () => {
    const t = await toReview({ start: async () => ({ error: 'O projeto ainda não tem testes no navegador (falta o @playwright/test).' }) });
    expect(t.company.state.reviews[33]!.e2e).toEqual({ url: undefined, note: 'O projeto ainda não tem testes no navegador (falta o @playwright/test).', checks: [] });
    expect(t.company.state.runs[33]!.phase).toBe('preview');
  });

  it('sem o navegador em Time, o site nem liga', async () => {
    const site: SiteRunner = { start: vi.fn(async () => ({ url: 'http://127.0.0.1:1', stop() {} })) };
    const t = await setup(site);
    t.company.updateSettings({ roles: { ...t.company.state.settings.roles, qa: { enabled: true, model: 'big', skip: ['e2e'] } } });
    await toPlan(t.company, 33);
    answerAll(t.company, 'plan', 33); t.company.approvePlan(33); await t.company.idle();
    expect(site.start).not.toHaveBeenCalled();
    expect(t.company.state.reviews[33]!.e2e!.note).toBe('Você tirou o testar no navegador do QA em Time.');
  });

  it('só liga o site com o Playwright e o npm run dev', () => {
    const dir = mkdtempSync(join(tmpdir(), 'site-'));
    expect(siteReady(dir).ok).toBe(false);
    writeFileSync(join(dir, 'package.json'), JSON.stringify({ scripts: { dev: 'vite' } }));
    expect(siteReady(dir)).toEqual({ ok: false, why: 'O projeto ainda não tem testes no navegador (falta o @playwright/test).' });
    writeFileSync(join(dir, 'package.json'), JSON.stringify({ scripts: { dev: 'vite' }, devDependencies: { '@playwright/test': '^1' } }));
    expect(siteReady(dir)).toEqual({ ok: true });
  });
});

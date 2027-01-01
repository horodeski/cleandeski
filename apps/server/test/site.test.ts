import { describe, expect, it, vi } from 'vitest';
import { mkdtempSync, writeFileSync } from 'node:fs';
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

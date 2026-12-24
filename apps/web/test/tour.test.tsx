import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { fakeOverview, fakeState } from './render';
import { TOURS } from '../src/features/tour/tours';

const api = vi.hoisted(() => ({ overview: vi.fn(), state: vi.fn() }));
vi.mock('../src/api/client', () => ({ api, ApiError: Error }));

import { TourProvider } from '../src/features/tour/TourProvider';
import { PortasPage } from '../src/features/portas/PortasPage';

function renderMesa() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={['/']}><TourProvider><Routes><Route path="/" element={<PortasPage />} /><Route path="*" element={<div>outra tela</div>} /></Routes></TourProvider></MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  localStorage.clear();
  api.overview.mockResolvedValue(fakeOverview());
  api.state.mockResolvedValue(fakeState());
});

describe('tour', () => {
  it('abre sozinho na primeira visita e anda com Próximo e Voltar', async () => {
    renderMesa();
    expect(await screen.findByRole('dialog', {}, { timeout: 2000 })).toHaveTextContent('Bem-vinda ao cleandeski');
    await userEvent.click(screen.getByRole('button', { name: 'Próximo' }));
    expect(await screen.findByText('As 4 portas')).toBeInTheDocument();
    expect(screen.getByText(`2 de ${TOURS[0]!.steps.length}`)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Voltar' }));
    expect(screen.getByText('Bem-vinda ao cleandeski')).toBeInTheDocument();
  });

  it('Esc fecha, e não abre de novo depois', async () => {
    const first = renderMesa();
    await screen.findByRole('dialog', {}, { timeout: 2000 });
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(localStorage.getItem('cleandeski.tour.mesa')).toBe('1');
    first.unmount();
    renderMesa();
    await screen.findByTestId('porta-1');
    await new Promise(r => setTimeout(r, 900));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('com o tour aberto, os atalhos da tela não disparam', async () => {
    renderMesa();
    await screen.findByRole('dialog', {}, { timeout: 2000 });
    await userEvent.keyboard('1');
    expect(screen.queryByText('outra tela')).not.toBeInTheDocument();
  });

  it('o botão Tour reabre o tour da tela', async () => {
    localStorage.setItem('cleandeski.tour.mesa', '1');
    renderMesa();
    await userEvent.click(await screen.findByRole('button', { name: 'Configurações' }));
    await userEvent.click(screen.getByRole('button', { name: /Tour/ }));
    expect(await screen.findByRole('dialog')).toHaveTextContent('Bem-vinda');
  });

  it('todo alvo dos tours existe em alguma tela (sem erro de digitação)', async () => {
    const { readFileSync, readdirSync } = await import('node:fs');
    const { join } = await import('node:path');
    const root = join(__dirname, '../src');
    const files: string[] = [];
    const walk = (d: string) => readdirSync(d, { withFileTypes: true }).forEach(e => e.isDirectory() ? walk(join(d, e.name)) : /\.tsx$/.test(e.name) && files.push(join(d, e.name)));
    walk(root);
    const src = files.map(f => readFileSync(f, 'utf8')).join('\n');
    const targets = TOURS.flatMap(t => t.steps.map(s => s.target)).filter(Boolean) as string[];
    for (const t of targets) {
      const literal = src.includes(`"${t}"`) || src.includes(`'${t}'`);
      const templated = /^porta-\d$/.test(t) && src.includes('data-tour={`porta-${d.n}`}');
      expect(literal || templated, t).toBe(true);
    }
  });
});

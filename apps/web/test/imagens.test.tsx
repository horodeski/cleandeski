import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createEvent, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { IMAGE_MAX_BYTES } from '@cleandeski/shared';
import { fakeOverview, fakeState, renderAt } from './render';

const api = vi.hoisted(() => ({ overview: vi.fn(), state: vi.fn(), createTask: vi.fn() }));
vi.mock('../src/api/client', () => ({ api, ApiError: Error }));
import { NovaPage } from '../src/features/folha/NovaPage';
import { PortasPage } from '../src/features/portas/PortasPage';

const foto = (name: string, type = 'image/png', size?: number) => { const f = new File(['abc'], name, { type }); if (size) Object.defineProperty(f, 'size', { value: size }); return f; };
const colar = (files: File[], text = '') => fireEvent.paste(document.activeElement!, { clipboardData: { files, getData: () => text } });
const soltar = (files: File[]) => { const e = createEvent.drop(document.body, { dataTransfer: { files, types: ['Files'] } }); fireEvent(document.body, e); return e; };

beforeEach(() => {
  api.overview.mockResolvedValue(fakeOverview());
  api.state.mockResolvedValue(fakeState());
  api.createTask.mockReset().mockResolvedValue({ ...fakeState().issues[1]!, number: 41 });
});

describe('Imagens na tarefa nova', () => {
  it('cola, arrasta e escolhe; tira uma e manda o resto', async () => {
    renderAt('/nova', '/nova', <NovaPage />);
    await userEvent.type(await screen.findByLabelText('O que você quer fazer'), 'Botão torto');
    colar([foto('colada.png')]);
    expect(await screen.findByRole('img', { name: 'colada.png' })).toBeInTheDocument();
    expect(soltar([foto('solta.jpg', 'image/jpeg')]).defaultPrevented).toBe(true); // senão o navegador abre a imagem
    expect(await screen.findByRole('img', { name: 'solta.jpg' })).toBeInTheDocument();
    await userEvent.upload(screen.getByLabelText('Escolher imagens'), foto('escolhida.webp', 'image/webp'));
    await screen.findByRole('img', { name: 'escolhida.webp' });
    await userEvent.click(screen.getByRole('button', { name: 'Tirar solta.jpg' }));
    await userEvent.click(screen.getByRole('button', { name: 'Criar no GitHub' }));
    expect(api.createTask).toHaveBeenCalledWith('Botão torto', '', [{ name: 'colada.png', data: 'YWJj' }, { name: 'escolhida.webp', data: 'YWJj' }]);
  });

  it('recusa o que não serve e o que passa do limite, com a frase na tela', async () => {
    renderAt('/nova', '/nova', <NovaPage />);
    await screen.findByLabelText('O que você quer fazer');
    soltar([foto('contrato.pdf', 'application/pdf')]);
    expect(await screen.findByRole('alert')).toHaveTextContent('“contrato.pdf” não entrou');
    soltar([foto('grande.png', 'image/png', IMAGE_MAX_BYTES + 1)]);
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('“grande.png”'));
    soltar(Array.from({ length: 7 }, (_, i) => foto(`${i}.png`)));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('até 6 imagens'));
    expect(screen.getAllByRole('button', { name: /^Tirar/ })).toHaveLength(6);
  });

  it('colar um texto que traz uma foto dele junto continua sendo colar o texto', async () => {
    renderAt('/nova', '/nova', <NovaPage />);
    await screen.findByLabelText('O que você quer fazer');
    colar([foto('word.png')], 'texto do Word');
    await new Promise(r => setTimeout(r, 30));
    expect(screen.queryByRole('img', { name: 'word.png' })).not.toBeInTheDocument();
  });

  it('a tarefa aberta mostra as imagens dela', async () => {
    api.state.mockResolvedValue(fakeState({ images: { 23: [{ file: 'a.png', name: 'tela.png' }] } }));
    renderAt('/?tarefa=23', '/', <PortasPage />);
    expect(await screen.findByRole('img', { name: 'tela.png' })).toHaveAttribute('src', '/api/images/a.png');
  });
});

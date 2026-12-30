import { useLocation } from 'react-router-dom';
import { Shell } from '../../app/Shell';
import { Hero } from '../../ui/kit';
import { Rulers } from '../portas/Quadro';
import { Pilha } from './Pilha';
import { Preferencias } from './Preferencias';
import { Projeto } from './Projeto';

const FOLHAS = {
  projeto: { title: 'Projeto', sub: 'O repositório que o time lê e o Claude que ele usa.' },
  preferencias: { title: 'Preferências', sub: 'Como o Cleandeski chama você, quanto pode gastar e como ele aparece.' },
};

/** Projeto e Preferências: duas folhas sobre a mesma base. O endereço diz qual está por cima, e só a barra lateral troca. */
export function ConfiguracoesPage() {
  const cur = useLocation().pathname === '/preferencias' ? 'preferencias' : 'projeto';
  const { title, sub } = FOLHAS[cur];
  return (
    <Shell crumbs={['Configurações', title]} bare hero={<Hero title={title} sub={sub} />}>
      <section className="mat desk cfg-base" aria-label={title}>
        <Rulers />
        <Pilha cur={cur} folhas={[{ id: 'projeto', el: <Projeto /> }, { id: 'preferencias', el: <Preferencias /> }]} />
      </section>
    </Shell>
  );
}

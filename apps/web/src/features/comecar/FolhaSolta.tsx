import { useLayoutEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { cair } from '../../lib/motion';
import { Icon } from '../../ui/icons';

/** Quem vem da folha solta manda isto: a ficha é a mesma folha, que se endireita e cresce. */
export const DA_SOLTA = { solta: true };

/** A folha que cai em cima da mesa vazia de um projeto novo: escrever a primeira tarefa, ou pedir sugestões. */
export function FolhaSolta({ repo, onGuardar }: { repo: string; onGuardar: () => void }) {
  const sheet = useRef<HTMLElement>(null);
  useLayoutEffect(() => { if (sheet.current) cair(sheet.current); }, []);
  return (
    <div className="sobre solta-c">
      <article className="solta" ref={sheet} aria-labelledby="solta-t">
        <div className="solta-p">
          <header><span className="rotulo">Projeto novo · {repo}</span><h2 id="solta-t">A sua mesa está vazia.</h2><p>Você já sabe por onde começar?</p></header>
          <div className="solta-l">
            <section>
              <span className="rotulo">Já sei</span>
              <h3>Escrever a primeira tarefa</h3>
              <p>Você conta o que quer, e ela entra no backlog. Daí segue o caminho de sempre: Refinar, Plano, Construção e Teste.</p>
              <Link to="/nova">Nova tarefa <Icon name="arrow" size={14} stroke={2} /></Link>
            </section>
            <section className="ajuda">
              <span className="rotulo">Ainda não</span>
              <h3>Quero sugestões</h3>
              <p>Você conta o sistema em poucas linhas e responde a umas perguntas rápidas. O Tech Lead sugere:</p>
              <ol><li>a arquitetura, e por quê</li><li>os padrões que os quatro vão seguir</li><li>as primeiras tarefas, na ordem</li></ol>
              <Link to="/comecar" state={DA_SOLTA}>Abrir a ficha do projeto <Icon name="arrow" size={14} stroke={2} /></Link>
            </section>
          </div>
          <footer><span>Nenhum agente começa sozinho. Você lê tudo antes.</span><button type="button" className="chg" onClick={onGuardar}>Agora não, deixar a mesa vazia</button></footer>
        </div>
      </article>
    </div>
  );
}

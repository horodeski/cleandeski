import { Link } from 'react-router-dom';
import type { State } from '@cleandeski/shared';

/** Sem nenhuma tarefa e sem proposta. Antes da primeira leitura do GitHub ainda não dá para saber. */
export const projetoNovo = (s: State) => !s.kickoff && !s.issues.length && Boolean(s.syncedAt);

/** Na Mesa de um projeto sem tarefas, ou com uma proposta em aberto: o caminho para "Por onde começar". */
export function Convite({ s }: { s: State }) {
  const st = s.kickoff?.status;
  if (st === 'done' || (!st && !projetoNovo(s))) return null;
  const [text, action] = st === 'working' ? ['O Tech Lead está escrevendo a proposta para começar o projeto.', 'Acompanhar']
    : st === 'pending' ? ['A proposta para começar o projeto espera você.', 'Ler a proposta']
    : st === 'error' ? ['A proposta para começar o projeto parou.', 'Ver o que houve']
    : ['Projeto novo? Conte o que você quer construir, e receba a arquitetura, os padrões e as primeiras tarefas.', 'Por onde começar'];
  return <div className="convite"><span>{text}</span><Link className="btn btn-p" to="/comecar">{action}</Link></div>;
}

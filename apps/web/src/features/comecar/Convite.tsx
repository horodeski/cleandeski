import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { State } from '@cleandeski/shared';

/** Um projeto sem nenhuma tarefa e sem sugestões em andamento. Antes da primeira leitura do GitHub ainda não dá para saber. */
export const projetoNovo = (s: State) => (!s.kickoff || s.kickoff.status === 'done') && !s.issues.length && Boolean(s.syncedAt);

/** A pessoa guardou a folha solta deste projeto: ela não volta sozinha. */
export function useGuardada(repo = '') {
  const id = `cleandeski.folha-solta.${repo}`;
  const [now, setNow] = useState<string>();
  const kept = () => { try { return localStorage.getItem(id) === '1'; } catch { return false; } };
  const guardar = () => { setNow(repo); try { localStorage.setItem(id, '1'); } catch { /* sem armazenamento, vale até recarregar */ } };
  return [now === repo || kept(), guardar] as const;
}

/** Na mesa vazia, depois de guardar a folha solta: o caminho de volta para “Por onde começar”. */
export function Convite() {
  return <div className="convite"><span>Projeto novo? Conte o que você quer construir, e receba a arquitetura, os padrões e as primeiras tarefas.</span><Link className="btn btn-p" to="/comecar">Por onde começar</Link></div>;
}

import { Link } from 'react-router-dom';
import type { Kickoff } from '@cleandeski/shared';
import { api } from '../../api/client';
import { useAction } from '../../api/hooks';
import { COMECO } from '../../lib/motion';
import { Button, ErrorNote } from '../../ui/kit';

/** As sugestões para um projeto novo, numa folha da coluna Plano: o Tech Lead escreve, e depois ela espera a pessoa. */
export function CartaoComeco({ k, repo, mark }: { k: Kickoff; repo: string; mark?: string }) {
  const retry = useAction(api.retryKickoff);
  const st = k.status;
  return (
    <article data-folha={COMECO} className={`sheet comeco ${st === 'pending' ? 'espera' : st === 'error' ? 'failed' : ''} ${mark ?? ''}`}>
      <span className="rotulo">Por onde começar · {repo}</span>
      <b className="t">As sugestões para o projeto</b>
      {st === 'error' ? <>
        <ErrorNote error={retry.error ?? k.error ?? 'O Tech Lead parou.'} />
        <Button className="sm" icon="refresh" disabled={retry.isPending} onClick={() => retry.mutate([])}>Tentar de novo</Button>
        <Link className="chg" to="/comecar">Mudar as respostas</Link>
      </> : <span className="comeco-n" role="status"><i />{st === 'pending' ? 'Pronto. Espera você.' : `${k.note ?? 'O Tech Lead está trabalhando'}…`}</span>}
      {st === 'pending' && <Link className="btn btn-p" to="/comecar">Ler as sugestões</Link>}
    </article>
  );
}

import { useNavigate } from 'react-router-dom';
import { NovaTarefa } from './NovaTarefa';
import { FolhaShell } from './FolhaShell';

/** Uma folha em branco. Criada, ela entra no backlog e já abre por cima da Mesa. */
export function NovaPage() {
  const nav = useNavigate();
  return (
    <FolhaShell issue={0} crumb="Nova tarefa" title="Nova tarefa" sub="Basta um título. O PO cuida do resto.">
      <NovaTarefa onClose={() => nav('/')} onCreated={n => nav(`/?tarefa=${n}`, { replace: true })} />
    </FolhaShell>
  );
}

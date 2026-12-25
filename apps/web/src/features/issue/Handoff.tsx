import { Avatar } from '../../ui/kit';

/** Quem prefere menos movimento vai direto. */
export const handoffMs = () => (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 0 : 1500);

/** O plano aprovado passa do Tech Lead para o Dev, antes de a tela seguir para o Andamento. */
export function Handoff() {
  return (
    <section className="panel handoff" role="status">
      <div className="handoff-way">
        <Avatar role="tl" size={44} />
        <span className="handoff-line"><i /></span>
        <span className="handoff-dev"><Avatar role="dv" size={44} /></span>
      </div>
      <strong>Plano aprovado</strong>
      <span className="faint">Passando para o Dev…</span>
    </section>
  );
}

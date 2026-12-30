import { useState } from 'react';
import { STANDARD_LABEL, type Settings, type Standards } from '@cleandeski/shared';
import { api } from '../../api/client';
import { useAction, useAppState } from '../../api/hooks';
import { Shell } from '../../app/Shell';
import { Button, Chip, ErrorNote, Hero } from '../../ui/kit';

const FIELDS: Array<{ id: keyof Standards; hint: string; example: string }> = [
  { id: 'architecture', hint: 'Como as pastas e as camadas se organizam.', example: 'Ex.: cada módulo tem controller, service e repository. O controller não fala com o banco.' },
  { id: 'design', hint: 'Cores, componentes, espaçamento e o tom dos textos.', example: 'Ex.: usar os componentes de src/ui. Nada de cor solta no CSS. Textos curtos, em português.' },
  { id: 'code', hint: 'Nomes, idioma, bibliotecas e o que você prefere.', example: 'Ex.: nomes em inglês, funções pequenas, sem any. Datas com date-fns.' },
  { id: 'tests', hint: 'O que testar e com o quê.', example: 'Ex.: Vitest. Todo caso de uso novo tem teste, e bug corrigido também.' },
  { id: 'avoid', hint: 'O que você não quer ver num PR.', example: 'Ex.: não instalar bibliotecas novas nem mudar arquivos fora da tarefa.' },
];
const EMPTY: Standards = { architecture: '', design: '', code: '', tests: '', avoid: '' };

/** Os padrões do projeto: a pessoa escreve uma vez, e os quatro agentes seguem em toda issue. */
export function PadroesPage() {
  const { data: s } = useAppState();
  return (
    <Shell crumbs={['Configurações', 'Padrões']} hero={
      <Hero title="Padrões do projeto" sub="Escreva uma vez, do seu jeito. O PO, o Tech Lead, o Dev e o QA seguem em toda tarefa." right={s && <Chip>{s.settings.repo}</Chip>} />
    }>
      <div className="col">
        {s && <Form settings={s.settings} />}
      </div>
    </Shell>
  );
}

function Form({ settings }: { settings: Settings }) {
  const save = useAction(api.settings);
  const saved = { ...EMPTY, ...settings.standards };
  // Só o que ela mexeu fica aqui: o resto acompanha o que está salvo.
  const [edits, setEdits] = useState<Partial<Standards>>({});
  const now = { ...saved, ...edits };
  const changed = FIELDS.some(f => now[f.id].trim() !== saved[f.id]);
  return (
    <form className="panel standards" onSubmit={e => { e.preventDefault(); if (changed) save.mutate([{ standards: now }], { onSuccess: () => setEdits({}) }); }}>
      {FIELDS.map(f => (
        <div className="standard" key={f.id}>
          <label htmlFor={`std-${f.id}`}>{STANDARD_LABEL[f.id]}</label>
          <p id={`std-${f.id}-hint`} className="faint">{f.hint}</p>
          <textarea id={`std-${f.id}`} aria-describedby={`std-${f.id}-hint`} maxLength={4000} placeholder={f.example} value={now[f.id]} onChange={e => setEdits(x => ({ ...x, [f.id]: e.target.value }))} />
        </div>
      ))}
      <ErrorNote error={save.error} />
      <div className="actions">
        <span className="grow" role="status">{changed ? 'Você tem mudanças para salvar.' : save.isSuccess ? 'Salvo. Vale a partir do próximo trabalho de cada agente.' : 'O que ficar vazio, eles tiram do código.'}</span>
        <Button primary type="submit" disabled={!changed || save.isPending}>Salvar</Button>
      </div>
    </form>
  );
}

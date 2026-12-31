import { useEffect, useRef, useState } from 'react';
import { IMAGE_MAX_BYTES, IMAGE_MAX_COUNT, type NewImage } from '@cleandeski/shared';
import { useAppState } from '../../api/hooks';
import { Icon } from '../../ui/icons';
import { Button } from '../../ui/kit';

const TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'];
/** Uma imagem escolhida que ainda não foi enviada. `url` é o data: que a miniatura mostra. */
export interface Escolhida { id: number; name: string; url: string }
export const paraEnviar = (l: Escolhida[]): NewImage[] => l.map(({ name, url }) => ({ name, data: url.slice(url.indexOf(',') + 1) }));

const ler = (f: File) => new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => no(r.error); r.readAsDataURL(f); });
let next = 0;

/** Colar, arrastar ou escolher imagens. Vale para a tela toda, onde quer que esteja o foco. */
export function EscolherImagens({ value, onChange, disabled }: { value: Escolhida[]; onChange: (fn: (l: Escolhida[]) => Escolhida[]) => void; disabled: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [error, setError] = useState('');
  const add = async (files: File[]) => {
    if (!files.length || disabled) return;
    const good = files.filter(f => TYPES.includes(f.type) && f.size <= IMAGE_MAX_BYTES), bad = files.find(f => !good.includes(f));
    let problem = bad ? `“${bad.name}” não entrou: use PNG, JPG, GIF ou WebP de até ${IMAGE_MAX_BYTES / 1024 / 1024} MB.` : '';
    const read = (await Promise.all(good.map(async f => ({ id: next++, name: (f.name || 'imagem').slice(0, 200), url: await ler(f).catch(() => '') })))).filter(i => i.url);
    if (value.length + read.length > IMAGE_MAX_COUNT) problem = `Cabem até ${IMAGE_MAX_COUNT} imagens por tarefa.`;
    setError(problem);
    onChange(l => [...l, ...read].slice(0, IMAGE_MAX_COUNT));
  };
  const last = useRef(add);
  last.current = add;
  useEffect(() => {
    const filesOf = (d: DataTransfer | null) => [...(d?.files ?? [])];
    const drags = (e: DragEvent) => [...(e.dataTransfer?.types ?? [])].includes('Files');
    const paste = (e: ClipboardEvent) => {
      const files = filesOf(e.clipboardData).filter(f => f.type.startsWith('image/'));
      // Um texto copiado do Word ou do navegador pode trazer uma foto dele junto: aí vale o texto.
      if (!files.length || e.clipboardData?.getData('text/plain')) return;
      e.preventDefault(); void last.current(files);
    };
    // Sem isto, soltar fora do lugar faz o navegador abrir a imagem e perder o que ela escreveu.
    const dragover = (e: DragEvent) => { if (drags(e)) { e.preventDefault(); setOver(true); } };
    const leave = (e: DragEvent) => { if (!e.relatedTarget) setOver(false); };
    const drop = (e: DragEvent) => { if (!drags(e)) return; e.preventDefault(); setOver(false); void last.current(filesOf(e.dataTransfer)); };
    window.addEventListener('paste', paste); window.addEventListener('dragover', dragover); window.addEventListener('dragleave', leave); window.addEventListener('drop', drop);
    return () => { window.removeEventListener('paste', paste); window.removeEventListener('dragover', dragover); window.removeEventListener('dragleave', leave); window.removeEventListener('drop', drop); };
  }, []);

  return (
    <div className={`imgs-solta ${over ? 'on' : ''}`} role="group" aria-label="Imagens" tabIndex={-1} data-unsaved={value.length > 0}>
      {value.length > 0 && <ul className="imgs">{value.map(i => <li key={i.id}><img src={i.url} alt={i.name} /><button type="button" aria-label={`Tirar ${i.name}`} disabled={disabled} onClick={() => { setError(''); onChange(l => l.filter(x => x.id !== i.id)); }}><Icon name="x" size={12} stroke={2.4} /></button></li>)}</ul>}
      <div className="imgs-pe"><span>{over ? 'Solte para juntar à tarefa' : 'Cole ou arraste imagens para cá. Elas não vão para o GitHub: ficam no seu computador, e o Claude lê ao trabalhar na tarefa.'}</span><Button disabled={disabled} onClick={() => input.current?.click()}>Escolher</Button></div>
      <input ref={input} type="file" hidden multiple accept={TYPES.join(',')} aria-label="Escolher imagens" onChange={e => { void add([...(e.target.files ?? [])]); e.target.value = ''; }} />
      {error && <p className="imgs-erro" role="alert">{error}</p>}
    </div>
  );
}

/** As imagens de uma tarefa. Um clique abre no tamanho real. */
export function Imagens({ n }: { n: number }) {
  const { data: s } = useAppState();
  const list = s?.images?.[n] ?? [];
  if (!list.length) return null;
  return <ul className="imgs">{list.map(i => <li key={i.file}><a href={`/api/images/${i.file}`} target="_blank" rel="noreferrer"><img src={`/api/images/${i.file}`} alt={i.name} /></a></li>)}</ul>;
}

export const rel = (iso: string | null | undefined) => {
  if (!iso) return '—';
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (m < 1) return 'agora';
  if (m < 60) return `há ${m} min`;
  const h = Math.floor(m / 60);
  return h < 24 ? `há ${h} h${m % 60 ? ` ${m % 60}` : ''}` : new Date(iso).toLocaleDateString('pt-BR');
};
export const time = (iso: string) => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

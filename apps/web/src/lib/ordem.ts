/**
 * O que a pessoa tirou do lugar em que o PO pôs, e a posição que ele sugeriu.
 * Só conta quem de fato mudou: ao subir uma issue, as outras descem um lugar, mas ninguém mexeu nelas.
 */
export function movedByYou(suggested: number[], current: number[]): Map<number, number> {
  const list = suggested.filter(n => current.includes(n));
  const place = new Map(list.map((n, i) => [n, i]));
  const now = current.filter(n => place.has(n));
  // A maior sequência que continua na ordem do PO; o resto foi mudado.
  const best = now.map(() => 1), prev = now.map(() => -1);
  now.forEach((n, i) => {
    for (let j = 0; j < i; j++) if (place.get(now[j]!)! < place.get(n)! && best[j]! + 1 > best[i]!) { best[i] = best[j]! + 1; prev[i] = j; }
  });
  const kept = new Set<number>();
  for (let i = best.indexOf(Math.max(0, ...best)); i >= 0; i = prev[i]!) kept.add(now[i]!);
  return new Map(now.filter(n => !kept.has(n)).map(n => [n, place.get(n)! + 1]));
}

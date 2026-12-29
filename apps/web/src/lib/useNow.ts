import { useEffect, useState } from 'react';

/** A hora de agora, que anda de minuto em minuto: com a Mesa aberta, uma folha ainda pode ir para a gaveta. */
export function useNow() {
  const [now, setNow] = useState(Date.now);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 60_000); return () => clearInterval(t); }, []);
  return now;
}

const P: Record<string, string> = {
  grid: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  flow: 'M6 4a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM18 4a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM12 16a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM6 8v3a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V8M12 13v3',
  bench: 'M2 14h20M4.5 14v7M19.5 14v7M7.5 14V4.5M10.8 3v3M10.8 4.5H6.5C5 4.5 4 5.2 3.2 6.5M16.5 14V8.3M13.8 3v2.6a2.7 2.7 0 0 0 5.4 0V3',
  list: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01',
  book: 'M4 4h11a3 3 0 0 1 3 3v13H7a3 3 0 0 1-3-3zM4 17a3 3 0 0 1 3-3h11',
  rules: 'M4 6h16M4 12h9M4 18h7M14.5 17l2.2 2.2L21 15',
  people: 'M9 5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7zM2.5 20a6.5 6.5 0 0 1 13 0M16 5.3a3.5 3.5 0 0 1 0 6.4M18 14.6a6.5 6.5 0 0 1 3.5 5.4',
  shield: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z',
  gear: 'M9.6 5.21L9.87 2.02L14.13 2.02L14.4 5.21A7.2 7.2 0 0 1 16.68 6.53L19.58 5.17L21.7 8.85L19.08 10.69A7.2 7.2 0 0 1 19.08 13.31L21.7 15.15L19.58 18.83L16.68 17.47A7.2 7.2 0 0 1 14.4 18.79L14.13 21.98L9.87 21.98L9.6 18.79A7.2 7.2 0 0 1 7.32 17.47L4.42 18.83L2.3 15.15L4.92 13.31A7.2 7.2 0 0 1 4.92 10.69L2.3 8.85L4.42 5.17L7.32 6.53A7.2 7.2 0 0 1 9.6 5.21zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  branch: 'M6 3a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM6 17a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM18 6a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM6 7v10M18 10c0 4-6 3-12 7',
  check: 'M5 12l5 5L20 7', plus: 'M12 5v14M5 12h14', bolt: 'M13 2 4 14h7l-1 8 9-12h-7z', eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  sparkle: 'M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6', clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 2',
  edit: 'M4 20h4L19 9l-4-4L4 16z', x: 'M6 6l12 12M18 6 6 18', grip: 'M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01', refresh: 'M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7',
  pr: 'M6 3a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM6 17a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM18 17a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM6 7v10M18 17V9a3 3 0 0 0-3-3h-4M13 3l-3 3 3 3',
  ext: 'M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5', fwd: 'M9 18l6-6-6-6',
  arrow: 'M5 12h14M13 6l6 6-6 6', back: 'M15 18l-6-6 6-6', down: 'M6 9l6 6 6-6', bars: 'M5 20V10M12 20V4M19 20v-7M3 20h18', timer: 'M12 6a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 10v4M9 2h6',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4', board: 'M4 4h4v16H4zM10 4h4v10h-4zM16 4h4v13h-4z', up: 'M12 19V5M6 11l6-6 6 6', guardar: 'M12 3v10M8 9l4 4 4-4M4 14v5h16v-5', cima: 'M6 15l6-6 6 6',
  expandir: 'M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7', encolher: 'M20 10h-6V4M4 14h6v6M14 10l7-7M10 14l-7 7',
  lock: 'M7 11h10a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2zM8 11V8a4 4 0 0 1 8 0v3',
  bell: 'M18 9a6 6 0 0 0-12 0c0 6-2.5 7-2.5 7h17S18 15 18 9zM10 20a2.2 2.2 0 0 0 4 0',
};
export type IconName = keyof typeof P;
export function Icon({ name, size = 15, stroke = 1.8 }: { name: IconName | string; size?: number; stroke?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={P[name] ?? ''} />
    </svg>
  );
}

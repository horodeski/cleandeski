/**
 * A marca do Cleandeski: a base de corte vista de cima, com a régua na borda, uma folha torta e um lápis.
 * Na barra lateral ela é discreta, em cinza, para não puxar o olho de onde está o trabalho.
 * `cor` é a versão colorida, da tela de primeira vez.
 */
export function Marca({ size = 20, cor = false }: { size?: number; cor?: boolean }) {
  return (
    <svg className={`marca${cor ? ' cor' : ''}`} width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" focusable="false">
      <rect className="m-base" x="2.5" y="5" width="27" height="22" rx="3.5" strokeWidth="1.2" />
      <path className="m-regua" d="M3 9.5H29M6.5 5.5V26.5" strokeWidth="1" />
      <g transform="rotate(-8 16 16)">
        <path className="m-folha" d="M11 9.5H19L22 12.5V23H11Z" strokeWidth="1.2" strokeLinejoin="round" />
        <path className="m-dobra" d="M19 9.5V12.5H22Z" strokeWidth="1" strokeLinejoin="round" />
      </g>
      <g transform="rotate(-38 23 22)">
        <rect className="m-lapis" x="16.5" y="20.8" width="11" height="2.6" rx=".8" />
        <path className="m-ponta" d="M27.5 20.8L30 22.1L27.5 23.4Z" />
      </g>
    </svg>
  );
}

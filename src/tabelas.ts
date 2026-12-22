export type UF =
  | 'AC' | 'AL' | 'AM' | 'AP' | 'BA' | 'CE' | 'DF' | 'ES' | 'GO' | 'MA' | 'MG' | 'MS' | 'MT' | 'PA'
  | 'PB' | 'PE' | 'PI' | 'PR' | 'RJ' | 'RN' | 'RO' | 'RR' | 'RS' | 'SC' | 'SE' | 'SP' | 'TO';

interface Vigencia { desde: string; valor: number }

/**
 * Alíquota geral (modal) de ICMS, sem fundo de combate à pobreza.
 * Conferida em três tabelas públicas em 22/12/2026. Produto específico pode ter outra.
 */
const ICMS: Record<UF, Vigencia[]> = {
  AC: v(19), AL: [{ desde: '2026-01-01', valor: 19 }, { desde: '2026-04-01', valor: 20.5 }],
  AM: v(20), AP: v(18), BA: v(20.5), CE: v(20), DF: v(20), ES: v(17), GO: v(19), MA: v(23),
  MG: v(18), MS: v(17), MT: v(17), PA: v(19), PB: v(20), PE: v(20.5), PI: v(22.5), PR: v(19.5),
  RJ: v(20), RN: v(20), RO: v(19.5), RR: v(20), RS: v(17), SC: v(17), SE: v(19), SP: v(18), TO: v(20),
};

function v(valor: number): Vigencia[] {
  return [{ desde: '2026-01-01', valor }];
}

export const UFS = Object.keys(ICMS) as UF[];

export function icmsGeral(uf: UF, data: string): number {
  const vigencias = ICMS[uf];
  if (!vigencias) throw new RangeError(`uf: "${uf}" não existe`);
  return vigencias.filter((x) => x.desde <= data).at(-1)!.valor;
}

/** Portaria ME 4.131/2021, em centavos: [até a adição nº, valor por adição]. */
const SISCOMEX_FIXO = 11567n;
const SISCOMEX_ADICAO: [number, bigint][] = [
  [2, 3856n], [5, 3085n], [10, 2314n], [20, 1542n], [50, 771n], [Infinity, 386n],
];

export function taxaSiscomex(adicoes: number): bigint {
  if (!Number.isInteger(adicoes) || adicoes < 1) {
    throw new RangeError('adicoes: esperado um inteiro a partir de 1');
  }
  let total = SISCOMEX_FIXO;
  let anterior = 0;
  for (const [ate, valor] of SISCOMEX_ADICAO) {
    if (adicoes <= anterior) break;
    total += BigInt(Math.min(adicoes, ate) - anterior) * valor;
    anterior = ate;
  }
  return total;
}

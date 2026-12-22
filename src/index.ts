import { aplicar, baseComImpostoPorDentro, centavos, converter, reais, taxa } from './dinheiro.ts';
import { icmsGeral, taxaSiscomex, type UF } from './tabelas.ts';

export { UFS, icmsGeral, type UF } from './tabelas.ts';

export type Modal = 'maritimo' | 'aereo' | 'rodoviario';
export type Regime = 'pis-cofins' | 'cbs-ibs';
export type Comprador = 'lucro-real' | 'lucro-presumido' | 'simples';
export type TributoId = 'ii' | 'ipi' | 'pis' | 'cofins' | 'cbs' | 'ibs' | 'siscomex' | 'afrmm' | 'antidumping' | 'icms' | 'fcp';

export interface Importacao {
  /** Data de registro da DI/Duimp, em AAAA-MM-DD. Define o regime. */
  data: string;
  /** Mercadoria, frete e seguro na moeda estrangeira. */
  mercadoria: number;
  frete?: number;
  seguro?: number;
  /** Reais por unidade da moeda estrangeira. */
  cambio: number;
  modal: Modal;
  uf: UF;
  /** Percentuais do produto: 18 significa 18%. */
  aliquotas: {
    ii: number;
    /** IPI da TIPI, antes da redução a zero de 2027. */
    ipi: number;
    /** Padrão 2,1. Só até 2026. */
    pis?: number;
    /** Padrão 9,65. Só até 2026. */
    cofins?: number;
    /** Padrão 10,4. A partir de 2027. */
    cbs?: number;
    /** Padrão 0,1. A partir de 2027. */
    ibs?: number;
    /** Padrão: alíquota geral da UF. */
    icms?: number;
    /** Fundo de combate à pobreza, somado ao ICMS. Padrão 0. */
    fcp?: number;
  };
  /** Produto que mantém IPI em 2027 por ter industrialização incentivada na Zona Franca. */
  mantemIpi?: boolean;
  /** Os fiscos estaduais incluem CBS e IBS na base do ICMS; há decisões judiciais contrárias. Padrão true. */
  cbsIbsNaBaseDoIcms?: boolean;
  /** Número de adições da declaração. Padrão 1. */
  adicoes?: number;
  /** Direito antidumping, em reais. */
  antidumping?: number;
  /** Outras despesas aduaneiras que entram na base do ICMS, em reais. */
  despesasAduaneiras?: number;
  /** Custos fora de qualquer base (despachante, armazenagem, frete interno), em reais. */
  outrosCustos?: number;
  /** Regime do importador, para separar custo de crédito. Padrão lucro-real. */
  comprador?: Comprador;
}

export interface Parcela {
  id: TributoId;
  nome: string;
  /** Ausentes quando o valor não vem de uma alíquota. */
  base?: number;
  aliquota?: number;
  valor: number;
  /** Se gera crédito para o comprador informado. */
  recuperavel: boolean;
  formula: string;
  fundamento: string;
}

export interface Resultado {
  regime: Regime;
  valorAduaneiro: number;
  parcelas: Parcela[];
  totalTributos: number;
  /** Tudo o que sai do caixa até a mercadoria ser liberada e entregue. */
  desembolso: number;
  creditos: number;
  /** Desembolso menos créditos. */
  custo: number;
  avisos: string[];
}

const INICIO = '2026-01-01';
const VIRADA = '2027-01-01';
const FIM = '2027-12-31';

function validarData(data: string): void {
  const d = new Date(`${data}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data) || Number.isNaN(+d) || d.toISOString().slice(0, 10) !== data) {
    throw new RangeError(`data: "${data}" não é uma data AAAA-MM-DD`);
  }
  if (data < INICIO || data > FIM) {
    throw new RangeError(`data: só há tabelas de ${INICIO} a ${FIM}; a CBS de 2028 ainda não foi fixada`);
  }
}

function geraCredito(id: TributoId, comprador: Comprador): boolean {
  if (comprador === 'simples') return false;
  if (id === 'pis' || id === 'cofins') return comprador === 'lucro-real';
  return id === 'ipi' || id === 'cbs' || id === 'ibs' || id === 'icms';
}

export function calcular(imp: Importacao): Resultado {
  validarData(imp.data);
  const novo = imp.data >= VIRADA;
  const comprador = imp.comprador ?? 'lucro-real';
  const a = imp.aliquotas;
  const parcelas: Parcela[] = [];
  const avisos: string[] = [];
  let tributos = 0n;
  let creditos = 0n;

  const lancar = (
    id: TributoId, nome: string, valor: bigint, formula: string, fundamento: string,
    detalhe?: { base: bigint; aliquota: bigint },
  ): bigint => {
    const recuperavel = geraCredito(id, comprador);
    tributos += valor;
    if (recuperavel) creditos += valor;
    parcelas.push({
      id, nome, valor: reais(valor), recuperavel, formula, fundamento,
      ...(detalhe && { base: reais(detalhe.base), aliquota: Number(detalhe.aliquota) / 10_000 }),
    });
    return valor;
  };
  const sobre = (id: TributoId, nome: string, base: bigint, t: bigint, formula: string, fundamento: string) =>
    lancar(id, nome, aplicar(base, t), formula, fundamento, { base, aliquota: t });

  const frete = converter(imp.frete ?? 0, imp.cambio, 'frete');
  const va = converter(imp.mercadoria, imp.cambio, 'mercadoria') + frete + converter(imp.seguro ?? 0, imp.cambio, 'seguro');

  const ii = sobre('ii', 'Imposto de Importação', va, taxa(a.ii, 'ii'), 'valor aduaneiro × alíquota', 'DL 37/1966, art. 2º');

  const zeraIpi = novo && !imp.mantemIpi;
  const ipiInformado = taxa(a.ipi, 'ipi');
  const ipi = sobre('ipi', 'IPI', va + ii, zeraIpi ? 0n : ipiInformado,
    '(valor aduaneiro + II) × alíquota', zeraIpi ? 'ADCT, art. 126, III, a' : 'CTN, art. 47, I');
  if (zeraIpi && ipiInformado > 0n) {
    avisos.push('IPI zerado em 2027. Se o produto está na lista da Zona Franca de Manaus, use mantemIpi.');
  }

  const siscomex = lancar('siscomex', 'Taxa Siscomex', taxaSiscomex(imp.adicoes ?? 1),
    'valor fixo + valor por adição', 'Portaria ME 4.131/2021');
  const afrmm = imp.modal === 'maritimo'
    ? sobre('afrmm', 'AFRMM', frete, taxa(8, 'afrmm'), 'frete marítimo × alíquota', 'Lei 10.893/2004, art. 6º, I')
    : 0n;
  const antidumping = imp.antidumping
    ? lancar('antidumping', 'Direito antidumping', centavos(imp.antidumping, 'antidumping'), 'valor informado', 'Lei 9.019/1995')
    : 0n;

  let consumo = 0n;
  let consumoNoIcms = 0n;
  if (novo) {
    const base = va + ii + siscomex + afrmm + antidumping;
    const formula = '(valor aduaneiro + II + Siscomex + AFRMM + antidumping) × alíquota';
    consumo += sobre('cbs', 'CBS', base, taxa(a.cbs ?? 10.4, 'cbs'), formula,
      'LC 214/2025, arts. 69 e 347; Resolução do Senado 61/2026');
    consumo += sobre('ibs', 'IBS', base, taxa(a.ibs ?? 0.1, 'ibs'), formula, 'LC 214/2025, arts. 69 e 344');
    consumoNoIcms = imp.cbsIbsNaBaseDoIcms === false ? 0n : consumo;
    avisos.push('A inclusão de CBS e IBS na base do ICMS é a posição dos fiscos estaduais e está em disputa judicial.');
  } else {
    const formula = 'valor aduaneiro × alíquota';
    consumo += sobre('pis', 'PIS-Importação', va, taxa(a.pis ?? 2.1, 'pis'), formula, 'Lei 10.865/2004, arts. 7º e 8º');
    consumo += sobre('cofins', 'Cofins-Importação', va, taxa(a.cofins ?? 9.65, 'cofins'), formula, 'Lei 10.865/2004, arts. 7º e 8º');
    consumoNoIcms = consumo;
    avisos.push('CBS e IBS de teste (0,9% e 0,1%) não entram na conta: em 2026 são compensados com PIS/Cofins.');
  }

  const despesas = centavos(imp.despesasAduaneiras ?? 0, 'despesasAduaneiras');
  const aliqIcms = taxa(a.icms ?? icmsGeral(imp.uf, imp.data), 'icms');
  const aliqFcp = taxa(a.fcp ?? 0, 'fcp');
  const baseIcms = baseComImpostoPorDentro(
    va + ii + ipi + consumoNoIcms + siscomex + afrmm + antidumping + despesas, aliqIcms + aliqFcp,
  );
  sobre('icms', 'ICMS', baseIcms, aliqIcms, 'soma das parcelas ÷ (1 − alíquota) × alíquota', 'LC 87/1996, art. 13, V e § 1º, I');
  if (aliqFcp > 0n) {
    sobre('fcp', 'Fundo de combate à pobreza', baseIcms, aliqFcp, 'base do ICMS × alíquota', 'ADCT, art. 82, § 1º');
  }

  const desembolso = va + tributos + despesas + centavos(imp.outrosCustos ?? 0, 'outrosCustos');
  return {
    regime: novo ? 'cbs-ibs' : 'pis-cofins',
    valorAduaneiro: reais(va),
    parcelas,
    totalTributos: reais(tributos),
    desembolso: reais(desembolso),
    creditos: reais(creditos),
    custo: reais(desembolso - creditos),
    avisos,
  };
}

export interface Comparacao {
  antes: Resultado;
  depois: Resultado;
  diferencaDesembolso: number;
  diferencaCusto: number;
}

/** A mesma importação registrada em 31/12/2026 e em 01/01/2027. */
export function compararVirada(imp: Omit<Importacao, 'data'>): Comparacao {
  const antes = calcular({ ...imp, data: '2026-12-31' });
  const depois = calcular({ ...imp, data: VIRADA });
  const diferenca = (x: number, y: number) => (Math.round(x * 100) - Math.round(y * 100)) / 100;
  return {
    antes, depois,
    diferencaDesembolso: diferenca(depois.desembolso, antes.desembolso),
    diferencaCusto: diferenca(depois.custo, antes.custo),
  };
}

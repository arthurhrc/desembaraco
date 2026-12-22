import { describe, expect, it } from 'vitest';
import { calcular, compararVirada, icmsGeral, UFS, type Importacao, type TributoId } from '../src/index.ts';
import { aplicar, baseComImpostoPorDentro, centavos } from '../src/dinheiro.ts';
import { taxaSiscomex } from '../src/tabelas.ts';

// VA = (9.000 + 900 + 100) × 5 = 50.000; frete = 4.500
const base: Importacao = {
  data: '2026-12-31', mercadoria: 9000, frete: 900, seguro: 100, cambio: 5,
  modal: 'maritimo', uf: 'SP', aliquotas: { ii: 20, ipi: 10 },
};
const valor = (r: ReturnType<typeof calcular>, id: TributoId) => r.parcelas.find((p) => p.id === id)?.valor;

describe('2026, conferido à mão', () => {
  const r = calcular(base);
  it.each([
    ['ii', 10000], ['ipi', 6000], ['pis', 1050], ['cofins', 4825], ['siscomex', 154.23], ['afrmm', 360],
    // 72.389,23 ÷ 0,82 = 88.279,55; × 18% = 15.890,32
    ['icms', 15890.32],
  ] as [TributoId, number][])('%s = %d', (id, esperado) => expect(valor(r, id)).toBe(esperado));
  it('totais', () => {
    expect(r.regime).toBe('pis-cofins');
    expect(r.totalTributos).toBe(38279.55);
    expect(r.desembolso).toBe(88279.55);
    expect(r.creditos).toBe(27765.32);
    expect(r.custo).toBe(60514.23);
  });
  it('não cobra CBS nem IBS', () => expect(valor(r, 'cbs')).toBeUndefined());
});

describe('2027, conferido à mão', () => {
  const r = calcular({ ...base, data: '2027-01-01' });
  it.each([
    // base CBS = 50.000 + 10.000 + 154,23 + 360 = 60.514,23
    ['ii', 10000], ['ipi', 0], ['cbs', 6293.48], ['ibs', 60.51],
    // 66.868,22 ÷ 0,82 = 81.546,61; × 18% = 14.678,39
    ['icms', 14678.39],
  ] as [TributoId, number][])('%s = %d', (id, esperado) => expect(valor(r, id)).toBe(esperado));
  it('não cobra PIS nem Cofins', () => expect(valor(r, 'pis')).toBeUndefined());
  it('mantém IPI de produto da Zona Franca, fora da base da CBS', () => {
    const zfm = calcular({ ...base, data: '2027-01-01', mantemIpi: true });
    expect(valor(zfm, 'ipi')).toBe(6000);
    expect(valor(zfm, 'cbs')).toBe(6293.48);
  });
  it('tira CBS e IBS da base do ICMS quando pedido', () => {
    const fora = calcular({ ...base, data: '2027-01-01', cbsIbsNaBaseDoIcms: false });
    // 60.514,23 ÷ 0,82 = 73.797,84; × 18% = 13.283,61
    expect(valor(fora, 'icms')).toBe(13283.61);
  });
});

describe('regras de entrada', () => {
  it('só cobra AFRMM no marítimo', () => expect(valor(calcular({ ...base, modal: 'aereo' }), 'afrmm')).toBeUndefined());
  it('soma o fundo de pobreza por dentro, junto com o ICMS', () => {
    const r = calcular({ ...base, uf: 'RJ', aliquotas: { ...base.aliquotas, fcp: 2 } });
    // 72.389,23 ÷ 0,78 = 92.806,71
    expect(valor(r, 'icms')).toBe(18561.34);
    expect(valor(r, 'fcp')).toBe(1856.13);
  });
  it('respeita a mudança de alíquota no meio do ano', () => {
    expect(icmsGeral('AL', '2026-03-31')).toBe(19);
    expect(icmsGeral('AL', '2026-04-01')).toBe(20.5);
    expect(UFS).toHaveLength(27);
  });
  it('separa crédito por tipo de comprador', () => {
    const creditos = (comprador: Importacao['comprador'], data = base.data) => calcular({ ...base, comprador, data }).creditos;
    expect(creditos('simples')).toBe(0);
    expect(creditos('lucro-presumido')).toBe(21890.32);
    expect(creditos('lucro-presumido', '2027-01-01')).toBe(creditos('lucro-real', '2027-01-01'));
  });
  it.each(['2025-12-31', '2028-01-01', '2026-02-30', '31/12/2026'])('recusa a data %s', (data) =>
    expect(() => calcular({ ...base, data })).toThrow(/^data:/));
  it('recusa valores inválidos dizendo o campo', () => {
    expect(() => calcular({ ...base, mercadoria: -1 })).toThrow(/^mercadoria:/);
    expect(() => calcular({ ...base, cambio: NaN })).toThrow(/^cambio:/);
    expect(() => calcular({ ...base, aliquotas: { ii: 0, ipi: 0, icms: 100 } })).toThrow(/^icms:/);
    expect(() => calcular({ ...base, adicoes: 0 })).toThrow(/^adicoes:/);
  });
});

describe('aritmética', () => {
  it('não herda o erro de ponto flutuante', () => {
    expect(centavos(1.005, 'x')).toBe(101n);
    expect(centavos(0.1 + 0.2, 'x')).toBe(30n);
    expect(centavos(1e-7, 'x')).toBe(0n);
  });
  it('percorre as faixas do Siscomex', () => {
    expect(taxaSiscomex(1)).toBe(15423n);
    expect(taxaSiscomex(2)).toBe(19279n);
    expect(taxaSiscomex(5)).toBe(28534n);
    expect(taxaSiscomex(51)).toBe(11567n + 7712n + 9255n + 11570n + 15420n + 23130n + 386n);
  });
  it('imposto por dentro fecha com a base', () => {
    for (let soma = 1n; soma < 50_000_000n; soma = soma * 3n + 7n) {
      for (const t of [40_000n, 170_000n, 205_000n, 230_000n]) {
        const b = baseComImpostoPorDentro(soma, t);
        const sobra = b - aplicar(b, t) - soma;
        expect(sobra >= -1n && sobra <= 1n).toBe(true);
      }
    }
  });
});

it('desembolso e custo sempre fecham com as parcelas', () => {
  for (const uf of UFS) for (const modal of ['maritimo', 'aereo'] as const) for (const mercadoria of [0, 0.01, 333.33, 98765.43]) {
    const { antes, depois } = compararVirada({ ...base, uf, modal, mercadoria, cambio: 5.4321, despesasAduaneiras: 12.34, outrosCustos: 56.78 });
    for (const r of [antes, depois]) {
      const c = (n: number) => Math.round(n * 100);
      const soma = r.parcelas.reduce((s, p) => s + c(p.valor), 0);
      expect(c(r.desembolso)).toBe(c(r.valorAduaneiro) + soma + 1234 + 5678);
      expect(c(r.custo)).toBe(c(r.desembolso) - c(r.creditos));
    }
  }
});

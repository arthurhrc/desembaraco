/** Dinheiro em centavos e taxas em milionésimos, sempre inteiros. */
const MILHAO = 1_000_000n;

/** Lê um number pela sua escrita decimal, para 1.005 não virar 1.00499999. */
function escalar(valor: number, casas: number, campo: string): bigint {
  if (!Number.isFinite(valor) || valor < 0) {
    throw new RangeError(`${campo}: esperado um número maior ou igual a zero, recebido ${valor}`);
  }
  if (valor >= 1e13) throw new RangeError(`${campo}: valor grande demais`);
  const texto = String(valor).includes('e') ? valor.toFixed(20) : String(valor);
  const [inteiro = '0', fracao = ''] = texto.split('.');
  const digitos = fracao.padEnd(casas + 1, '0');
  const base = BigInt(inteiro + digitos.slice(0, casas));
  return digitos.charCodeAt(casas) >= 53 ? base + 1n : base;
}

/** Divisão com arredondamento meio para cima. Só para valores não negativos. */
function dividir(n: bigint, d: bigint): bigint {
  return (n * 2n + d) / (d * 2n);
}

export const centavos = (reais: number, campo: string) => escalar(reais, 2, campo);
export const reais = (c: bigint) => Number(c) / 100;

/** Percentual (18 = 18%) para milionésimos. */
export function taxa(percentual: number, campo: string): bigint {
  return escalar(percentual, 4, campo);
}

export const aplicar = (base: bigint, t: bigint) => dividir(base * t, MILHAO);

/** Base que já contém o próprio imposto. */
export function baseComImpostoPorDentro(soma: bigint, t: bigint): bigint {
  if (t >= MILHAO) throw new RangeError('icms: a alíquota precisa ser menor que 100%');
  return dividir(soma * MILHAO, MILHAO - t);
}

/** Converte moeda estrangeira usando até 6 casas no câmbio. */
export function converter(valor: number, cambio: number, campo: string): bigint {
  return dividir(escalar(valor, 2, campo) * escalar(cambio, 6, 'cambio'), MILHAO);
}

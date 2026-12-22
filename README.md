# Desembaraço

Quanto custa trazer uma carga para o Brasil, antes e depois da CBS.

Em 1º de janeiro de 2027, CBS e IBS substituem PIS e Cofins na importação, e o IPI vai a zero para quase tudo. Esta biblioteca calcula os dois lados da virada e mostra a conta: base, alíquota, fórmula e norma de cada tributo.

```ts
import { calcular, compararVirada } from 'desembaraco';

const carga = {
  mercadoria: 9000, frete: 900, seguro: 100, cambio: 5,
  modal: 'maritimo', uf: 'SP',
  aliquotas: { ii: 20, ipi: 10 },
} as const;

compararVirada(carga).diferencaDesembolso; // -6732.94
compararVirada(carga).diferencaCusto;      // 0, porque no Lucro Real a diferença era crédito

calcular({ ...carga, data: '2027-01-01' }).parcelas.find((p) => p.id === 'cbs');
// { base: 60514.23, aliquota: 10.4, valor: 6293.48, recuperavel: true, ... }
```

## O que calcula

| | 2026 | 2027 | Base |
|---|---|---|---|
| II | alíquota do produto | alíquota do produto | valor aduaneiro |
| IPI | alíquota da TIPI | zero, salvo lista da Zona Franca | valor aduaneiro + II |
| PIS e Cofins | 2,1% e 9,65% | extintos | valor aduaneiro |
| CBS e IBS | fase de teste, fora da conta | 10,4% e 0,1% | valor aduaneiro + II + Siscomex + AFRMM + antidumping |
| AFRMM | 8% | 8% | frete marítimo |
| Taxa Siscomex | por adição | por adição | |
| ICMS | por UF | por UF | tudo acima + despesas aduaneiras, por dentro |

## Decisões

- **Centavos inteiros.** Valores são `BigInt` por dentro, arredondados meio para cima em cada tributo. A entrada é lida pela escrita decimal, então `1.005` não vira `1.00499`.
- **A data define a regra.** Datas fora de 2026 e 2027 dão erro. A CBS de 2028 ainda não foi fixada, e chutar seria pior que recusar.
- **Divergência fica exposta.** Os estados incluem CBS e IBS na base do ICMS a partir de 2027, e há decisões judiciais contrárias. O padrão segue os estados; `cbsIbsNaBaseDoIcms: false` mostra o outro cenário.
- **Custo não é desembolso.** `comprador` separa o que volta como crédito, supondo revenda tributada.

## O que não cobre

Substituição tributária, Imposto Seletivo, regimes especiais (drawback, ex-tarifário), benefícios estaduais e remessas de pessoa física.

A alíquota geral de ICMS de cada UF e a taxa Siscomex foram conferidas em tabelas públicas de terceiros em 22/12/2026, não no texto de cada norma. Informe `aliquotas.icms` quando o produto tiver outra. O resultado é uma estimativa e não substitui contador nem despachante.

## Desenvolvimento

```sh
yarn
yarn test
yarn dev    # a tela, em site/
```

Achou uma alíquota desatualizada? Abra uma issue com o link da norma.

MIT

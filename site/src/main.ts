import '@fontsource/barlow/latin-400.css';
import '@fontsource/barlow/latin-600.css';
import '@fontsource/barlow-condensed/latin-600.css';
import '@fontsource/barlow-condensed/latin-700.css';
import './estilo.css';
import { compararVirada, icmsGeral, UFS, type Comparacao, type Importacao, type Resultado, type TributoId, type UF } from '../../src/index.ts';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const form = $<HTMLFormElement>('carga');
const campo = (id: string) => $<HTMLInputElement>(id);

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const curto = new Intl.NumberFormat('pt-BR', { notation: 'compact', maximumFractionDigits: 1 });
const pct = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 4 });

const GRUPOS: { cor: string; nome: (r: Resultado) => string; ids: TributoId[] }[] = [
  { cor: 'ii', nome: () => 'II', ids: ['ii'] },
  { cor: 'ipi', nome: () => 'IPI', ids: ['ipi'] },
  { cor: 'federal', nome: (r) => (r.regime === 'cbs-ibs' ? 'CBS e IBS' : 'PIS e Cofins'), ids: ['pis', 'cofins', 'cbs', 'ibs'] },
  { cor: 'icms', nome: () => 'ICMS', ids: ['icms', 'fcp'] },
];

function el(tag: string, classe = '', texto = ''): HTMLElement {
  const e = document.createElement(tag);
  if (classe) e.className = classe;
  if (texto) e.textContent = texto;
  return e;
}

/** Aceita 20.000, 20.000,50, 5,40 e 5.40. */
function numero(id: string): number {
  const bruto = campo(id).value.trim();
  if (!bruto) return 0;
  const texto = bruto.includes(',') || /^\d{1,3}(\.\d{3})+$/.test(bruto)
    ? bruto.replace(/\./g, '').replace(',', '.')
    : bruto;
  const n = /^\d+(\.\d*)?$|^\.\d+$/.test(texto) ? Number(texto) : NaN;
  campo(id).toggleAttribute('aria-invalid', Number.isNaN(n));
  if (Number.isNaN(n)) {
    const rotulo = campo(id).closest('label')?.firstChild?.textContent;
    throw new RangeError(`Confira o campo ${rotulo}: use só números, como 1.250,00.`);
  }
  return n;
}

function lerCarga(): Omit<Importacao, 'data'> {
  return {
    mercadoria: numero('mercadoria'), frete: numero('frete'), seguro: numero('seguro'),
    cambio: numero('cambio'), adicoes: numero('adicoes'),
    modal: campo('modal').value as Importacao['modal'],
    uf: campo('uf').value as UF,
    comprador: campo('comprador').value as Importacao['comprador'],
    aliquotas: {
      ii: numero('ii'), ipi: numero('ipi'), fcp: numero('fcp'),
      ...(campo('icms').value.trim() && { icms: numero('icms') }),
    },
    mantemIpi: campo('mantemIpi').checked,
    cbsIbsNaBaseDoIcms: campo('cbsIbsNaBaseDoIcms').checked,
    despesasAduaneiras: numero('despesasAduaneiras'),
    outrosCustos: numero('outrosCustos'),
  };
}

function pilha(r: Resultado, ano: string, maior: number): HTMLElement {
  const coluna = el('figure', 'pilha');
  coluna.append(el('figcaption', '', ano));
  const blocos = el('div', 'blocos');
  const somar = (ids: TributoId[]) => r.parcelas.filter((p) => ids.includes(p.id)).reduce((s, p) => s + p.valor, 0);
  const itens = [
    { cor: 'carga', nome: 'Carga', valor: r.valorAduaneiro },
    ...GRUPOS.map((g) => ({ cor: g.cor, nome: g.nome(r), valor: somar(g.ids) })),
  ];
  itens.push({ cor: 'outros', nome: 'Taxas e despesas', valor: r.desembolso - itens.reduce((s, i) => s + i.valor, 0) });
  for (const i of itens) {
    if (i.valor < 0.005) continue;
    const fracao = i.valor / maior;
    const bloco = el('div', `bloco ${i.cor}${fracao < 0.03 ? ' fino' : fracao < 0.055 ? ' medio' : ''}`);
    bloco.style.height = `${fracao * 100}%`;
    bloco.title = `${i.nome}: ${brl.format(i.valor)}`;
    bloco.append(el('span', '', i.nome), el('b', '', curto.format(i.valor)));
    blocos.append(bloco);
  }
  coluna.append(blocos);
  return coluna;
}

function total(r: Resultado): HTMLElement {
  const lista = el('dl');
  for (const [nome, valor] of [['Sai do caixa', r.desembolso], ['Volta em crédito', r.creditos], ['Custo final', r.custo]] as const) {
    const linha = el('div');
    linha.append(el('dt', '', nome), el('dd', '', brl.format(valor)));
    lista.append(linha);
  }
  return lista;
}

function memoria({ antes, depois }: Comparacao): void {
  const tabela = $('memoria');
  const cabeca = el('thead');
  const titulos = el('tr');
  for (const t of ['Tributo', '31/12/2026', '01/01/2027', 'Como se calcula']) {
    const th = el('th', '', t);
    th.setAttribute('scope', 'col');
    titulos.append(th);
  }
  cabeca.append(titulos);
  const corpo = el('tbody');
  const ordem: TributoId[] = ['ii', 'ipi', 'pis', 'cofins', 'cbs', 'ibs', 'siscomex', 'afrmm', 'icms', 'fcp'];
  for (const id of ordem) {
    const [a, d] = [antes, depois].map((r) => r.parcelas.find((p) => p.id === id));
    const ref = d ?? a;
    if (!ref) continue;
    const linha = el('tr');
    const nome = el('th', '', ref.nome);
    nome.setAttribute('scope', 'row');
    nome.prepend(el('i', GRUPOS.find((g) => g.ids.includes(id))?.cor ?? 'outros'));
    linha.append(nome);
    for (const p of [a, d]) {
      const celula = el('td', 'num', p ? brl.format(p.valor) : 'não existe');
      if (!p) celula.classList.add('ausente');
      if (p?.base !== undefined) celula.append(el('small', '', `${pct.format(p.aliquota!)}% de ${brl.format(p.base)}`));
      linha.append(celula);
    }
    const como = el('td', 'como', ref.formula);
    como.append(el('small', '', ref.fundamento));
    linha.append(como);
    corpo.append(linha);
  }
  tabela.replaceChildren(cabeca, corpo);
}

function manchete(c: Comparacao): void {
  const frase = (v: number) => (v === 0 ? 'não muda' : `${v < 0 ? 'cai' : 'sobe'} ${brl.format(Math.abs(v))}`);
  $('manchete').textContent = c.diferencaDesembolso === 0
    ? 'Na virada para 2027, o desembolso desta carga não muda'
    : `Na virada para 2027, o desembolso desta carga ${frase(c.diferencaDesembolso)}`;
  $('explica').textContent = `Descontados os créditos do importador, o custo final ${frase(c.diferencaCusto)}. `
    + 'Em 1º de janeiro a CBS e o IBS entram no lugar de PIS e Cofins, e o IPI vai a zero para quase tudo.';
}

function atualizar(): void {
  const uf = campo('uf').value as UF;
  const geral = icmsGeral(uf, '2026-12-31');
  campo('icms').placeholder = pct.format(geral);
  $('dica-icms').textContent = `Em branco, usa a alíquota geral: ${pct.format(geral)}% em ${uf}.`;
  form.querySelectorAll('[aria-invalid]').forEach((e) => e.removeAttribute('aria-invalid'));
  const erro = $('erro');
  try {
    const c = compararVirada(lerCarga());
    const maior = Math.max(c.antes.desembolso, c.depois.desembolso) || 1;
    $('pilhas').replaceChildren(pilha(c.antes, '31 dez 2026', maior), pilha(c.depois, '1º jan 2027', maior));
    $('totais').replaceChildren(total(c.antes), total(c.depois));
    memoria(c);
    manchete(c);
    $('avisos').replaceChildren(...[...new Set([...c.antes.avisos, ...c.depois.avisos])]
      .map((a) => el('li', '', a.replace('use mantemIpi', 'marque a opção no formulário'))));
    erro.hidden = true;
  } catch (e) {
    if (!(e instanceof RangeError)) throw e;
    erro.textContent = e.message;
    erro.hidden = false;
  }
}

function link(): string {
  const url = new URL(location.href);
  url.search = '';
  for (const c of form.querySelectorAll<HTMLInputElement>('input, select')) {
    url.searchParams.set(c.id, c.type === 'checkbox' ? String(+c.checked) : c.value);
  }
  return url.href;
}

for (const uf of UFS) campo('uf').append(new Option(uf, uf, uf === 'SC', uf === 'SC'));
for (const [id, valor] of new URLSearchParams(location.search)) {
  const c = form.querySelector<HTMLInputElement>(`#${CSS.escape(id)}`);
  if (!c) continue;
  if (c.type === 'checkbox') c.checked = valor === '1';
  else {
    const padrao = c.value;
    c.value = valor;
    if (!c.value && valor) c.value = padrao;
  }
}

form.addEventListener('input', atualizar);
form.addEventListener('submit', (e) => e.preventDefault());
$('copiar').addEventListener('click', async () => {
  const endereco = link();
  history.replaceState(null, '', endereco);
  const botao = $('copiar');
  const texto = botao.textContent;
  try {
    await navigator.clipboard.writeText(endereco);
    botao.textContent = 'Link copiado';
  } catch {
    botao.textContent = 'O link está na barra de endereço';
  }
  setTimeout(() => { botao.textContent = texto; }, 2500);
});
atualizar();

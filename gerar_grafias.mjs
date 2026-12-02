// Gera grafias_dados.js a partir dos resumos das grafias em JSON (Ajuda > Consultar grafias).
// Os dados entram no programa, para a consulta funcionar sem internet e no arquivo único do dist.
//
//   node gerar_grafias.mjs ["D:\teste braúna\grafias"]
//
// Os pontos que o levantamento (regras-braille-tinta.md, Parte 3) achou errados nos JSON não são
// corrigidos aqui: ficam marcados "conferir", para a pessoa olhar a grafia original.

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const pasta = dirname(fileURLToPath(import.meta.url));
const origem = process.argv[2] || "D:/teste braúna/grafias";
const ler = (nome) => JSON.parse(readFileSync(join(origem, nome), "utf8"));

const DOMINIOS = {
  sistema_braille: "Sistema braille",
  ortografia: "Ortografia",
  numeros: "Números",
  matematica: "Matemática",
  tipografia: "Tipografia",
  pontuacao: "Pontuação",
  sinais_especiais: "Sinais especiais",
  producao: "Produção",
  informatica: "Informática",
};

// Problemas conhecidos dos JSON (Parte 3 do levantamento), por entrada.
const CONFERIR = {
  "GBP-S005": "Os exemplos das séries 3 e 4 estão em braille norte-americano no resumo.",
  "GBP-012": "No resumo a adição aparece como pontos 26; o sinal de adição é 235.",
  "GBP-015": "Cita a regra “QUI-R001”, que não existe.",
  "GBP-018": "No resumo a exclamação aparece como pontos 6; a exclamação é 235.",
  "GBP-019": "Os parênteses compostos 5-126 / 5-345 são a forma do contexto informático; no texto comum são 126-3 / 6-345.",
  "GBP-021": "No resumo a interrogação aparece como pontos 56; a interrogação é 26.",
  "GBP-024": "“Versus” aparece como 236; é 46-236.",
  "GQ-029": "O próprio resumo marca o alfabeto grego para revisão manual.",
  "SB-133": "O código BF não bate com os pontos: é _- (não l-).",
  "SB-134": "O código BF não bate com os pontos: é _: (não l:).",
  "SB-229": "O código BF não bate com os pontos: é ê, (não ê~).",
  "SB-283": "O código BF não bate com os pontos: é ^ï (não aï).",
  "SB-318": "O código BF é igual ao do laplaciano: confira.",
  "SB-347": "O código BF não bate com os pontos: é w: (não r:).",
  "SB-403": "O código BF não bate com os pontos: é }{f (não {}f).",
  "SB-237": "Os pontos estão errados no resumo: confira na grafia.",
  "SB-311": "Os pontos estão errados no resumo: confira na grafia.",
  "SB-314": "Os pontos estão errados no resumo: confira na grafia.",
  "SB-324": "Os pontos estão errados no resumo: confira na grafia.",
  "SB-279": "Os pontos estão errados no resumo: confira na grafia.",
  "SB-280": "Os pontos estão errados no resumo: confira na grafia.",
};

const textos = (lista) => (Array.isArray(lista) ? lista : lista ? [lista] : []).map(paraTexto).filter(Boolean);

function paraTexto(valor) {
  if (valor == null) return "";
  if (typeof valor !== "object") return String(valor).trim();
  if (Array.isArray(valor)) return valor.map(paraTexto).filter(Boolean).join("; ");
  const rotulos = { correto: "Correto", incorreto: "Incorreto", serie: "Série", tinta: "Tinta", braille_descricao: "Braille", leitura: "Leitura", situacao: "Situação" };
  return Object.entries(valor)
    .map(([chave, item]) => {
      const texto = paraTexto(item);
      if (!texto) return "";
      return rotulos[chave] ? `${rotulos[chave]}: ${texto}` : texto;
    })
    .filter(Boolean)
    .join(" — ");
}

function item(entrada, { topico, texto }) {
  const saida = {
    id: entrada.id,
    topico,
    tema: entrada.tema,
    resumo: entrada.resumo || "",
    texto: texto || "",
    exemplos: textos(entrada.exemplos),
    excecoes: textos(entrada.excecoes),
    observacoes: textos(entrada.observacoes || entrada.observacao),
    alertas: textos(entrada.alerta),
    simbolos: (entrada.simbolos || []).map((simbolo) => ({
      sinal: simbolo.sinal || "",
      nome: simbolo.nome || simbolo.corresponde_a || simbolo.significado || "",
      pontos: simbolo.pontos || "",
      ascii: simbolo.braille_ascii || "",
      nota: simbolo.nome && simbolo.significado && simbolo.significado !== simbolo.nome ? simbolo.significado : "",
    })),
    fonte: entrada.fonte || "",
  };
  if (CONFERIR[entrada.id]) saida.conferir = CONFERIR[entrada.id];
  if (/translinea/i.test(JSON.stringify(entrada)) && entrada.id.startsWith("GQ-")) {
    saida.conferir = [saida.conferir, "A translineação do resumo de Química não repete o operador, ao contrário do CMU: confira."].filter(Boolean).join(" ");
  }
  return saida;
}

const cabecalho = (meta, sigla, nome, aviso) => ({
  sigla,
  nome,
  titulo: meta.titulo,
  edicao: meta.edicao || "",
  orgao: meta.orgao || meta.origem || "",
  aviso,
});

const nt = ler("normas_tecnicas_producao_braille.json");
const gbp = ler("grafia_braille_lingua_portuguesa.json");
const cmu = ler("codigo_matematico_unificado_cmu.json");
const quimica = ler("grafia_quimica_braille.json");
const informatica = ler("grafia_braille_informatica.json");
const tabela = ler("tabela_simbolos_braille.json");

// A Tabela de Símbolos vira uma entrada por categoria, com os símbolos numa tabela.
const categorias = new Map();
for (const simbolo of tabela.simbolos) {
  if (!categorias.has(simbolo.categoria)) categorias.set(simbolo.categoria, []);
  categorias.get(simbolo.categoria).push(simbolo);
}
const itensDaTabela = [...categorias].map(([categoria, simbolos], indice) => ({
  id: `SB-C${String(indice + 1).padStart(2, "0")}`,
  topico: categoria,
  tema: categoria,
  resumo: `${simbolos.length} ${simbolos.length === 1 ? "símbolo" : "símbolos"}.`,
  texto: "",
  exemplos: [],
  excecoes: [],
  observacoes: [],
  alertas: [],
  simbolos: simbolos.map((simbolo) => {
    const linha = {
      id: simbolo.id,
      sinal: simbolo.caractere_tinta || "",
      nome: simbolo.nome,
      pontos: (simbolo.pontos_braille || "").replace(/^\((.*)\)$/, "$1"),
      bf: simbolo.equivalente_braille_facil || "",
    };
    if (CONFERIR[simbolo.id]) linha.conferir = CONFERIR[simbolo.id];
    return linha;
  }),
  fonte: "",
}));

const grafias = [
  {
    ...cabecalho(nt.meta, "NT", "Normas Técnicas", "Resumo incompleto: faltam as seções 4, 8, 12, 16, 21 e 22, e não há regra para a forma da linha de cabeçalho."),
    itens: nt.normas.map((entrada) => item(entrada, { topico: entrada.secao, texto: entrada.conteudo })),
  },
  {
    ...cabecalho(gbp.meta, "GBP", "Grafia Braille para a Língua Portuguesa", "Faltam no resumo os parágrafos de translineação, datas, horas e abreviaturas. Pontos que o levantamento achou errados estão marcados “conferir”."),
    itens: gbp.regras.map((entrada) => item(entrada, { topico: `§${entrada.paragrafo} · ${DOMINIOS[entrada.dominio] || entrada.dominio}`, texto: entrada.regra })),
  },
  {
    ...cabecalho(cmu.meta, "CMU", "Código Matemático Unificado", "Muitos símbolos do resumo estão sem os pontos (gregos, conjuntos, raiz, trigonometria)."),
    itens: cmu.entradas.map((entrada) => item(entrada, { topico: entrada.secao, texto: entrada.conteudo })),
  },
  {
    ...cabecalho(quimica.meta, "Química", "Grafia Química Braille", "O alfabeto grego está marcado para revisão manual, e a translineação difere da do CMU."),
    itens: quimica.regras.map((entrada) => item(entrada, { topico: entrada.secao, texto: entrada.conteudo })),
  },
  {
    ...cabecalho(informatica.meta, "Informática", "Grafia Braille para Informática", "Edição de 2005, declarada experimental."),
    itens: informatica.regras.map((entrada) => item(entrada, { topico: entrada.secao, texto: entrada.conteudo })),
  },
  {
    ...cabecalho(tabela.meta, "Símbolos", "Tabela de Símbolos Braille", "Com o código do Braille Fácil de cada símbolo. Alguns códigos e pontos não batem (marcados “conferir”); faltam os ids 135, 136, 340 e 341 e a transpaginação."),
    itens: itensDaTabela,
  },
];

// Campos vazios saem, para o arquivo ficar menor.
const limpo = JSON.stringify(grafias, (chave, valor) => (valor === "" || (Array.isArray(valor) && !valor.length) ? undefined : valor));
const saida = `// Gerado por gerar_grafias.mjs a partir dos resumos das grafias em JSON. Não editar à mão.\nexport const grafias = ${limpo};\n`;
writeFileSync(join(pasta, "grafias_dados.js"), saida);
const total = grafias.reduce((soma, grafia) => soma + grafia.itens.length, 0);
const simbolos = grafias.reduce((soma, grafia) => soma + grafia.itens.reduce((parcial, entrada) => parcial + entrada.simbolos.length, 0), 0);
console.log(`grafias_dados.js: ${grafias.length} grafias, ${total} entradas, ${simbolos} símbolos, ${Math.round(saida.length / 1024)} KB`);

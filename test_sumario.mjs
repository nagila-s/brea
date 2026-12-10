import { formatar } from "./pagina.js";
import { acertarSumario, ligarSumario, lerEntradas, trocarNumero } from "./sumario.js";

function falha(mensagem, dado) {
  throw new Error(`${mensagem}: ${JSON.stringify(dado, null, 1)}`);
}

const op = { codigo: "unificado", numero: true, colunasPadrao: 34, linhasPadrao: 8 };
const paginar = (linhas) => formatar(linhas, op, false, { semVista: true }).estrutura;
const braille = (linhas) => formatar(linhas, op, false).linhas.filter((linha) => linha.tipo === "braille").map((linha) => `${linha.pagina}|${linha.texto}`).join("\n");

const livro = [
  "<r+>",
  "          Sumário",
  "",
  " Primeiro capítulo :::::::::::: 1",
  " Segundo capítulo ::::::::::::: 3",
  "<r->",
  "<t+1>",
  "          Primeiro capítulo",
  "",
  "  Um texto qualquer.",
  "<P>",
  "",
  "<P>",
  "          Segundo capítulo",
  "",
  "  Outro texto.",
];

// Ligar: uma âncora antes da entrada e outra, com o mesmo número, antes do título.
const ligado = ligarSumario([livro], paginar);
const texto = ligado.textos[0];
if (ligado.ligadas.length !== 2 || ligado.soltas.length) falha("ligação", ligado);
const esperado = [
  "<r+>", "          Sumário", "",
  "<*** sumário S1 ***>", " Primeiro capítulo :::::::::::: 1",
  "<*** sumário S2 ***>", " Segundo capítulo ::::::::::::: 3",
  "<r->", "<t+1>",
  "<*** título S1 ***>", "          Primeiro capítulo", "", "  Um texto qualquer.", "<P>", "", "<P>",
  "<*** título S2 ***>", "          Segundo capítulo", "", "  Outro texto.",
];
if (texto.join("\n") !== esperado.join("\n")) falha("âncoras", texto);
// As âncoras não mudam o braille nem a paginação.
if (braille(texto) !== braille(livro)) falha("as âncoras mudaram o braille", texto);
// Ligar de novo não muda nada.
if (ligarSumario([texto], paginar).textos[0].join("\n") !== texto.join("\n")) falha("ligar de novo", texto);
if (acertarSumario([texto], paginar).trocas.length) falha("sumário certo foi trocado", acertarSumario([texto], paginar).trocas);

// O título muda de página: o número da entrada acompanha, sem a pessoa mexer.
const empurrado = texto.slice();
empurrado.splice(texto.indexOf("<*** título S2 ***>"), 0, "<P>", "");
const acertado = acertarSumario([empurrado], paginar);
if (acertado.trocas.length !== 1 || acertado.trocas[0].de !== 3 || acertado.trocas[0].para !== 4) falha("acerto", acertado.trocas);
if (acertado.textos[0][6] !== " Segundo capítulo ::::::::::::: 4") falha("linha acertada", acertado.textos[0][6]);

// Com dois algarismos, o pontilhado perde um ponto (a linha fica do mesmo tamanho).
if (trocarNumero(" Segundo capítulo ::::::::::::: 4", 12) !== " Segundo capítulo :::::::::::: 12") falha("pontilhado", trocarNumero(" Segundo capítulo ::::::::::::: 4", 12));
if (trocarNumero(" Título :::: 120", 9) !== " Título :::::: 9") falha("pontilhado maior", trocarNumero(" Título :::: 120", 9));

// Entrada em duas linhas: a âncora vai antes da primeira.
const duas = lerEntradas(["<r+>", " Unidade 1: Dança: ", "  criação e interpretação ::: 1", "<r->"]);
if (duas.length !== 1 || duas[0].primeira !== 1 || duas[0].titulo !== "Unidade 1: Dança: criação e interpretação") falha("entrada em duas linhas", duas);

// Livro em partes: o sumário da 1ª parte aponta para um título da 2ª; quando a 2ª parte muda,
// o número na 1ª é acertado.
{
  const parte1 = ["<r+>", " Primeiro capítulo :::::::::::: 1", " Segundo capítulo ::::::::::::: 5", "<r->", "<t+1>", "          Primeiro capítulo", "", "  Um texto qualquer."];
  const parte2 = ["<t+5>", "          Segundo capítulo", "", "  Outro texto."];
  const ligadas = ligarSumario([parte1, parte2], paginar);
  if (ligadas.ligadas.length !== 2) falha("partes: ligação", ligadas);
  if (!ligadas.textos[1].includes("<*** título S2 ***>")) falha("partes: âncora na 2ª parte", ligadas.textos[1]);
  const mudada = ligadas.textos.map((linhas) => linhas.slice());
  mudada[1][0] = "<t+7>";
  const acerto = acertarSumario(mudada, paginar);
  if (acerto.trocas.length !== 1 || acerto.trocas[0].parte !== 0 || acerto.trocas[0].para !== 7) falha("partes: acerto", acerto.trocas);
  // Sem a parte do título aberta, a entrada fica como está.
  if (acertarSumario([mudada[0]], paginar).trocas.length) falha("partes: título em parte fechada", acertarSumario([mudada[0]], paginar));
}

// Entrada cujo título não se acha (escrito diferente no corpo) fica solta, com a página declarada.
{
  const solto = ligarSumario([["<r+>", " Capítulo que não existe :::::: 1", "<r->", "<t+1>", "  Texto."]], paginar);
  if (solto.ligadas.length || solto.soltas.length !== 1) falha("solta", solto);
}

// Sumário feito do zero: as páginas vêm zeradas (000). Cada entrada fica com o título na ordem
// do livro, e o número é preenchido.
{
  const zerado = livro.map((linha) => linha.replace(/\d+$/, (numero) => (/:{3,} \d+$/.test(linha) ? "000" : numero)));
  if (!zerado.includes(" Primeiro capítulo :::::::::::: 000")) falha("zerado: montagem", zerado);
  const ligado0 = ligarSumario([zerado], paginar);
  if (ligado0.ligadas.length !== 2 || ligado0.soltas.length) falha("zerado: ligação", ligado0);
  const preenchido = acertarSumario(ligado0.textos, paginar).textos[0];
  // O 000 tem três algarismos: com um só, o pontilhado ganha dois pontos e a linha fica do mesmo tamanho.
  if (!preenchido.includes(" Primeiro capítulo :::::::::::::: 1") || !preenchido.includes(" Segundo capítulo ::::::::::::::: 3")) falha("zerado: números", preenchido);
}

console.log("sumário: ok");

// Quebras forçadas (regras A8 e A9 da equipe).
//
// O Braúna pagina exatamente como o BF (pagina.js), porque o livro ainda será aberto no BF e os
// dois têm de "perceber" a mesma quebra automática. Onde o corte do BF fere uma regra da equipe
// (uma letra sozinha junto do hífen, "a-/mor"; hífen na última linha da página), a correção é
// gravada no texto: a palavra desce para a linha de baixo, que começa com um espaço (dois,
// dentro do recuo). O BF obedece a essa quebra também. Antes dela vai uma linha de marcação,
// que o BF ignora e que a revisão lista:
//
//   ... o texto que vinha antes, sem a palavra
//   <*** quebra forçada: letra sozinha ***>
//    amor e o resto da linha
//
// Funções puras sobre as linhas do texto: não tocam no DOM.

import { classificar, preparar } from "./comandos.js?edicao=30";
import { formatar, quebrasRuins } from "./pagina.js?edicao=43";

const MOTIVOS = { A9: "letra sozinha", A8: "fim de página" };
const MARCA = /^<\*\*\* quebra forçada(?::\s*([^*]*?))?\s*\*\*\*>\s*$/;

function marcaDeQuebra(regra) {
  return `<*** quebra forçada: ${MOTIVOS[regra] || regra} ***>`;
}

function ehMarcaDeQuebra(linha) {
  return MARCA.test(linha || "");
}

// O braille do livro sem a disposição: as celas que vêm do texto, sem espaços nem o hífen do
// corte. Uma quebra forçada pode mudar onde as linhas quebram, nunca as celas.
function assinatura(estrutura) {
  const celas = [];
  for (const pagina of estrutura) {
    for (const item of pagina.corpo) {
      if (item.tipo !== "celas") continue;
      for (const cela of item.celas) if (cela.linhaOrigem != null && !cela.cortada && cela.tipo !== "espaco" && cela.dots !== "000000") celas.push(cela.dots);
    }
  }
  return celas.join(",");
}

// Grava a quebra antes da palavra. Devolve as linhas novas e onde a palavra foi parar, ou o
// motivo de não dar (trecho sem ajuste, título centralizado, palavra que já começa a linha).
function gravarQuebra(linhas, ruim, estados) {
  const { linha, coluna } = ruim.palavra;
  const original = linhas[linha];
  const estado = estados[linha];
  if (original == null || !estado) return { erro: "linha não encontrada" };
  if (estado.ajuste === false) return { erro: "trecho sem auto-ajuste (<F->)" };
  const prefixo = estado.recuo ? "  " : " ";
  const antes = original.slice(0, coluna).replace(/\s+$/, "");
  const depois = original.slice(coluna);
  if (!depois.trim()) return { erro: "palavra não encontrada no texto" };
  // A palavra já começa a linha do texto: basta o espaço no começo (se ainda não tiver).
  if (!antes.trim()) {
    if (/^\s/.test(original)) return { erro: "a linha já começa com espaço" };
    const novas = [...linhas.slice(0, linha), marcaDeQuebra(ruim.regra), prefixo + depois, ...linhas.slice(linha + 1)];
    return { linhas: novas, linhaNova: linha + 1, coluna: prefixo.length };
  }
  const novas = [...linhas.slice(0, linha), antes, marcaDeQuebra(ruim.regra), prefixo + depois, ...linhas.slice(linha + 1)];
  return { linhas: novas, linhaNova: linha + 2, coluna: prefixo.length };
}

function paginar(linhas, opcoes) {
  return formatar(linhas, opcoes, false, { semVista: true }).estrutura;
}

// Páginas automáticas com até 3 linhas de texto logo antes de um <P> (ou <t+N>): no livro
// finalizado, o trecho entre dois <P> não coube. Uma quebra forçada que cria uma dessas
// deixaria uma página quase vazia; ela não é gravada e fica para redistribuir à mão.
function paginasCurtas(estrutura) {
  let total = 0;
  for (let k = 1; k < estrutura.length - 1; k += 1) {
    const seguinte = estrutura[k + 1];
    if (estrutura[k].motivo !== "automatica" || (seguinte.motivo !== "forcada" && seguinte.motivo !== "titulo")) continue;
    const texto = estrutura[k].corpo.filter((item) => item.tipo === "celas" && !item.vazia).length;
    if (texto >= 1 && texto <= 3) total += 1;
  }
  return total;
}

// Corrige o livro inteiro, um corte por vez, em ordem: cada quebra gravada muda a paginação
// dali em diante, e o corte seguinte é procurado de novo. Uma quebra só fica se o braille do
// livro continuar o mesmo e a palavra que desceu não ficar com o mesmo problema.
//   inseridas: [{ linha, regra, motivo, palavra }] (linha = a da marcação, no texto novo)
//   pendentes: [{ linha, regra, motivo, erro }] cortes que não deu para corrigir
function forcarQuebras(linhasDoTexto, opcoes, { limite = 400 } = {}) {
  let linhas = linhasDoTexto.slice();
  let estrutura = paginar(linhas, opcoes);
  const marca = assinatura(estrutura);
  const ignorar = new Set();
  const inseridas = [];
  const pendentes = [];
  for (let volta = 0; volta < limite; volta += 1) {
    const ruim = quebrasRuins(estrutura).find((item) => !ignorar.has(`${item.palavra.linha}|${item.palavra.coluna}`));
    if (!ruim) break;
    const chave = `${ruim.palavra.linha}|${ruim.palavra.coluna}`;
    const palavra = (linhas[ruim.palavra.linha] || "").slice(ruim.palavra.coluna).match(/^\S+/)?.[0] || "";
    const proposta = gravarQuebra(linhas, ruim, preparar(linhas));
    let erro = proposta.erro;
    let nova = null;
    if (!erro) {
      nova = paginar(proposta.linhas, opcoes);
      if (assinatura(nova) !== marca) erro = "a quebra mudaria o braille";
      else if (paginasCurtas(nova) > paginasCurtas(estrutura)) erro = "a linha a mais não cabe antes do <P>: redistribua a página";
      else if (quebrasRuins(nova).some((item) => item.palavra.linha === proposta.linhaNova && item.palavra.coluna === proposta.coluna && item.regra === ruim.regra)) {
        erro = "a palavra continua cortada na linha de baixo";
      }
    }
    if (erro) {
      // Paginar a proposta move os parágrafos guardados (pagina.js) para as linhas dela:
      // pagina de novo o texto atual, para os números de linha voltarem a ser os dele.
      if (nova) estrutura = paginar(linhas, opcoes);
      ignorar.add(chave);
      pendentes.push({ linha: ruim.palavra.linha, regra: ruim.regra, motivo: MOTIVOS[ruim.regra], palavra, erro });
      continue;
    }
    // As quebras já gravadas abaixo desta linha descem junto.
    const passo = proposta.linhas.length - linhas.length;
    for (const item of inseridas) if (item.linha >= ruim.palavra.linha) item.linha += passo;
    for (const item of pendentes) if (item.linha > ruim.palavra.linha) item.linha += passo;
    inseridas.push({ linha: proposta.linhaNova - 1, regra: ruim.regra, motivo: MOTIVOS[ruim.regra], palavra });
    linhas = proposta.linhas;
    estrutura = nova;
  }
  inseridas.sort((a, b) => a.linha - b.linha);
  return { linhas, inseridas, pendentes };
}

// As quebras forçadas gravadas no texto, para a revisão: a linha da marcação, o motivo e se ela
// ainda é necessária. Sem a quebra, a palavra caberia inteira na linha de cima? Então ela sobrou
// de uma versão anterior do texto (alguém apagou ou mudou o que vinha antes).
function quebrasGravadas(linhas) {
  const lista = [];
  linhas.forEach((linha, indice) => {
    const m = linha.match(MARCA);
    if (!m) return;
    const seguinte = linhas[indice + 1] ?? "";
    lista.push({ linha: indice, motivo: (m[1] || "").trim(), palavra: seguinte.trim().match(/^\S+/)?.[0] || "", comEspaco: /^\s/.test(seguinte) });
  });
  return lista;
}

// A quebra forçada ainda faz falta? A palavra que ela desceu caberia inteira na linha braille
// de cima: então o BF não a cortaria ali, e a quebra só deixa uma linha curta no meio do
// parágrafo (sobrou de uma versão anterior do texto).
function quebraSobrando(estrutura, linhaDaMarca) {
  const linhas = [];
  for (const pagina of estrutura) for (const item of pagina.corpo) if (item.tipo === "celas") linhas.push({ item, colunas: pagina.colunas });
  const indice = linhas.findIndex(({ item }) => item.celas.some((cela) => cela.fonte?.linha === linhaDaMarca + 1));
  if (indice <= 0) return false;
  const { item, colunas } = linhas[indice];
  const anterior = linhas[indice - 1].item;
  if (anterior.vazia) return true;
  const inicio = item.celas.findIndex((cela) => cela.fonte?.linha === linhaDaMarca + 1);
  let fim = inicio;
  while (fim < item.celas.length && item.celas[fim].tipo !== "espaco") fim += 1;
  const palavra = fim - inicio;
  return anterior.celas.length + 1 + palavra <= colunas;
}

// Desfaz uma quebra forçada: tira a marcação e o espaço do começo da linha de baixo, que volta a
// continuar o parágrafo (o BF junta com um espaço).
function tirarQuebra(linhas, indice) {
  if (!ehMarcaDeQuebra(linhas[indice])) return linhas;
  const novas = linhas.slice();
  const seguinte = novas[indice + 1];
  if (seguinte != null && !classificar(seguinte)) novas[indice + 1] = seguinte.replace(/^\s+/, "");
  novas.splice(indice, 1);
  return novas;
}

export { assinatura, ehMarcaDeQuebra, forcarQuebras, marcaDeQuebra, quebraSobrando, quebrasGravadas, tirarQuebra };

// Sumário que se corrige sozinho.
//
// Cada entrada do sumário fica ligada ao seu título no corpo do livro por um par de âncoras,
// linhas de anotação que o BF ignora (não vão para o braille nem fecham o parágrafo):
//
//   no sumário                              no corpo do livro
//   <*** sumário S12 ***>                   <*** título S12 ***>
//    Foco na linguagem :::::::::: 9                   Foco na linguagem
//
// - O número (S12) é único no livro inteiro, em todas as partes. A âncora vai na linha logo
//   antes da primeira linha da entrada e logo antes da primeira linha do título.
// - Várias entradas podem apontar para o mesmo título: o sumário geral da 1ª parte e o sumário
//   da própria parte usam o mesmo número.
// - A página de cada entrada é a página braille onde está a primeira linha do título. A cada
//   paginação o número é reescrito e o pontilhado encolhe ou cresce para a linha ficar com o
//   mesmo tamanho.
//
// Funções puras: recebem o texto de cada parte (na ordem do livro) e uma função que pagina um
// texto (devolve a estrutura de pagina.js). Não tocam no DOM.

const ENTRADA = /^(.*?\S)(\s*)(:{3,})(\s*)(\d{1,4})(\s*)$/;
const ANCORA = /^<\*\*\* (sumário|título) S(\d+) \*\*\*>\s*$/;

function ancora(tipo, id) {
  return `<*** ${tipo} S${id} ***>`;
}

function lerAncora(linha) {
  const m = (linha || "").match(ANCORA);
  return m ? { tipo: m[1], id: Number(m[2]) } : null;
}

function normal(texto) {
  return texto.replace(/<[^>]*>/g, "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

// As entradas do sumário de uma parte: a linha do número, a primeira linha da entrada (que pode
// começar em linhas de cima, com as continuações recuadas), o título e a âncora, se houver.
function lerEntradas(linhas) {
  const entradas = [];
  for (let numero = 0; numero < linhas.length; numero += 1) {
    const m = linhas[numero].match(ENTRADA);
    if (!m || linhas[numero].startsWith("<")) continue;
    let titulo = m[1].trim();
    let primeira = numero;
    for (let acima = numero - 1; acima >= 0 && numero - acima <= 4; acima -= 1) {
      const linha = linhas[acima];
      if (!linha.trim() || linha.startsWith("<") || ENTRADA.test(linha)) break;
      titulo = `${linha.trim().replace(/-$/, "")}${linha.trim().endsWith("-") ? "" : " "}${titulo}`;
      primeira = acima;
      if (!/^\s{2}/.test(linhas[numero]) && !/^\s{2}/.test(linhas[acima + 1])) break;
    }
    const marca = lerAncora(linhas[primeira - 1]);
    entradas.push({
      linha: numero,
      primeira,
      titulo,
      declarada: Number(m[5]),
      // Sumário ainda por fazer: o número vem zerado (000).
      vazia: /^0+$/.test(m[5]),
      id: marca?.tipo === "sumário" ? marca.id : null,
    });
  }
  return entradas;
}

// Linha do texto → página braille (índice na estrutura), pela primeira linha braille que veio dela.
function paginasDasLinhas(estrutura) {
  const mapa = new Map();
  estrutura.forEach((pagina, indice) => {
    for (const item of pagina.corpo) if (item.origem != null && !mapa.has(item.origem)) mapa.set(item.origem, indice);
  });
  return mapa;
}

// A página braille (número impresso) de uma linha do texto. Linha que não gera braille (comando,
// comentário) fica com a página da primeira linha seguinte que gera.
function rotuloDaLinha(estrutura, mapa, linha) {
  for (let alvo = linha; alvo <= linha + 12; alvo += 1) {
    if (mapa.has(alvo)) return estrutura[mapa.get(alvo)].numeroTexto || null;
  }
  return null;
}

function maiorId(textos) {
  let maior = 0;
  for (const linhas of textos) for (const linha of linhas) {
    const marca = lerAncora(linha);
    if (marca) maior = Math.max(maior, marca.id);
  }
  return maior;
}

// Os títulos ancorados do livro: id → { parte, linha (a do título, depois da âncora) }.
function titulosAncorados(textos) {
  const titulos = new Map();
  textos.forEach((linhas, parte) => {
    linhas.forEach((linha, indice) => {
      const marca = lerAncora(linha);
      if (marca?.tipo === "título" && !titulos.has(marca.id)) titulos.set(marca.id, { parte, linha: indice + 1 });
    });
  });
  return titulos;
}

// Insere linhas (de baixo para cima, para os números de linha valerem) em cada parte.
function inserir(textos, insercoes) {
  const novos = textos.map((linhas) => linhas.slice());
  const ordem = [...insercoes].sort((a, b) => a.parte - b.parte || b.linha - a.linha || b.ordem - a.ordem);
  for (const item of ordem) novos[item.parte].splice(item.linha, 0, item.texto);
  return novos;
}

// Liga as entradas ainda sem âncora aos títulos. Os títulos são procurados no corpo do livro
// (páginas com número arábico), em ordem: cada entrada procura depois da anterior do mesmo
// sumário. Entre os candidatos, fica o que está na página que o sumário declara (ou o mais
// perto dela). A ligação só é feita quando ela confirma o que o sumário diz (mesma página) ou
// quando há um candidato só, a até 3 páginas; as outras ficam soltas, para a pessoa conferir.
// Num sumário feito do zero, com as páginas zeradas (000), vale a ordem: cada entrada fica com
// o primeiro título igual depois do da entrada anterior.
//   textos: [linhas da parte 1, linhas da parte 2, ...]
//   paginar(linhas) → estrutura (pagina.js)
function ligarSumario(textos, paginar) {
  const alvos = [];
  const sumarios = [];
  textos.forEach((linhas, parte) => {
    const estrutura = paginar(linhas);
    const mapa = paginasDasLinhas(estrutura);
    const entradas = lerEntradas(linhas);
    const daEntrada = new Set();
    for (const entrada of entradas) for (let k = entrada.primeira; k <= entrada.linha; k += 1) daEntrada.add(k);
    let entradaAtual = 0;
    for (let indice = 0; indice < linhas.length; indice += 1) {
      while (entradaAtual < entradas.length && entradas[entradaAtual].linha < indice) {
        sumarios.push({ ...entradas[entradaAtual], parte, ordem: alvos.length });
        entradaAtual += 1;
      }
      if (daEntrada.has(indice)) continue;
      const texto = linhas[indice].replace(/<[^>]*>/g, "").trim();
      if (!texto || texto.length > 60 || /[.;,]$/.test(texto)) continue;
      const rotulo = rotuloDaLinha(estrutura, mapa, indice);
      if (!rotulo || !/^\d+$/.test(rotulo) || !mapa.has(indice)) continue;
      let chave = normal(texto);
      for (let seguinte = indice + 1; seguinte < linhas.length && seguinte <= indice + 4 && chave.length < 30; seguinte += 1) chave += normal(linhas[seguinte]);
      const marca = lerAncora(linhas[indice - 1]);
      alvos.push({ parte, linha: indice, chave, pagina: Number(rotulo), id: marca?.tipo === "título" ? marca.id : null });
    }
    for (; entradaAtual < entradas.length; entradaAtual += 1) sumarios.push({ ...entradas[entradaAtual], parte, ordem: alvos.length });
  });

  let proximo = maiorId(textos) + 1;
  const insercoes = [];
  const ligadas = [];
  const soltas = [];
  let ponteiro = 0;
  let anterior = null;
  for (const entrada of sumarios) {
    // Um sumário novo (outra parte, ou um bloco longe do anterior) recomeça a procura.
    if (!anterior || anterior.parte !== entrada.parte || entrada.linha - anterior.linha > 40) ponteiro = 0;
    anterior = entrada;
    const desde = Math.max(ponteiro, entrada.ordem);
    const chave = normal(entrada.titulo).slice(0, 24);
    const candidatos = [];
    if (chave.length >= 4) {
      for (let k = desde; k < alvos.length && candidatos.length < 6; k += 1) if (alvos[k].chave.startsWith(chave)) candidatos.push(k);
    }
    // Entrada zerada (000): sem página para comparar, fica o primeiro título igual depois do
    // anterior, na ordem do livro.
    const distancia = (k) => Math.abs(alvos[k].pagina - entrada.declarada);
    const melhor = !candidatos.length ? -1
      : entrada.vazia ? candidatos[0]
        : candidatos.reduce((a, b) => (distancia(b) < distancia(a) ? b : a));
    if (melhor >= 0) ponteiro = melhor + 1;
    if (entrada.id != null) continue;
    const alvo = alvos[melhor];
    // Página diferente da declarada só liga com candidato único e perto (erro de digitação ou
    // sumário feito antes de uma mudança pequena); longe, quase sempre é outro título igual.
    if (!alvo || (!entrada.vazia && alvo.pagina !== entrada.declarada && (candidatos.length > 1 || Math.abs(alvo.pagina - entrada.declarada) > 3))) {
      soltas.push({ parte: entrada.parte, linha: entrada.linha, titulo: entrada.titulo, declarada: entrada.declarada, sugestao: alvo ? alvo.pagina : null });
      continue;
    }
    if (alvo.id == null) {
      alvo.id = proximo;
      proximo += 1;
      insercoes.push({ parte: alvo.parte, linha: alvo.linha, texto: ancora("título", alvo.id), ordem: 0 });
    }
    insercoes.push({ parte: entrada.parte, linha: entrada.primeira, texto: ancora("sumário", alvo.id), ordem: 1 });
    ligadas.push({ parte: entrada.parte, linha: entrada.linha, titulo: entrada.titulo, id: alvo.id, pagina: alvo.pagina, declarada: entrada.declarada });
  }
  return { textos: inserir(textos, insercoes), ligadas, soltas };
}

// Reescreve o número da entrada. O pontilhado muda de tamanho junto (cada algarismo é uma
// cela), para a linha continuar do mesmo tamanho; nunca fica com menos de 3 pontos.
function trocarNumero(linha, novo) {
  const m = linha.match(ENTRADA);
  if (!m) return linha;
  const diferenca = String(novo).length - m[5].length;
  const pontos = ":".repeat(Math.max(3, m[3].length - diferenca));
  return `${m[1]}${m[2]}${pontos}${m[4]}${novo}${m[6]}`;
}

// Acerta o número de cada entrada ancorada com a página braille do seu título, em todas as
// partes. Entradas cujo título não está nas partes abertas ficam como estão.
//   trocas: [{ parte, linha, titulo, de, para }]
//   semTitulo: [{ parte, linha, id }] âncoras de sumário sem o título correspondente
function acertarSumario(textos, paginar) {
  const titulos = titulosAncorados(textos);
  const estruturas = new Map();
  const paginaDoTitulo = (id) => {
    const titulo = titulos.get(id);
    if (!titulo) return null;
    if (!estruturas.has(titulo.parte)) {
      const estrutura = paginar(textos[titulo.parte]);
      estruturas.set(titulo.parte, { estrutura, mapa: paginasDasLinhas(estrutura) });
    }
    const { estrutura, mapa } = estruturas.get(titulo.parte);
    return rotuloDaLinha(estrutura, mapa, titulo.linha);
  };
  const novos = textos.map((linhas) => linhas.slice());
  const trocas = [];
  const semTitulo = [];
  textos.forEach((linhas, parte) => {
    for (const entrada of lerEntradas(linhas)) {
      if (entrada.id == null) continue;
      if (!titulos.has(entrada.id)) {
        semTitulo.push({ parte, linha: entrada.linha, id: entrada.id, titulo: entrada.titulo });
        continue;
      }
      const rotulo = paginaDoTitulo(entrada.id);
      if (!rotulo || !/^\d+$/.test(rotulo)) continue;
      const pagina = Number(rotulo);
      if (pagina === entrada.declarada) continue;
      novos[parte][entrada.linha] = trocarNumero(linhas[entrada.linha], pagina);
      trocas.push({ parte, linha: entrada.linha, titulo: entrada.titulo, de: entrada.declarada, para: pagina });
    }
  });
  return { textos: novos, trocas, semTitulo };
}

export { acertarSumario, ancora, lerAncora, lerEntradas, ligarSumario, titulosAncorados, trocarNumero };

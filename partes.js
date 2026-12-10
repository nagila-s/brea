// Partes do livro abertas juntas, em abas. Aqui fica só a conta, sem tela, para os testes:
// a ordem das partes, a página onde cada uma começa e o título do cabeçalho.
//
// Cada parte (menos a primeira) começa com <t+N>: N é a primeira página do texto. Com
// interponto, N tem de ser ímpar (face A): +1 se a última página da parte anterior for par, +2
// se for ímpar (a face B dela fica em branco). Sem interponto, é sempre a página seguinte.

// O número da parte no nome do arquivo: "ACMat7 - Parte 3.txt", "Ciências 7_parte 6.txt".
export function numeroDaParte(nome) {
  const achado = String(nome || "").match(/parte\s*0*(\d+)/i);
  return achado ? Number(achado[1]) : null;
}

// Arquivos na ordem das partes; os sem número vão para o fim, pelo nome.
export function ordenarPartes(itens, nomeDe = (item) => item.nome) {
  return [...itens].sort((a, b) => {
    const na = numeroDaParte(nomeDe(a));
    const nb = numeroDaParte(nomeDe(b));
    if (na != null && nb != null && na !== nb) return na - nb;
    if (na != null && nb == null) return -1;
    if (na == null && nb != null) return 1;
    return nomeDe(a).localeCompare(nomeDe(b), "pt-BR", { numeric: true });
  });
}

// A última página braille da parte (a paginação do editor: formatar().estrutura).
export function ultimaPagina(estrutura) {
  for (let indice = (estrutura?.length || 0) - 1; indice >= 0; indice -= 1) {
    const pagina = estrutura[indice];
    if (!pagina.romano && Number.isInteger(pagina.numero)) return pagina.numero;
  }
  return null;
}

export function inicioDepois(ultima, interponto = true) {
  if (!interponto) return ultima + 1;
  return ultima % 2 ? ultima + 2 : ultima + 1;
}

// A linha do <t+N> que abre o texto da parte (a primeira do arquivo).
export function linhaDoInicio(linhas) {
  return linhas.findIndex((linha) => /^<t\+\d+>\s*$/i.test(linha.trim()));
}

// Troca o N do <t+N> da parte. Devolve null quando já está certo ou não há <t+N>.
export function ajustarInicio(texto, numero) {
  const linhas = texto.split("\n");
  const linha = linhaDoInicio(linhas);
  if (linha < 0) return null;
  const atual = Number(linhas[linha].match(/\d+/)[0]);
  if (atual === numero) return null;
  const nova = linhas[linha].replace(/\d+/, String(numero));
  linhas[linha] = nova;
  return { texto: linhas.join("\n"), linha, de: atual, para: numero };
}

// Acerta o <t+N> de cada parte a partir da anterior, em sequência (mudar uma parte muda as
// seguintes). `paginar(texto)` devolve a estrutura das páginas. `ultimas[i]`: a última página
// já conhecida da parte i (null quando o texto mudou), para não paginar de novo à toa.
// Trocar o N só desloca a numeração da parte, então a última página anda junto.
// Devolve os textos (os que não mudaram são os mesmos), as trocas feitas e as últimas páginas.
// `numeros[i]`: o número da parte i (do nome do arquivo); onde falta uma parte entre duas
// abertas, a conta não atravessa o buraco. `interpontos[i]`: false quando a parte i não tem
// interponto (começa logo depois da anterior, em página par ou ímpar).
export function numerarPartes(textos, paginar, ultimas = [], numeros = [], interpontos = []) {
  const saida = [...textos];
  const conhecidas = textos.map((_, indice) => ultimas[indice] ?? null);
  const ultimaDe = (indice) => {
    if (conhecidas[indice] == null) conhecidas[indice] = ultimaPagina(paginar(saida[indice]));
    return conhecidas[indice];
  };
  const trocas = [];
  for (let indice = 1; indice < saida.length; indice += 1) {
    if (numeros[indice] != null && numeros[indice - 1] != null && numeros[indice] !== numeros[indice - 1] + 1) continue;
    const anterior = ultimaDe(indice - 1);
    if (anterior == null) continue;
    const ajuste = ajustarInicio(saida[indice], inicioDepois(anterior, interpontos[indice] !== false));
    if (!ajuste) continue;
    saida[indice] = ajuste.texto;
    trocas.push({ indice, linha: ajuste.linha, de: ajuste.de, para: ajuste.para });
    if (conhecidas[indice] != null) conhecidas[indice] += ajuste.para - ajuste.de;
  }
  return { textos: saida, trocas, ultimas: conhecidas };
}

// Conferências entre as partes: título do cabeçalho diferente do da primeira e partes que
// faltam na sequência. `partes`: [{ nome, texto }] já em ordem.
export function conferirPartes(partes) {
  const avisos = [];
  const numeros = partes.map((parte) => numeroDaParte(parte.nome));
  const conhecidos = numeros.filter((numero) => numero != null);
  if (conhecidos.length) {
    const maior = Math.max(...conhecidos);
    const faltam = [];
    for (let numero = 1; numero <= maior; numero += 1) if (!conhecidos.includes(numero)) faltam.push(numero);
    if (faltam.length) avisos.push({ tipo: "faltam", partes: faltam });
  }
  const titulos = partes.map((parte) => tituloDaParte(parte.texto.split("\n")));
  const base = titulos[0]?.texto;
  if (base) {
    titulos.forEach((titulo, indice) => {
      if (indice === 0 || !titulo) return;
      if (normalizarTitulo(titulo.texto) !== normalizarTitulo(base)) {
        avisos.push({ tipo: "titulo", indice, linha: titulo.linha, texto: titulo.texto, esperado: base });
      }
    });
  }
  return avisos;
}

const normalizarTitulo = (texto) => texto.replace(/\s+/g, " ").trim().toLowerCase();

// O título do cabeçalho da parte: o <t texto> (ex.: "<t ara mat 7º ano>").
export function tituloDaParte(linhas) {
  const linha = linhas.findIndex((texto) => /^<t[^+*\-\d>][^>]*>\s*$/i.test(texto.trim()));
  if (linha < 0) return null;
  return { linha, texto: linhas[linha].trim().slice(2, -1).trim() };
}

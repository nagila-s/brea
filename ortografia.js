// Ortografia: por enquanto, só a palavra partida por um espaço ("lumi nosos", "go verno"), que
// é a sobra mais comum de texto copiado do PDF. O espaço vai para o braille e a palavra sai
// partida. Função pura: não toca no DOM.
//
// Para saber que "luminosos" é palavra, a regra olha o próprio livro (a palavra inteira aparece
// em outro lugar do texto) e o vocabulário do acervo (vocabulario_dados.js: as palavras que
// aparecem em 2 ou mais livros, com o número de livros, e se o dicionário as reconhece). Os
// pedaços só valem como palavra solta se o dicionário os reconhece: as palavras partidas são tão
// comuns no acervo que "quan" e "valo" aparecem em vários livros. Medição no acervo:
// levantamento-ortografia/relatorio.md.

import { vocabularioDoAcervo } from "./vocabulario_dados.js?edicao=1";

// Palavra no texto-fonte: letras seguidas. Códigos do BF (*grifo*, {, `) cortam a palavra, e o
// par só conta quando o espaço entre os pedaços é o único separador.
const PALAVRA = /\p{L}+/gu;
// Endereço de internet ou trecho de endereço: não se mexe.
const ENDERECO = /(~,|https?:|www\.|`\/|@|\.(com|org|gov|edu|net|br)\b)/i;
// Pares que se escrevem separados e juntam numa palavra que existe: não são palavra partida.
const SEPARADOS_DE_PROPOSITO = new Set(["et al"]);

// Palavras inglesas muito comuns: parágrafo com duas ou mais delas é inglês (livro de inglês,
// referência bibliográfica) e fica de fora.
const INGLES = new Set("the and of to is are you your with this that it my his her what how can from by an be was were have has will would there their they we our or on in at for yes not but if".split(" "));

let vocabulario = null;
// palavra (caixa baixa) → { livros: em quantos livros do acervo aparece, dicionario: se o
// dicionário a reconhece }. No arquivo: "palavra:livros" ou "palavra:livros?" (fora do dicionário).
export function lerVocabulario(texto = vocabularioDoAcervo) {
  const mapa = new Map();
  for (const item of texto.split("|")) {
    const dois = item.lastIndexOf(":");
    if (dois > 0) mapa.set(item.slice(0, dois), { livros: parseInt(item.slice(dois + 1), 10), dicionario: !item.endsWith("?") });
  }
  return mapa;
}
const doAcervo = () => (vocabulario ||= lerVocabulario());

// As palavras do texto, com linha e posição, e se a seguinte vem logo depois de um espaço só
// (na mesma linha ou na próxima linha do mesmo parágrafo, que o BF junta com um espaço).
// Fica de fora: comandos e comentários (<...>), trechos <F-> e linhas com endereço.
export function palavrasDoTexto(linhas) {
  const saida = [];
  let fixa = false;
  let anterior = null; // última palavra do parágrafo, se nada além de espaço veio depois dela
  let paragrafo = 0;
  for (let numero = 0; numero < linhas.length; numero += 1) {
    const linha = linhas[numero];
    if (/^<F-/i.test(linha)) { fixa = true; anterior = null; paragrafo += 1; continue; }
    if (/^<F\+/i.test(linha)) { fixa = false; anterior = null; paragrafo += 1; continue; }
    if (fixa || !linha.trim() || (linha.startsWith("<") && linha.trim().length > 1) || ENDERECO.test(linha)) {
      if (anterior) paragrafo += 1;
      anterior = null;
      continue;
    }
    // Linha que começa com espaço abre parágrafo (recuo) ou é quebra forçada.
    if (/^\s/.test(linha)) paragrafo += 1;
    // Linha nova do mesmo parágrafo: o BF a junta à anterior com um espaço. Se ela começa com
    // espaço (recuo, quebra forçada), são dois espaços: não é palavra partida.
    let fim = 0;
    let continua = anterior && !/^\s/.test(linha);
    for (const m of linha.matchAll(PALAVRA)) {
      const palavra = { palavra: m[0], linha: numero, de: m.index, ate: m.index + m[0].length, paragrafo, antes: null };
      const entre = linha.slice(fim, m.index);
      if (continua && entre === "") palavra.antes = anterior;
      else if (!continua && saida.length && saida[saida.length - 1].linha === numero && entre === " ") palavra.antes = saida[saida.length - 1];
      continua = false;
      saida.push(palavra);
      fim = palavra.ate;
    }
    // A última palavra da linha passa para a próxima só se depois dela não vem nada (o espaço
    // do fim da linha, que o BF ignora, não conta).
    const ultima = saida.length && saida[saida.length - 1].linha === numero ? saida[saida.length - 1] : null;
    anterior = ultima && !linha.slice(ultima.ate).trim() ? ultima : null;
  }
  return saida;
}

const minusc = (texto) => texto.toLocaleLowerCase("pt-BR");
const sigla = (texto) => texto.length > 1 && texto === texto.toLocaleUpperCase("pt-BR");
const inicialMaiuscula = (texto) => texto[0] !== minusc(texto[0]);

// Pares de pedaços que, juntos, formam uma palavra conhecida e que sozinhos não são palavra.
// linhas: o texto do livro. opcoes.vocabulario: Map palavra → livros (o do acervo por padrão).
// opcoes.minimo: em quantos livros uma palavra solta tem de aparecer para contar como palavra.
// Linha com 3 ou mais pares é separação de sílabas de propósito ("Nes te meu po e ma no vo").
export function palavrasPartidas(linhas, opcoes = {}) {
  const vocab = opcoes.vocabulario || doAcervo();
  const minimo = opcoes.minimo ?? 20;
  const palavras = palavrasDoTexto(linhas);
  const noLivro = new Map();
  for (const { palavra } of palavras) noLivro.set(minusc(palavra), (noLivro.get(minusc(palavra)) || 0) + 1);

  const ingles = new Map(); // parágrafo → palavras inglesas comuns
  for (const { palavra, paragrafo } of palavras) {
    if (INGLES.has(minusc(palavra))) ingles.set(paragrafo, (ingles.get(paragrafo) || 0) + 1);
  }

  // Livro de inglês: as palavras inglesas comuns passam de 3% do texto.
  const totalIngles = [...ingles.values()].reduce((soma, n) => soma + n, 0);
  if (totalIngles > 0.03 * palavras.length) return [];

  const livros = (texto) => vocab.get(texto)?.livros || 0;
  // A palavra junta: em 2 livros do acervo, ou 2 vezes neste livro (uma vez só pode ser erro).
  const ehPalavra = (texto) => livros(texto) >= 2 || (noLivro.get(texto) || 0) >= 2;
  // Palavra solta: o dicionário a reconhece e ela aparece em muitos livros do acervo. O
  // dicionário aceita alguns pedaços ("ram", "uni", "apre"), mas eles aparecem em poucos livros.
  const solta = (texto) => (vocab.get(texto)?.dicionario && livros(texto) >= minimo) || livros(texto) >= 100;
  const noDicionario = (texto) => Boolean(vocab.get(texto)?.dicionario);
  // Artigo, preposição, pronome: em quase todos os livros. "traduz em", "aplicam os", "de votos".
  const muitoComum = (texto) => noDicionario(texto) && livros(texto) >= 200;
  const duasPalavras = (a, b) => (solta(a) && solta(b)) || (muitoComum(a) && noDicionario(b)) || (muitoComum(b) && noDicionario(a));

  const achadas = [];
  for (const b of palavras) {
    const a = b.antes;
    if (!a) continue;
    const pa = a.palavra, pb = b.palavra;
    if ((ingles.get(b.paragrafo) || 0) >= 2) continue;
    // Pedaço de uma letra ("Just a", "e xpoentes"): o "a" e o "e" sozinhos são palavras.
    if (pa.length < 2 || pb.length < 2) continue;
    if (sigla(pa) || sigla(pb)) continue;
    // Resto de código do BF (ý, ÿ) não é palavra.
    if (/[ýÿ]/i.test(pa + pb)) continue;
    // "Robert A", "São Paulo": nome com maiúscula no meio não é pedaço de palavra.
    if (inicialMaiuscula(pb)) continue;
    // "Narcélio Grud em": o pedaço com maiúscula aparece solto em outro lugar do livro; é nome.
    if (inicialMaiuscula(pa) && (noLivro.get(minusc(pa)) || 0) >= 2 && !vocab.get(minusc(pa))?.dicionario) continue;
    if (SEPARADOS_DE_PROPOSITO.has(minusc(`${pa} ${pb}`))) continue;
    const junta = minusc(pa + pb);
    if (!ehPalavra(junta)) continue;
    // "de mais", "por que", "se não", "cuida da": as duas metades são palavras; fica como está.
    if (duasPalavras(minusc(pa), minusc(pb))) continue;
    achadas.push({
      linha: a.linha,
      de: a.de,
      ate: a.linha === b.linha ? b.ate : linhas[a.linha].length,
      linhaFim: b.linha,
      par: `${pa} ${pb}`,
      junta: pa + pb,
    });
  }
  const porLinha = new Map();
  for (const item of achadas) porLinha.set(item.linha, (porLinha.get(item.linha) || 0) + 1);
  return achadas.filter((item) => porLinha.get(item.linha) < 3);
}

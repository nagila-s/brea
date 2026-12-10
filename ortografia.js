// Ortografia, no revisor. Função pura: não toca no DOM.
//
// palavrasForaDoDicionario: as palavras que o verificador (dicionario.js) não conhece, com
// sugestões, deixando de fora o que não é texto em português (nomes, siglas, grifo, inglês,
// endereços, códigos do BF).
//
// palavrasPartidas: a palavra partida por um espaço ("lumi nosos", "go verno"), que é a sobra
// mais comum de texto copiado do PDF. O espaço vai para o braille e a palavra sai partida.
//
// Para saber que "luminosos" é palavra, a regra olha o próprio livro (a palavra inteira aparece
// em outro lugar do texto) e o vocabulário do acervo (vocabulario_dados.js: as palavras que
// aparecem em 2 ou mais livros, com o número de livros, e se o dicionário as reconhece). Os
// pedaços só valem como palavra solta se o dicionário os reconhece: as palavras partidas são tão
// comuns no acervo que "quan" e "valo" aparecem em vários livros. Medição no acervo:
// levantamento-ortografia/relatorio.md.

import { vocabularioDoAcervo } from "./vocabulario_dados.js?edicao=1";
import { conhecida, sugerir } from "./dicionario.js?edicao=1";

// Palavra no texto-fonte: letras seguidas. Códigos do BF (*grifo*, {, `) cortam a palavra, e o
// par só conta quando o espaço entre os pedaços é o único separador.
const PALAVRA = /\p{L}+/gu;
// Endereço de internet ou trecho de endereço: não se mexe.
const ENDERECO = /(~,|https?:|www\.|`\/|@|\.(com|org|gov|edu|net|br)\b)/i;
// Pares que se escrevem separados e juntam numa palavra que existe: não são palavra partida.
const SEPARADOS_DE_PROPOSITO = new Set(["et al"]);

// Palavras inglesas muito comuns: parágrafo com duas ou mais delas é inglês (livro de inglês,
// referência bibliográfica) e fica de fora.
// Livro em inglês: as palavras mais comuns do inglês passam de 3% do texto (e são ao menos 10:
// num texto curto, um "on" de "on-line" não faz o livro inglês).
const livroEmIngles = (ingles, total) => ingles >= 10 && ingles > 0.03 * total;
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
  let enderecoContinua = false; // a linha anterior era endereço quebrado com ~ no fim
  for (let numero = 0; numero < linhas.length; numero += 1) {
    const linha = linhas[numero];
    const continuacao = enderecoContinua;
    // Endereço quebrado à mão: a linha termina em ~ e a seguinte continua o endereço.
    enderecoContinua = /~\s*$/.test(linha);
    if (continuacao) { anterior = null; continue; }
    if (/^<F-/i.test(linha)) { fixa = true; anterior = null; paragrafo += 1; continue; }
    if (/^<F\+/i.test(linha)) { fixa = false; anterior = null; paragrafo += 1; continue; }
    if (fixa || !linha.trim() || (linha.startsWith("<") && linha.trim().length > 1) || ENDERECO.test(linha) || enderecoContinua) {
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
const semAcento = (texto) => texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").normalize("NFC");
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

// ── Palavras fora do dicionário ─────────────────────────────────────────────────────────────

const CODIGO_AO_LADO = /[`_{}~#^@|\\$¬'\d]/;
// Linha de matemática ou com códigos: =, ^, parênteses de código.
const LINHA_DE_CODIGO = /[=^]|`[()]/;
// Linha de anotação com as palavras que o livro manda ignorar: <*** ortografia: Brumini Celloto ***>
const IGNORAR = /^<\*\*\*\s*ortografia:\s*(.*?)\s*\*\*\*>\s*$/i;

export function palavrasIgnoradas(linhas) {
  const lista = new Set();
  for (const linha of linhas) {
    const m = linha.match(IGNORAR);
    if (m) for (const palavra of m[1].split(/\s+/).filter(Boolean)) lista.add(minusc(palavra));
  }
  return lista;
}

// Grava (ou acrescenta) a palavra na linha <*** ortografia: ... ***> do livro, logo depois dos
// comentários do começo do arquivo. Devolve as linhas novas.
export function ignorarNoLivro(linhas, palavra) {
  const novas = [...linhas];
  const onde = novas.findIndex((linha) => IGNORAR.test(linha));
  if (onde >= 0) {
    const atuais = novas[onde].match(IGNORAR)[1].split(/\s+/).filter(Boolean);
    if (!atuais.some((p) => minusc(p) === minusc(palavra))) atuais.push(palavra);
    novas[onde] = `<*** ortografia: ${atuais.join(" ")} ***>`;
    return novas;
  }
  let fim = 0;
  while (fim < novas.length && /^<\*\*\*/.test(novas[fim])) fim += 1;
  novas.splice(fim, 0, `<*** ortografia: ${palavra} ***>`);
  return novas;
}

const memoriaDeSugestoes = new Map();
function sugestoesPara(palavra, pessoal) {
  if (!memoriaDeSugestoes.has(palavra)) memoriaDeSugestoes.set(palavra, sugerir(palavra, { pessoal }));
  return memoriaDeSugestoes.get(palavra);
}

// linhas: o texto do livro. opcoes.pessoal: Set das palavras do dicionário da pessoa.
// Devolve [{ linha, de, ate, palavra, sugestoes }].
export function palavrasForaDoDicionario(linhas, opcoes = {}) {
  const pessoal = opcoes.pessoal || new Set();
  const ignorar = palavrasIgnoradas(linhas);
  const palavras = palavrasDoTexto(linhas);
  const ingles = new Map();
  for (const { palavra, paragrafo } of palavras) {
    if (INGLES.has(minusc(palavra))) ingles.set(paragrafo, (ingles.get(paragrafo) || 0) + 1);
  }
  const totalIngles = [...ingles.values()].reduce((soma, n) => soma + n, 0);
  if (livroEmIngles(totalIngles, palavras.length)) return [];

  // Grifo (*...*): um * abre ou fecha, menos o de códigos (`*, **).
  const grifado = new Array(palavras.length).fill(false);
  let emGrifo = false;
  for (let i = 0; i < palavras.length; i += 1) {
    const p = palavras[i], anterior = palavras[i - 1];
    if (!anterior || anterior.paragrafo !== p.paragrafo) emGrifo = false;
    const trecho = !anterior || anterior.paragrafo !== p.paragrafo ? linhas[p.linha].slice(0, p.de)
      : anterior.linha === p.linha ? linhas[p.linha].slice(anterior.ate, p.de)
        : `${linhas[anterior.linha].slice(anterior.ate)} ${linhas[p.linha].slice(0, p.de)}`;
    for (let j = 0; j < trecho.length; j += 1) {
      if (trecho[j] === "*" && trecho[j - 1] !== "*" && trecho[j + 1] !== "*" && trecho[j - 1] !== "`") emGrifo = !emGrifo;
    }
    grifado[i] = emGrifo;
  }

  // Começo de frase: nada antes no parágrafo, ou ponto final, interrogação, exclamação ou dois-pontos.
  const comecoDeFrase = (i) => {
    const p = palavras[i];
    let antes = linhas[p.linha].slice(0, p.de).replace(/[\s"“'(*_\[\]`-]+$/, "");
    if (!antes) {
      const anterior = palavras[i - 1];
      if (!anterior || anterior.paragrafo !== p.paragrafo) return true;
      antes = linhas[anterior.linha].trimEnd().replace(/[\s"”'()*_\[\]`-]+$/, "");
    }
    return /[.!?…]$/.test(antes) || !antes;
  };
  // Entre as palavras a e b (seguidas) só há espaço?
  const soEspaco = (a, b) => a && b && a.paragrafo === b.paragrafo && !(a.linha === b.linha
    ? linhas[a.linha].slice(a.ate, b.de) : `${linhas[a.linha].slice(a.ate)}${linhas[b.linha].slice(0, b.de)}`).trim();
  const maiusculaPerto = (i) => (soEspaco(palavras[i - 1], palavras[i]) && inicialMaiuscula(palavras[i - 1].palavra))
    || (soEspaco(palavras[i], palavras[i + 1]) && inicialMaiuscula(palavras[i + 1].palavra));

  // Referência bibliográfica: o parágrafo traz "Disponível em", "Acesso em", "In:" ou "SOBRENOME, N".
  const referencia = new Set();
  for (const p of palavras) {
    if (referencia.has(p.paragrafo)) continue;
    if (/Dispon[íi]vel em|Acesso em|\bIn:|\b\p{Lu}{2,}, \p{Lu}/u.test(linhas[p.linha])) referencia.add(p.paragrafo);
  }

  const achadas = [];
  const saltar = new Set();
  // Pedaços de palavra partida já saem no ERRO-24; aqui não se repetem.
  const partidas = new Set();
  for (const a of palavrasPartidas(linhas)) {
    const i = palavras.findIndex((p) => p.linha === a.linha && p.de === a.de);
    if (i >= 0) { partidas.add(i); partidas.add(i + 1); }
  }
  for (let i = 0; i < palavras.length; i += 1) {
    if (saltar.has(i) || partidas.has(i)) continue;
    const p = palavras[i];
    const linha = linhas[p.linha];
    let palavra = p.palavra;
    let ate = p.ate;
    // Palavras ligadas por hífen na mesma linha ("on-line", "lê-se", "se-cretário") são conferidas
    // juntas; com 3 hífens ou mais é pedaço de endereço ("mulheres-sao-raros-na").
    let fim = i;
    while (linha[ate] === "-" && palavras[fim + 1]?.linha === p.linha && palavras[fim + 1].de === ate + 1) {
      fim += 1;
      palavra += `-${palavras[fim].palavra}`;
      ate = palavras[fim].ate;
    }
    for (let j = i + 1; j <= fim; j += 1) saltar.add(j);
    if (fim - i >= 3) continue;
    // Hífen de sílaba no fim da linha: "Desenvol-" + "vimento" é uma palavra só.
    const seguinte = palavras[fim + 1];
    if (/^-\s*$/.test(linha.slice(ate)) && seguinte && seguinte.linha === p.linha + 1 && !linhas[seguinte.linha].slice(0, seguinte.de).trim()) {
      const junta = palavra + seguinte.palavra;
      const comHifen = `${palavra}-${seguinte.palavra}`;
      saltar.add(fim + 1);
      palavra = conhecida(junta, { pessoal }) || !conhecida(comHifen, { pessoal }) ? junta : comHifen;
      ate = linha.length;
    }
    if ([...palavra].length < 2) continue;
    if ((ingles.get(p.paragrafo) || 0) >= 2 || grifado[i]) continue;
    if (referencia.has(p.paragrafo) || LINHA_DE_CODIGO.test(linha)) continue;
    // Hífen no fim da linha sem a continuação lida (a linha de baixo é endereço): não dá para julgar.
    if (/^-\s*$/.test(linha.slice(ate))) continue;
    // Código do BF lido como letra: ý, ÿ, ü; maiúscula no meio (FíR); ç antes de e, i, y; õ fora
    // de "ões"; duas vogais acentuadas seguidas; sem vogal.
    if (/[ýÿüûïìòùè]/i.test(palavra) || palavra === "õo" || !/[aeiouáàâãéêíóôõúy]/i.test(palavra)) continue;
    if (/\p{Ll}\p{Lu}/u.test(palavra) || /ç(?![aouáóúãõ])/i.test(palavra) || /õ(?![es])/i.test(palavra) || /[áàâãéêíóôõú]{2}/i.test(palavra)) continue;
    // "et al".
    if ((palavra === "et" && seguinte?.palavra === "al") || (palavra === "al" && palavras[i - 1]?.palavra === "et")) continue;
    // Colada a número ou a código do BF: unidade (km2), índice, código.
    if (CODIGO_AO_LADO.test(linha[p.de - 1] || "") || CODIGO_AO_LADO.test(linha[ate] || "") || /^-\d/.test(linha.slice(ate))) continue;
    // Sigla.
    if (palavra.length > 1 && palavra === palavra.toLocaleUpperCase("pt-BR")) continue;
    if (ignorar.has(minusc(palavra))) continue;
    if (conhecida(palavra, { pessoal })) continue;
    // Com maiúscula no meio da frase, ou ao lado de outra palavra com maiúscula ("Cesar Brumini"):
    // nome próprio, que o dicionário não tem obrigação de ter.
    if (inicialMaiuscula(palavra) && (!comecoDeFrase(i) || maiusculaPerto(i))) continue;
    if (inicialMaiuscula(palavra) && conhecida(minusc(palavra), { pessoal })) continue;
    const sugestoes = sugestoesPara(palavra, pessoal);
    const soAcento = sugestoes.some((s) => semAcento(minusc(s)) === semAcento(minusc(palavra)));
    // Palavra de até 3 letras: só quando a correção é de acento ("nao", "voce"); o resto é sigla,
    // unidade ou código. Abreviatura (curta e seguida de ponto: "ed.", "Tel.", "coord."): idem.
    if (!soAcento && ([...palavra].length <= 3 || ([...palavra].length <= 5 && linha[ate] === "."))) continue;
    // Com maiúscula no começo da frase e sem nada parecido no dicionário: nome ("Belenzinho").
    if (inicialMaiuscula(palavra) && !sugestoes.length) continue;
    achadas.push({ linha: p.linha, de: p.de, ate, palavra, sugestoes });
  }
  return achadas;
}

